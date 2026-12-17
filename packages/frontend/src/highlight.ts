import type { Part, Piece } from "@/focus";

/**
 * Colours of Caido's own HTTP editor, as `--color-syntax-<role>`. The same
 * parts get the same colour as in Caido, in both schemes.
 */
export type Role =
  | "constant"
  | "version"
  | "string"
  | "number"
  | "boolean"
  | "name"
  | "header-name"
  | "attribute"
  | "cookie-value"
  | "property"
  | "punctuation"
  | "meta"
  | "comment";
export const ROLES: Role[] = [
  "constant",
  "version",
  "string",
  "number",
  "boolean",
  "name",
  "header-name",
  "attribute",
  "cookie-value",
  "property",
  "punctuation",
  "meta",
  "comment",
];

type Span = { from: number; to: number; role: Role };

/** Bigger texts are shown without colours, to stay fast. */
const MAX_TEXT = 500_000;

class Spans {
  readonly list: Span[] = [];
  add(from: number, to: number, role: Role) {
    if (to > from) this.list.push({ from, to, role });
  }
  /** Colour the groups of a match, which must use the `d` flag. */
  groups(m: RegExpExecArray, offset: number, roles: (Role | undefined)[]) {
    roles.forEach((role, i) => {
      const at = m.indices?.[i + 1];
      if (role && at) this.add(offset + at[0], offset + at[1], role);
    });
  }
}

/** `a=1&b=2`: names, values and the signs between them. */
function pairs(text: string, offset: number, spans: Spans) {
  for (const m of text.matchAll(/([^&=;\s]+)(=)?([^&;\s]*)|([&;])/dg)) {
    if (m[4] !== undefined) {
      spans.groups(m, offset, [undefined, undefined, undefined, "meta"]);
      continue;
    }
    spans.groups(m, offset, ["name", "meta", "boolean"]);
  }
}

function requestLine(line: string, spans: Spans) {
  const m = /^(\S+)( +)(\S*?)( +)(HTTP\/[\d.]+)?$/d.exec(line);
  if (!m) return;
  spans.groups(m, 0, ["constant", undefined, undefined, undefined, "version"]);
  const target = m[3] ?? "";
  const query = target.indexOf("?");
  const start = m.indices?.[3]?.[0] ?? 0;
  if (query === -1) return;
  spans.add(start + query, start + query + 1, "meta");
  pairs(target.slice(query + 1), start + query + 1, spans);
}

function statusLine(line: string, spans: Spans) {
  const m = /^(HTTP\/[\d.]+)( +)(\d{3})( +)?(.*)$/d.exec(line);
  if (m)
    spans.groups(m, 0, ["version", undefined, "string", undefined, "constant"]);
}

function header(line: string, offset: number, part: Part, spans: Spans) {
  // Markers such as `[3 headers hidden]` have no colon.
  const m = /^([^:\s[][^:\r\n]*)(:)([ \t]*)(.*)$/d.exec(line);
  if (!m) return;
  spans.groups(m, offset, ["header-name", "meta"]);
  const name = (m[1] ?? "").toLowerCase();
  const valueAt = offset + (m.indices?.[4]?.[0] ?? line.length);
  const value = m[4] ?? "";
  const cookie = /([^=;\s]+)(=)([^;]*)|(;)/dg;
  if (part === "request" && name === "cookie")
    for (const c of value.matchAll(cookie))
      spans.groups(c, valueAt, ["attribute", "meta", "cookie-value", "meta"]);
  if (part === "response" && name === "set-cookie") {
    const first = /^([^=;\s]+)(=)([^;]*)/d.exec(value);
    if (first)
      spans.groups(first, valueAt, ["attribute", "meta", "cookie-value"]);
    for (const a of value.matchAll(/(;)\s*([^=;]+)/dg))
      spans.groups(a, valueAt, ["meta", "name"]);
  }
}

function json(text: string, offset: number, spans: Spans) {
  const token =
    /("(?:[^"\\\r\n]|\\.)*"?)(\s*:)?|(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)|\b(true|false)\b|\b(null)\b|([{}[\],:])/dg;
  for (const m of text.matchAll(token)) {
    if (m[1] !== undefined) {
      spans.groups(m, offset, [
        m[2] === undefined ? "string" : "property",
        "meta",
      ]);
      continue;
    }
    spans.groups(m, offset, [
      undefined,
      undefined,
      "number",
      "boolean",
      "constant",
      "punctuation",
    ]);
  }
}

