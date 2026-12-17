import type { Message } from "shared";

/** A piece of text to show. Markers say what was left out. */
export type Piece = { text: string; marker: boolean };
export type Part = "request" | "response";
/** A header or cookie the user can show or hide. */
export type Choice = {
  key: string;
  label: string;
  part: Part;
  shown: boolean;
  automatic: boolean;
};
/** The user's own choices, by key such as `request:header:user-agent`. */
export type Choices = Record<string, boolean>;
export type Options = {
  focus: boolean;
  choices: Choices;
  /** Lines of response body to keep, or 0 to keep it all. */
  lines: number;
};

export type Rendered = { pieces: Piece[]; choices: Choice[] };

/** Headers that usually matter in a finding. */
const KEEP: Record<Part, string[]> = {
  request: ["host", "content-type", "authorization"],
  response: ["content-type", "location", "content-length"],
};

/** Values longer than this are shortened. */
const LONG = 64;
const LONG_VALUE = new RegExp(`[^\\s&="'<>,;]{${LONG + 1},}=*`, "g");
/** A trimmed body also stops here, in case its lines are very long. */
const CHARS_PER_LINE = 200;

const hidden = (n: number, one: string, many = `${one}s`) =>
  `[${n.toLocaleString("en-US")} ${n === 1 ? one : many} hidden]`;

class Builder {
  readonly pieces: Piece[] = [];
  add(text: string, marker = false) {
    if (text === "") return;
    const last = this.pieces[this.pieces.length - 1];
    if (last && last.marker === marker) last.text += text;
    else this.pieces.push({ text, marker });
  }
  /** Text with its long values shortened. */
  short(text: string) {
    let at = 0;
    for (const m of text.matchAll(LONG_VALUE)) {
      this.add(text.slice(at, m.index));
      this.add(hidden(m[0].length, "character"), true);
      at = m.index + m[0].length;
    }
    this.add(text.slice(at));
  }
}

/** Lines of the head. A line starting with a space continues the one before. */
function lines(head: string): string[] {
  return head.match(/[^\n]*\n(?:[ \t][^\n]*\n)*|[^\n]+$/g) ?? [];
}

const nameOf = (line: string) => (/^[^:\r\n]*/.exec(line)?.[0] ?? "").trim();
const endOf = (line: string) => /\r?\n$/.exec(line)?.[0] ?? "";

/**
 * What to show of a message. With Focus, only what a finding usually needs:
 * the first line, a few headers, the ones the user picked, and the body with
 * long values shortened. Every hidden part leaves a marker that says so.
 */
export function render(
  message: Message,
  part: Part,
  { focus, choices, lines: keepLines }: Options,
): Rendered {
  const out = new Builder();
  const list: Choice[] = [];
  const choose = (key: string, label: string, automatic: boolean) => {
    const shown = choices[key] ?? automatic;
    const known = list.find((c) => c.key === key);
    if (known) known.shown ||= shown;
    else list.push({ key, label, part, shown, automatic });
    return !focus || shown;
  };

  const [first = "", ...rest] = lines(message.head);
  const query = first.indexOf("?");
  if (focus && part === "request" && query !== -1) {
    out.add(first.slice(0, query));
    out.short(first.slice(query));
  } else out.add(first);

  let hiddenHeaders = 0;
  let lastEnd = "\r\n";
  for (const line of rest) {
    const name = nameOf(line);
    const lower = name.toLowerCase();
    lastEnd = endOf(line) || lastEnd;
    const header = `${part}:header:${lower}`;
    if (part === "request" && lower === "cookie") {
      const at = line.indexOf(":") + 1;
      const value = line.slice(at, line.length - endOf(line).length);
      const cookies = value
        .split(";")
        .map((c) => c.trim())
        .filter(Boolean);
      const kept = cookies.filter((c) => {
        const cookie = nameOf(c.replace("=", ":"));
        return choose(
          `request:cookie:${cookie.toLowerCase()}`,
          `Cookie ${cookie}`,
          false,
        );
      });
      if (kept.length === 0) {
        hiddenHeaders++;
        continue;
      }
      out.add(`${line.slice(0, at)} ${kept.join("; ")}`);
      if (kept.length < cookies.length) {
        out.add("; ");
        out.add(hidden(cookies.length - kept.length, "cookie"), true);
      }
      out.add(endOf(line));
      continue;
    }
    if (part === "response" && lower === "set-cookie") {
      const cookie = nameOf(
        line.slice(line.indexOf(":") + 1).replace("=", ":"),
      );
      if (
        choose(
          `response:cookie:${cookie.toLowerCase()}`,
          `Set-Cookie ${cookie}`,
          false,
        )
      )
        out.add(line);
      else hiddenHeaders++;
      continue;
    }
    if (choose(header, name, KEEP[part].includes(lower))) out.add(line);
    else hiddenHeaders++;
  }
  if (hiddenHeaders > 0) {
    out.add(hidden(hiddenHeaders, "header"), true);
    out.add(lastEnd);
  }
  out.add(message.separator);

  if (message.note !== undefined) {
    out.add(message.note, true);
    if (message.body !== "") out.add(lastEnd);
  }
  let body = message.body;
  let more = "";
  if (part === "response" && keepLines > 0) {
    const all = body.match(/[^\n]*\n|[^\n]+$/g) ?? [];
    let kept = all.slice(0, keepLines).join("");
    if (kept.length > keepLines * CHARS_PER_LINE)
      kept = kept.slice(0, keepLines * CHARS_PER_LINE);
    if (kept.length < body.length) {
      const left = body.slice(kept.length);
      const leftLines =
        (left.match(/\n/g) ?? []).length + (left.endsWith("\n") ? 0 : 1);
      more =
        all.length > keepLines
          ? hidden(leftLines, "more line")
          : hidden(left.length, "more character");
      body = kept;
    }
  }
  if (focus && part === "request") out.short(body);
  else out.add(body);
  if (more !== "") {
    if (!body.endsWith("\n") && body !== "") out.add(lastEnd);
    out.add(more, true);
  }
  if (message.cut === true) out.add(`${lastEnd}[cut: too long to show]`, true);
  return { pieces: withoutTrailingLines(out.pieces), choices: list };
}

/** Line endings at the very end would show as an empty line in the image. */
function withoutTrailingLines(pieces: Piece[]): Piece[] {
  const result = [...pieces];
  for (;;) {
    const last = result[result.length - 1];
    if (!last) return result;
    const text = last.text.replace(/[\r\n]+$/, "");
    if (text !== "") {
      result[result.length - 1] = { ...last, text };
      return result;
    }
    result.pop();
  }
}
