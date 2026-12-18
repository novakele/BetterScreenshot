/**
 * Pretty bodies: JSON indented, the GraphQL query of a request broken into
 * lines, HTML and XML one tag per line. Only white space changes: every
 * other character is kept as it was, so numbers, escapes and key order stay
 * exactly as sent.
 */

export type Pretty =
  | { kind: "formatted"; text: string; note: string }
  | { kind: "unchanged" }
  | { kind: "invalid"; note: string };

/** Larger bodies stay raw: formatting them would only make them larger. */
export const MAX_PRETTY = 1_000_000;
const INDENT = "  ";

export function prettify(body: string, contentType: string): Pretty {
  const text = body.trim();
  if (text === "" || body.length > MAX_PRETTY) return { kind: "unchanged" };
  const saysJson = /json/i.test(contentType);
  if (saysJson || /^[{[]/.test(text)) {
    if (!isJson(text))
      return saysJson
        ? { kind: "invalid", note: "[not formatted: invalid JSON]" }
        : { kind: "unchanged" };
    const formatted = formatJson(text);
    return formatted === text
      ? { kind: "unchanged" }
      : { kind: "formatted", text: formatted, note: "[body formatted]" };
  }
  if (/html|xml/i.test(contentType) || /^</.test(text)) {
    if (!text.startsWith("<")) return { kind: "unchanged" };
    const formatted = formatMarkup(text);
    return formatted === text
      ? { kind: "unchanged" }
      : { kind: "formatted", text: formatted, note: "[body formatted]" };
  }
  return { kind: "unchanged" };
}

function isJson(text: string): boolean {
  try {
    JSON.parse(text);
    return true;
  } catch {
    return false;
  }
}

/**
 * Indent JSON by walking its characters, without parsing values, so that
 * `12345678901234567890` or `"\u00e9"` stay exactly as they were. The text
 * must be valid JSON. A string under a `query` key that looks like GraphQL
 * is broken into lines inside its quotes.
 */
export function formatJson(text: string): string {
  let out = "";
  let depth = 0;
  let lastKey = "";
  const newline = () => `\n${INDENT.repeat(depth)}`;
  for (let i = 0; i < text.length; i++) {
    const c = text[i] ?? "";
    if (c === '"') {
      const end = stringEnd(text, i);
      const literal = text.slice(i, end);
      const isKey = /^\s*:/.test(text.slice(end, end + 20));
      if (isKey) {
        lastKey = literal;
        out += literal;
      } else if (lastKey === '"query"' && looksGraphql(literal))
        out += graphqlInJson(literal, depth);
      else out += literal;
      if (!isKey) lastKey = "";
      i = end - 1;
    } else if (c === "{" || c === "[") {
      const close = c === "{" ? "}" : "]";
      const next = text.slice(i + 1).search(/\S/);
      if (text[i + 1 + next] === close) {
        out += c + close;
        i += next + 1;
        continue;
      }
      depth++;
      out += c + newline();
    } else if (c === "}" || c === "]") {
      depth--;
      out += newline() + c;
    } else if (c === ",") out += c + newline();
    else if (c === ":") out += ": ";
    else if (!/\s/.test(c)) out += c;
  }
  return out;
}

/** Index just after the string literal that starts at `start`. */
function stringEnd(text: string, start: number): number {
  let i = start + 1;
  while (i < text.length) {
    const c = text[i];
    if (c === "\\") i += 2;
    else if (c === '"') return i + 1;
    else i++;
  }
  return text.length;
}

const looksGraphql = (literal: string) =>
  /^"\s*(?:query|mutation|subscription|fragment|\{)/.test(literal) &&
  literal.includes("{");

/** The query inside its quotes, one field per line, indented under its key. */
function graphqlInJson(literal: string, depth: number): string {
  let query: unknown;
  try {
    query = JSON.parse(literal);
  } catch {
    return literal;
  }
  if (typeof query !== "string") return literal;
  const pad = INDENT.repeat(depth);
  const lines = formatGraphql(query)
    .split("\n")
    .map((l) => JSON.stringify(l).slice(1, -1));
  return `"${lines.join(`\n${pad}`)}"`;
}

const GRAPHQL_TOKEN =
  /"(?:[^"\\\n]|\\.)*"|#[^\n]*|\.\.\.|[{}()[\]:,=!@$|&]|[^\s{}()[\]:,=!@$|&"#]+/g;

/**
 * Break a GraphQL document into lines: one field per line, nested
 * selections indented. Arguments, directives, aliases and fragment spreads
 * stay on the line of their field.
 */
export function formatGraphql(query: string): string {
  const tokens = query.match(GRAPHQL_TOKEN) ?? [];
  const lines: string[] = [];
  let depth = 0;
  let parens = 0;
  let line = "";
  let prev = "";
  const flush = () => {
    if (line !== "") lines.push(INDENT.repeat(depth) + line);
    line = "";
  };
  for (const token of tokens) {
    if (token.startsWith("#")) {
      flush();
      line = token;
      flush();
      prev = "";
      continue;
    }
    if (parens > 0) {
      if (token === "(") parens++;
      else if (token === ")") parens--;
      line += token === "," ? "," : join(line, prev, token);
    } else if (token === "(") {
      parens++;
      line += token;
    } else if (token === "{") {
      line += line === "" ? "{" : " {";
      flush();
      depth++;
    } else if (token === "}") {
      flush();
      depth = Math.max(0, depth - 1);
      line = "}";
      flush();
    } else if (token === ",") {
      // Commas between fields are optional in GraphQL.
    } else if (depth > 0 && line !== "" && startsField(prev, token)) {
      flush();
      line = token;
    } else line += join(line, prev, token);
    prev = token;
  }
  flush();
  return lines.join("\n");
}

