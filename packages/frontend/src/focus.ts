import type { Message } from "shared";

import { prettify } from "./pretty";

import type { Role } from "@/highlight";

/** A piece of text to show. Markers say what was left out. */
export type Piece = {
  text: string;
  marker: boolean;
  /** The user chose to show this as it is: never shorten it. */
  keep?: boolean;
  /** Its colour, from `highlight()`. */
  role?: Role;
  /**
   * Line breaks of the original this stands for, when it differs from the
   * line breaks in `text`: hidden lines, or a line break added for a marker.
   */
  lines?: number;
};
const breaks = (text: string) => (text.match(/\n/g) ?? []).length;
/** Its line breaks are those of the original. */
const natural = (p: Piece) =>
  p.lines === undefined || p.lines === breaks(p.text);
export type Part = "request" | "response";
export type Mode = "show" | "shorten" | "redact" | "hide";
export type Kind = "header" | "cookie" | "param";
/** A header, cookie or parameter the user can show, shorten, redact or hide. */
export type Choice = {
  key: string;
  label: string;
  kind: Kind;
  /** Parameters apply to both parts, by name. */
  part: Part | "both";
  mode: Mode;
  automatic: Mode;
};
/** The user's own choices, by key such as `request:header:user-agent`. */
export type Choices = Record<string, Mode>;
export type Options = {
  focus: boolean;
  choices: Choices;
  /** Lines of response body to keep, or 0 to keep it all. */
  lines: number;
  /** Format the body: JSON indented, HTML and XML one tag per line. */
  pretty?: boolean;
};
export type Rendered = { pieces: Piece[]; choices: Choice[] };

/** Headers that usually matter in a finding. */
const KEEP: Record<Part, string[]> = {
  request: ["host", "content-type"],
  response: ["content-type", "location", "content-length"],
};

/** Values longer than this are shortened. */
export const LONG = 64;
const LONG_VALUE = new RegExp(`[^\\s&="'<>,;]{${LONG + 1},}=*`, "g");
/** A trimmed body also stops here, in case its lines are very long. */
const CHARS_PER_LINE = 200;
/** A long list is no use to anyone. */
const MAX_PARAMS = 300;

const count = (n: number, one: string, many = `${one}s`) =>
  `[${n.toLocaleString("en-US")} ${n === 1 ? one : many} hidden]`;
const characters = (n: number) => count(n, "character");
/** Says a secret was there, without its length. */
export const REDACTED = "[redacted]";

const SECRET_WORDS = new Set([
  "pass",
  "passwd",
  "password",
  "passphrase",
  "pwd",
  "secret",
  "token",
  "session",
  "sess",
  "sessid",
  "phpsessid",
  "jsessionid",
  "sid",
  "aspxauth",
  "antiforgery",
  "sessionid",
  "auth",
  "authorization",
  "credential",
  "credentials",
  "otp",
  "jwt",
  "bearer",
  "apikey",
  "privatekey",
  "signature",
  "sig",
]);
/** Words that describe a secret without being one, such as `token_type`. */
const ABOUT = new Set([
  "type",
  "expires",
  "expiry",
  "exp",
  "length",
  "len",
  "name",
  "id",
]);
/**
 * Names that usually hold a secret: `password`, `access_token`, `apiKey`,
 * `ASP.NET_SessionId`, `X-Auth-Token`. A guess: users can change it.
 */
export function isSecret(name: string): boolean {
  const words = name
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  const last = words[words.length - 1] ?? "";
  // `sessionid` and `session_id` are secrets; `token_type` is not.
  if (last === "id" && words.at(-2) === "session") return true;
  if (ABOUT.has(last)) return false;
  return words.some(
    (w, i) =>
      SECRET_WORDS.has(w) ||
      (w === "api" && words[i + 1] === "key") ||
      (w === "private" && words[i + 1] === "key") ||
      (w === "client" && words[i + 1] === "secret") ||
      // ASP.NET Core sign-in cookies: .AspNetCore.Identity.Application
      (w === "core" &&
        words[i - 1] === "net" &&
        (words[i + 1] === "identity" || words[i + 1] === "cookies")),
  );
}
/** Redact these headers' values even though their names do not say so. */
const SECRET_HEADERS = ["authorization", "proxy-authorization", "x-api-key"];