function markup(text: string, offset: number, spans: Spans) {
  for (const m of text.matchAll(
    /<!--[\s\S]*?(?:-->|$)|<[!?/]?([A-Za-z][\w:.-]*)?[^<>]*>?/g,
  )) {
    const at = offset + m.index;
    if (m[0].startsWith("<!--")) {
      spans.add(at, at + m[0].length, "comment");
      continue;
    }
    const name = m[1] ?? "";
    const nameAt = m[0].indexOf(name, 1);
    spans.add(at, at + (name === "" ? 1 : nameAt), "punctuation");
    spans.add(at + nameAt, at + nameAt + name.length, "constant");
    const rest = m[0].slice(nameAt + name.length);
    const restAt = at + nameAt + name.length;
    for (const a of rest.matchAll(
      /([^\s=<>"'/]+)(?:(\s*=\s*)("[^"]*"?|'[^']*'?|[^\s>]+))?/dg,
    ))
      spans.groups(a, restAt, ["attribute", "meta", "string"]);
    if (m[0].endsWith(">"))
      spans.add(
        at + m[0].length - (m[0].endsWith("/>") ? 2 : 1),
        at + m[0].length,
        "punctuation",
      );
  }
}

/** Where each part of a message is, and its role. */
export function spansOf(text: string, part: Part): Span[] {
  const spans = new Spans();
  if (text.length > MAX_TEXT) return spans.list;
  const blank = /\r?\n\r?\n/.exec(text);
  const headEnd = blank ? blank.index : text.length;
  let at = 0;
  for (const line of text.slice(0, headEnd).split("\n")) {
    const clean = line.replace(/\r$/, "");
    if (at === 0)
      if (part === "request") requestLine(clean, spans);
      else statusLine(clean, spans);
    else header(clean, at, part, spans);
    at += line.length + 1;
  }
  if (!blank) return spans.list;
  const bodyAt = blank.index + blank[0].length;
  const body = text.slice(bodyAt);
  const type =
    /^content-type:[ \t]*([^\r\n]*)/im.exec(text.slice(0, headEnd))?.[1] ?? "";
  if (/json/i.test(type) || (type === "" && /^\s*[{[]/.test(body)))
    json(body, bodyAt, spans);
  else if (/x-www-form-urlencoded/i.test(type)) pairs(body, bodyAt, spans);
  else if (/html|xml|svg/i.test(type) || (type === "" && /^\s*</.test(body)))
    markup(body, bodyAt, spans);
  spans.list.sort((a, b) => a.from - b.from);
  return spans.list;
}

/**
 * Give each piece the role of its text. Markers keep their own look, and text
 * that only lines up the layout is left alone.
 */
export function highlight(pieces: Piece[], part: Part): Piece[] {
  const text = pieces.map((p) => p.text).join("");
  const spans = spansOf(text, part);
  if (spans.length === 0) return pieces;
  const out: Piece[] = [];
  let at = 0;
  let next = 0;
  for (const piece of pieces) {
    const from = at;
    at += piece.text.length;
    const natural = piece.lines === undefined;
    if (piece.marker || !natural) {
      out.push(piece);
      continue;
    }
    let cut = from;
    const push = (to: number, role?: Role) => {
      if (to <= cut) return;
      const part: Piece = { ...piece, text: text.slice(cut, to) };
      if (role) part.role = role;
      out.push(part);
      cut = to;
    };
    while (next < spans.length && (spans[next]?.to ?? 0) <= from) next++;
    for (let i = next; i < spans.length; i++) {
      const span = spans[i];
      if (!span || span.from >= at) break;
      if (span.to <= cut) continue;
      push(Math.max(span.from, cut));
      push(Math.min(span.to, at), span.role);
    }
    push(at);
  }
  return out;
}