/** Inside a selection, a name after a complete field starts a new field. */
const startsField = (prev: string, token: string) =>
  !["...", ":", "on", "@", "$", "=", "!", "|", "&"].includes(prev) &&
  !["on", "@", ":", "!", "=", "|", "&"].includes(token);

const join = (line: string, prev: string, token: string) =>
  line === "" ||
  ["(", "@", "$", "["].includes(prev) ||
  (prev === "..." && token !== "on")
    ? token
    : [")", "]", "!", ":"].includes(token)
      ? token
      : ` ${token}`;

const VOID = new Set([
  "area",
  "base",
  "br",
  "col",
  "embed",
  "hr",
  "img",
  "input",
  "link",
  "meta",
  "param",
  "source",
  "track",
  "wbr",
]);
const RAW = new Set(["script", "style", "pre", "textarea"]);

/**
 * One tag per line, indented by nesting. Text stays on the line of its tag,
 * and so do tags inside text: `<h1>No results for <b>x</b></h1>` stays one
 * line, so a reflected payload is never pulled apart. The content of
 * `script` and `style` is indented, and `pre` and `textarea` are kept as
 * they are.
 */
export function formatMarkup(text: string): string {
  const lines: string[] = [];
  let depth = 0;
  let line = "";
  let lineDepth = 0;
  /** The element that opened this line, while its closing tag can join it. */
  let simple = "";
  /** The line holds text: tags now go on it, inline. */
  let mixed = false;
  /** Elements opened inline on this line and not closed yet. */
  let inline = 0;
  const flush = () => {
    if (line.trim() !== "") lines.push(INDENT.repeat(lineDepth) + line.trim());
    line = "";
    simple = "";
    mixed = false;
    inline = 0;
  };
  const start = (raw: string) => {
    flush();
    lineDepth = depth;
    line = raw;
  };
  const tag = /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<[!?/]?[^<>]*>/g;
  let at = 0;
  for (let m = tag.exec(text); m; m = tag.exec(text)) {
    const between = text.slice(at, m.index).replace(/\s+/g, " ");
    if (between.trim() !== "") {
      if (line === "") start(between.trim());
      else line += line.endsWith(">") && !mixed ? between.trimStart() : between;
      mixed = true;
    } else if (mixed && between !== "") line += " ";
    const raw = m[0];
    const name = /^<\/?([a-zA-Z][\w:.-]*)/.exec(raw)?.[1]?.toLowerCase() ?? "";
    at = m.index + raw.length;
    if (raw.startsWith("</")) {
      if (inline > 0) {
        inline--;
        line += raw;
        continue;
      }
      depth = Math.max(0, depth - 1);
      if (simple !== "" && simple === name) {
        line = line.trimEnd() + raw;
        flush();
      } else start(raw);
      continue;
    }
    const opens =
      name !== "" &&
      !raw.endsWith("/>") &&
      !VOID.has(name) &&
      !/^<[!?]/.test(raw);
    if (mixed) {
      // Inside text: keep the tag, and what a raw element holds, on the line.
      line += raw;
      if (opens && RAW.has(name)) {
        const stop = closeOf(text, name, at);
        const close = /^<\/[^>]*>/.exec(text.slice(stop))?.[0] ?? "";
        line += text.slice(at, stop).replace(/\s*\r?\n\s*/g, " ") + close;
        tag.lastIndex = at = stop + close.length;
      } else if (opens) inline++;
      continue;
    }
    start(raw);
    if (opens && RAW.has(name)) {
      const stop = closeOf(text, name, at);
      const close = /^<\/[^>]*>/.exec(text.slice(stop))?.[0] ?? "";
      const inner = text.slice(at, stop);
      if (name !== "script" && name !== "style") line += inner + close;
      else if (!inner.includes("\n")) line += inner.trim() + close;
      else {
        // Code on several lines: each line one level in, as in an editor.
        flush();
        for (const code of inner.split(/\r?\n/)) {
          lineDepth = depth + 1;
          line = code.trim();
          flush();
        }
        lineDepth = depth;
        line = close;
      }
      flush();
      tag.lastIndex = at = stop + close.length;
      continue;
    }
    if (opens) {
      depth++;
      simple = name;
    }
  }
  const rest = text.slice(at).replace(/\s+/g, " ").trim();
  if (rest !== "") {
    if (line === "") start(rest);
    else line += rest;
  }
  flush();
  return lines.join("\n");
}

/** Where the closing tag of a `script`, `style`, `pre` or `textarea` starts. */
function closeOf(text: string, name: string, from: number): number {
  const end = text.toLowerCase().indexOf(`</${name}`, from);
  return end === -1 ? text.length : end;
}