/** `name=value` in a query, a form, or text that quotes one. */
const FORM_PAIR = /(^|[?&;\s"'])([^\s=&?;"'<>]{1,100})=([^&;\s"'<>]*)/g;
/** `"name":` in JSON. */
const JSON_KEY = /"((?:[^"\\\r\n]|\\.){1,100})"\s*:\s*/g;

class Builder {
  readonly pieces: Piece[] = [];
  add(text: string, marker = false, keep = false, lines?: number) {
    const piece: Piece = { text, marker };
    if (keep) piece.keep = true;
    if (lines !== undefined && lines !== breaks(text)) piece.lines = lines;
    if (text === "" && piece.lines === undefined) return;
    const last = this.pieces[this.pieces.length - 1];
    if (
      last &&
      last.marker === marker &&
      (last.keep === true) === keep &&
      natural(last) &&
      natural(piece)
    )
      last.text += text;
    else this.pieces.push(piece);
  }
  /** Text the reader sees that is not in the original, such as a line break. */
  added(text: string) {
    this.add(text, false, false, 0);
  }
  /** Lines of the original left out, with nothing shown. */
  skip(lines: number) {
    if (lines > 0) this.add("", true, false, lines);
  }
  addAll(pieces: Piece[]) {
    for (const p of pieces)
      this.add(p.text, p.marker, p.keep === true, p.lines);
  }
}

/** Run `change` on the text that is neither a marker nor kept as it is. */
function eachPlain(
  pieces: Piece[],
  change: (text: string) => Piece[],
): Piece[] {
  const out = new Builder();
  for (const piece of pieces) {
    if (piece.marker || piece.keep === true) out.addAll([piece]);
    else out.addAll(change(piece.text));
  }
  return out.pieces;
}

/** Long values, such as `__VIEWSTATE`, become a marker. */
function shortenLong(text: string): Piece[] {
  const out = new Builder();
  let at = 0;
  for (const m of text.matchAll(LONG_VALUE)) {
    out.add(text.slice(at, m.index));
    out.add(characters(m[0].length), true);
    at = m.index + m[0].length;
  }
  out.add(text.slice(at));
  return out.pieces;
}

/** Where a JSON value that starts at `from` ends. */
function jsonValueEnd(text: string, from: number): number {
  const first = text[from];
  if (first === '"') {
    for (let i = from + 1; i < text.length; i++) {
      if (text[i] === "\\") i++;
      else if (text[i] === '"') return i + 1;
    }
    return text.length;
  }
  if (first === "{" || first === "[") {
    let depth = 0;
    for (let i = from; i < text.length; i++) {
      const c = text[i];
      if (c === '"') i = jsonValueEnd(text, i) - 1;
      else if (c === "{" || c === "[") depth++;
      else if (c === "}" || c === "]") {
        depth--;
        if (depth === 0) return i + 1;
      }
    }
    return text.length;
  }
  const end = /[,}\]\r\n]/.exec(text.slice(from));
  return end ? from + end.index : text.length;
}

type Edit = {
  from: number;
  to: number;
  mode: Mode;
  valueFrom: number;
  valueTo: number;
};

/** Apply the user's choices for named parameters, wherever they appear. */
function applyParams(
  text: string,
  modeOf: (name: string) => Mode | undefined,
): Piece[] {
  const edits: Edit[] = [];
  for (const m of text.matchAll(FORM_PAIR)) {
    const name = m[2] ?? "";
    const mode = modeOf(name);
    if (!mode) continue;
    const from = m.index + (m[1]?.length ?? 0);
    const valueFrom = from + name.length + 1;
    const valueTo = valueFrom + (m[3]?.length ?? 0);
    edits.push({ from, to: valueTo, mode, valueFrom, valueTo });
  }
  for (const m of text.matchAll(JSON_KEY)) {
    const mode = modeOf(m[1] ?? "");
    if (!mode) continue;
    const valueFrom = m.index + m[0].length;
    const valueTo = jsonValueEnd(text, valueFrom);
    const comma = /^\s*,/.exec(text.slice(valueTo));
    const string = text[valueFrom] === '"';
    edits.push({
      from: m.index,
      to: valueTo + (comma?.[0].length ?? 0),
      mode,
      valueFrom: string ? valueFrom + 1 : valueFrom,
      valueTo: string ? Math.max(valueTo - 1, valueFrom + 1) : valueTo,
    });
  }
  edits.sort((a, b) => a.from - b.from || b.to - a.to);

  const out = new Builder();
  let at = 0;
  let hidden = 0;
  let hiddenLines = 0;
  const flush = () => {
    if (hidden > 0)
      out.add(count(hidden, "parameter"), true, false, hiddenLines);
    hidden = 0;
    hiddenLines = 0;
  };
  for (const edit of edits) {
    if (edit.from < at) continue; // Inside an edit already made.
    const gap = text.slice(at, edit.from);
    if (edit.mode === "hide") {
      // Hidden neighbours share one marker.
      if (hidden > 0 && /^[\s&,]*$/.test(gap)) {
        hidden++;
        hiddenLines += breaks(gap + text.slice(edit.from, edit.to));
        at = edit.to;
        continue;
      }
      flush();
      out.add(gap);
      hidden = 1;
      hiddenLines = breaks(text.slice(edit.from, edit.to));
      at = edit.to;
      continue;
    }
    flush();
    out.add(gap);
    out.add(text.slice(edit.from, edit.valueFrom), false, true);
    const value = text.slice(edit.valueFrom, edit.valueTo);
    if (edit.mode === "shorten" && value.length > 0)
      out.add(characters(value.length), true, false, breaks(value));
    else if (edit.mode === "redact" && value.length > 0)
      out.add(REDACTED, true, false, breaks(value));
    else out.add(value, false, true);
    out.add(text.slice(edit.valueTo, edit.to), false, true);
    at = edit.to;
  }
  flush();
  out.add(text.slice(at));
  return out.pieces;
}

/** Parameter names in a query, a form or JSON, with their longest value. */
function findParams(
  text: string,
  json: boolean,
  form: boolean,
  found: Map<string, number>,
) {
  const note = (name: string, length: number) => {
    if (found.size >= MAX_PARAMS && !found.has(name)) return;
    found.set(name, Math.max(found.get(name) ?? 0, length));
  };
  if (form)
    for (const m of text.matchAll(FORM_PAIR))
      note(m[2] ?? "", m[3]?.length ?? 0);
  if (json)
    for (const m of text.matchAll(JSON_KEY)) {
      const from = m.index + m[0].length;
      note(m[1] ?? "", jsonValueEnd(text, from) - from);
    }
}

/** Lines of the head. A line starting with a space continues the one before. */
function lines(head: string): string[] {
  return head.match(/[^\n]*\n(?:[ \t][^\n]*\n)*|[^\n]+$/g) ?? [];
}

const nameOf = (line: string) => (/^[^:=\r\n]*/.exec(line)?.[0] ?? "").trim();
const endOf = (line: string) => /\r?\n$/.exec(line)?.[0] ?? "";

/** Keep the first lines of the pieces, and say how much is left. */
function trim(pieces: Piece[], keepLines: number): Piece[] {
  const all = pieces.map((p) => p.text).join("");
  let seen = 0;
  let cut = all.length;
  for (let i = 0; i < all.length; i++) {
    if (all[i] === "\n" && ++seen === keepLines) {
      cut = i + 1;
      break;
    }
  }
  cut = Math.min(cut, keepLines * CHARS_PER_LINE);
  if (cut >= all.length) return pieces;
  const out = new Builder();
  let at = 0;
  for (const p of pieces) {
    if (at >= cut) break;
    const whole = p.text.length <= cut - at;
    out.add(
      p.text.slice(0, cut - at),
      p.marker,
      p.keep === true,
      whole ? p.lines : undefined,
    );
    at += p.text.length;
  }
  const left = all.slice(cut);
  const leftLines =
    (left.match(/\n/g) ?? []).length + (left.endsWith("\n") ? 0 : 1);
  if (!all.slice(0, cut).endsWith("\n")) out.added("\n");
  out.add(
    seen >= keepLines
      ? count(leftLines, "more line")
      : count(left.length, "more character"),
    true,
  );
  return out.pieces;
}

/**
 * What to show of a message. With Focus, only what a finding usually needs:
 * the first line, a few headers, the ones the user picked, and the body with
 * long values shortened. Every hidden part leaves a marker that says so.
 */
export function render(
  message: Message,
  part: Part,
  { focus, choices, lines: keepLines, pretty = false }: Options,
): Rendered {
  const out = new Builder();
  const list: Choice[] = [];
  const choose = (
    key: string,
    label: string,
    kind: Kind,
    automatic: Mode,
  ): Mode => {
    const mode = choices[key] ?? automatic;
    if (!list.some((c) => c.key === key))
      list.push({ key, label, kind, part, mode, automatic });
    // Redact is for safety, not to save room: it applies without Focus too.
    if (mode === "redact") return mode;
    return focus ? mode : "show";
  };
  const paramMode = (name: string): Mode | undefined => {
    const mode =
      choices[`param:${name.toLowerCase()}`] ??
      (isSecret(name) ? "redact" : undefined);
    return focus || mode === "redact" ? mode : undefined;
  };

  const [first = "", ...rest] = lines(message.head);
  const query = first.indexOf("?");
  const params = new Map<string, number>();
  if (part === "request" && query !== -1) {
    const target = first.slice(query, first.search(/ HTTP\/|\r?\n|$/));
    findParams(target, false, true, params);
  }
  if (part === "request" && query !== -1) {
    out.add(first.slice(0, query));
    const target = applyParams(first.slice(query), paramMode);
    out.addAll(focus ? eachPlain(target, shortenLong) : target);
  } else out.add(first);

  let hiddenHeaders = 0;
  let lastEnd = "\r\n";
  for (const line of rest) {
    const name = nameOf(line);
    const lower = name.toLowerCase();
    const end = endOf(line);
    lastEnd = end || lastEnd;
    const colon = line.indexOf(":") + 1;
    const value = line.slice(colon, line.length - end.length);
    if (part === "request" && lower === "cookie") {
      const cookies = value
        .split(";")
        .map((c) => c.trim())
        .filter(Boolean);
      const kept: Piece[][] = [];
      for (const cookie of cookies) {
        const cookieName = nameOf(cookie);
        const mode = choose(
          `request:cookie:${cookieName.toLowerCase()}`,
          cookieName,
          "cookie",
          isSecret(cookieName) ? "redact" : "hide",
        );
        if (mode === "hide") continue;
        const eq = cookie.indexOf("=") + 1;
        const hidden =
          mode === "shorten" ? characters(cookie.length - eq) : REDACTED;
        kept.push(
          mode !== "show" && eq > 0 && cookie.length > eq
            ? [
                { text: cookie.slice(0, eq), marker: false },
                { text: hidden, marker: true },
              ]
            : [{ text: cookie, marker: false }],
        );
      }
      if (kept.length === 0) {
        hiddenHeaders++;
        out.skip(breaks(line));
        continue;
      }
      out.add(`${line.slice(0, colon)} `);
      kept.forEach((cookie, i) => {
        if (i > 0) out.add("; ");
        out.addAll(cookie);
      });
      if (kept.length < cookies.length) {
        out.add("; ");
        out.add(count(cookies.length - kept.length, "cookie"), true);
      }
      out.add(end);
      continue;
    }
    let mode: Mode;
    let keepFrom = colon + (/^[ \t]*/.exec(value)?.[0].length ?? 0);
    if (part === "response" && lower === "set-cookie") {
      const cookie = nameOf(value);
      mode = choose(
        `response:cookie:${cookie.toLowerCase()}`,
        cookie,
        "cookie",
        isSecret(cookie) ? "redact" : "hide",
      );
      keepFrom = colon + value.indexOf("=") + 1;
      if (mode === "redact") {
        // Keep the attributes: Secure and HttpOnly are often the finding.
        const valueEnd = line.indexOf(";", keepFrom);
        const stop = valueEnd === -1 ? line.length - end.length : valueEnd;
        out.add(line.slice(0, keepFrom));
        if (stop > keepFrom) out.add(REDACTED, true);
        out.add(line.slice(stop));
        continue;
      }
    } else
      mode = choose(
        `${part}:header:${lower}`,
        name,
        "header",
        SECRET_HEADERS.includes(lower) || isSecret(name)
          ? "redact"
          : KEEP[part].includes(lower)
            ? "show"
            : "hide",
      );
    if (mode === "hide") {
      hiddenHeaders++;
      out.skip(breaks(line));
      continue;
    }
    if (mode === "redact") {
      // Keep the scheme: `Bearer [redacted]` says what kind of secret it was.
      const scheme =
        /^(?:Bearer|Basic|Digest|Negotiate|NTLM|Token)[ \t]+/i.exec(
          line.slice(keepFrom),
        )?.[0] ?? "";
      out.add(line.slice(0, keepFrom + scheme.length));
      if (line.length - end.length > keepFrom + scheme.length)
        out.add(REDACTED, true);
      out.add(end);
    } else if (mode === "shorten") {
      const shown = line.slice(0, keepFrom);
      const hidden = line.length - end.length - keepFrom;
      out.add(shown);
      if (hidden > 0) out.add(characters(hidden), true);
      out.add(end);
    } else out.add(line);
  }
  if (hiddenHeaders > 0) {
    out.add(count(hiddenHeaders, "header"), true);
    out.added(lastEnd);
  }
  out.add(message.separator);

  const type = /^content-type:\s*([^\r\n]*)/im.exec(message.head)?.[1] ?? "";
  let body = message.body;
  const notes = message.note === undefined ? [] : [message.note];
  // A body cut short is not whole JSON or HTML: show it as it is.
  if (pretty && message.cut !== true) {
    const formatted = prettify(body, type);
    if (formatted.kind === "formatted") body = formatted.text;
    if (formatted.kind !== "unchanged") notes.push(formatted.note);
  }
  for (const note of notes) {
    out.add(note, true);
    if (body !== "") out.added(lastEnd);
  }
  findParams(
    body,
    /json/i.test(type) || /^\s*[{[]/.test(body),
    /x-www-form-urlencoded/i.test(type) ||
      (part === "request" && /^[^\s<{[]+=/.test(body)),
    params,
  );
  let pieces = applyParams(body, paramMode);
  if (focus) pieces = eachPlain(pieces, shortenLong);
  if (part === "response" && keepLines > 0) pieces = trim(pieces, keepLines);
  out.addAll(pieces);
  if (message.cut === true) {
    out.added(lastEnd);
    out.add("[cut: too long to show]", true);
  }

  for (const [name, longest] of params) {
    const key = `param:${name.toLowerCase()}`;
    if (list.some((c) => c.key === key)) continue;
    const automatic: Mode = isSecret(name)
      ? "redact"
      : longest > LONG
        ? "shorten"
        : "show";
    list.push({
      key,
      label: name,
      kind: "param",
      part: "both",
      mode: choices[key] ?? automatic,
      automatic,
    });
  }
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
      const piece: Piece = { ...last, text };
      if (!natural(last))
        piece.lines = Math.max(
          0,
          (last.lines ?? 0) - (breaks(last.text) - breaks(text)),
        );
      result[result.length - 1] = piece;
      return result;
    }
    result.pop();
  }
}

/** A line as shown, with its number in the original if it has one. */
export type Row = { number?: number; pieces: Piece[] };

/**
 * Split the pieces into lines. A line takes the number it has in the
 * original, so hidden lines show as a jump. Lines that only hold markers,
 * or that were added for them, have no number.
 */
export function toRows(pieces: Piece[]): Row[] {
  const rows: Row[] = [];
  let row: Row = { pieces: [] };
  let line = 1;
  const end = () => {
    rows.push(row);
    row = { pieces: [] };
  };
  for (const piece of pieces) {
    const own = natural(piece);
    const parts = piece.text.split(/(?<=\n)/);
    for (const part of parts) {
      if (part === "") continue;
      const text = part.replace(/\r?\n$/, "");
      if (own && !piece.marker && row.number === undefined) row.number = line;
      if (text !== "") row.pieces.push({ ...piece, text, lines: 0 });
      if (part.endsWith("\n")) {
        if (own) line++;
        end();
      }
    }
    if (!own) line += piece.lines ?? 0;
  }
  if (row.pieces.length > 0) end();
  return rows.map((r) => ({
    ...r,
    pieces: r.pieces.map(({ text, marker, role }) =>
      role === undefined ? { text, marker } : { text, marker, role },
    ),
  }));
}
