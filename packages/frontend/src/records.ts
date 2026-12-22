/**
 * Records subset: show a chosen slice of a large JSON array (e.g. a GraphQL
 * query that returns hundreds of records) and collapse the rest into grey
 * markers. Like Pretty, it never parses-and-reprints values — it slices the
 * response text by element boundaries, so big numbers and escapes survive
 * byte-for-byte. The one JSON text scanner here (`scanArraySpans`, built on
 * `jsonValueEnd`) powers both the dropdown's detection and the slice.
 */
import type { Piece } from "./focus";

/** Where a JSON value that starts at `from` ends (one past its last char). */
export function jsonValueEnd(text: string, from: number): number {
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

/** One array found in the body: its path, length and element text spans. */
export type ArraySpan = {
  /** Dotted/indexed JSON path, e.g. `data.users.edges`; `$` for a root array. */
  path: string;
  length: number;
  /** Index of the opening `[`. */
  open: number;
  /** Index of the closing `]`. */
  close: number;
  /** Byte span of each element value, in document order. */
  elements: { start: number; end: number }[];
};

/** A detected array, for the Array dropdown. `index` is its document-order
 * position among all arrays — a stable identity even when two arrays render to
 * the same path (a key with a dot/bracket, or a duplicate key). */
export type DetectedArray = { index: number; path: string; length: number };

type Seg = { key: string } | { index: number };

const renderPath = (segs: Seg[]): string => {
  if (segs.length === 0) return "$";
  let s = "";
  for (const seg of segs)
    s += "key" in seg ? (s === "" ? seg.key : `.${seg.key}`) : `[${seg.index}]`;
  return s;
};

const skipWs = (text: string, i: number): number => {
  while (i < text.length && /\s/.test(text[i] ?? "")) i++;
  return i;
};

/** The decoded text of a JSON string literal (for a key). */
const decodeString = (literal: string): string => JSON.parse(literal) as string;

function scanValue(
  text: string,
  i: number,
  segs: Seg[],
  out: ArraySpan[],
): number {
  i = skipWs(text, i);
  const c = text[i];
  if (c === "[") return scanArray(text, i, segs, out);
  if (c === "{") return scanObject(text, i, segs, out);
  if (c === undefined) return text.length;
  return jsonValueEnd(text, i);
}

function scanObject(
  text: string,
  i: number,
  segs: Seg[],
  out: ArraySpan[],
): number {
  i = skipWs(text, i + 1); // past '{'
  for (;;) {
    const c = text[i];
    if (c === "}" || c === undefined) return i + 1;
    if (c !== '"') return i; // not a key: give up on this object
    const keyEnd = jsonValueEnd(text, i);
    const key = decodeString(text.slice(i, keyEnd));
    i = skipWs(text, keyEnd);
    if (text[i] !== ":") return i;
    i = scanValue(text, i + 1, [...segs, { key }], out);
    i = skipWs(text, i);
    if (text[i] === ",") i = skipWs(text, i + 1);
    else return text[i] === "}" ? i + 1 : i;
  }
}

function scanArray(
  text: string,
  open: number,
  segs: Seg[],
  out: ArraySpan[],
): number {
  // Record the array before its elements, so an outer array lists before the
  // arrays nested inside it (and wins a length tie as the dropdown default).
  const elements: { start: number; end: number }[] = [];
  const span: ArraySpan = {
    path: renderPath(segs),
    length: 0,
    open,
    close: 0,
    elements,
  };
  out.push(span);
  const stop = (close: number) => {
    span.close = close;
    span.length = elements.length;
  };
  let i = skipWs(text, open + 1);
  for (;;) {
    const c = text[i];
    if (c === "]" || c === undefined) {
      stop(i);
      return i + 1;
    }
    const start = i;
    const end = scanValue(text, i, [...segs, { index: elements.length }], out);
    elements.push({ start, end });
    i = skipWs(text, end);
    if (text[i] === ",") i = skipWs(text, i + 1);
    else if (text[i] !== "]") {
      stop(i); // malformed: record what we have and stop
      return i;
    }
  }
}

/** Every JSON array in `text`, with element spans. `[]` on invalid text. */
export function scanArraySpans(text: string): ArraySpan[] {
  const out: ArraySpan[] = [];
  try {
    scanValue(text, 0, [], out);
  } catch {
    return [];
  }
  return out;
}

const isJson = (text: string): boolean => {
  try {
    JSON.parse(text);
    return true;
  } catch {
    return false;
  }
};

/**
 * Every array in a JSON body, largest first (the default), each with its path
 * and length. Empty on a non-JSON or array-less body, so the feature stays
 * off. Validates with `JSON.parse` so malformed text never reports arrays;
 * paths and lengths are whitespace-independent, so they match the pretty body
 * the slice runs on.
 */
export function detectArrays(body: string): DetectedArray[] {
  const text = body.trim();
  if (text === "" || !isJson(text)) return [];
  return scanArraySpans(text)
    .map((s, i) => ({ index: i, path: s.path, length: s.length }))
    .filter((a) => a.length >= 1)
    .sort((a, b) => b.length - a.length); // stable: ties keep document order
}

const breaks = (text: string): number => (text.match(/\n/g) ?? []).length;
const clamp = (n: number, lo: number, hi: number): number =>
  Math.min(Math.max(Math.round(n), lo), hi);
const marker = (n: number): string =>
  `… ${n.toLocaleString("en-US")} more record${n === 1 ? "" : "s"} …`;

/**
 * Slice the array at document-order `index` in `text` to the 1-based range
 * `from..to` (clamped to the array, reversed is swapped), collapsing the
 * dropped runs before and after into one grey marker each. Returns pieces:
 * kept text is verbatim substrings of `text`, so values are untouched; each
 * marker carries the original line count it stands for. The surrounding JSON
 * is kept intact. On a missing index or empty array the text is unchanged.
 */
export function subsetRecords(
  text: string,
  index: number,
  from: number,
  to: number,
): Piece[] {
  const span = scanArraySpans(text)[index];
  if (!span || span.length === 0) return [{ text, marker: false }];
  const n = span.length;
  const els = span.elements;
  let lo = clamp(from, 1, n);
  let hi = clamp(to, 1, n);
  if (lo > hi) [lo, hi] = [hi, lo];
  const A = span.open + 1; // just after '['
  const first = els[lo - 1];
  const last = els[hi - 1];
  if (!first || !last) return [{ text, marker: false }];

  const firstEl = els[0];
  const lastEl = els[n - 1];
  const before = els[lo - 2]; // last omitted-before element
  const afterFirst = els[hi]; // first omitted-after element
  if (!firstEl || !lastEl) return [{ text, marker: false }];

  const out: Piece[] = [];
  const push = (t: string, mark = false, lines?: number) => {
    if (t === "" && lines === undefined) return;
    out.push(
      lines === undefined
        ? { text: t, marker: mark }
        : { text: t, marker: mark, lines },
    );
  };
  push(text.slice(0, A)); // "...["
  if (lo > 1 && before) {
    push(text.slice(A, firstEl.start)); // newline + indent before the array
    push(marker(lo - 1), true, breaks(text.slice(firstEl.start, before.end)));
    push(text.slice(before.end, first.start)); // ",\n  " on to the kept run
  } else {
    push(text.slice(A, first.start)); // indent before the first kept element
  }
  push(text.slice(first.start, last.end)); // kept elements, verbatim
  if (hi < n && afterFirst) {
    push(text.slice(last.end, afterFirst.start)); // ",\n  "
    push(
      marker(n - hi),
      true,
      breaks(text.slice(afterFirst.start, lastEl.end)),
    );
    push(text.slice(lastEl.end, span.close)); // "\n" before ']'
  } else {
    push(text.slice(last.end, span.close)); // whitespace before ']'
  }
  push(text.slice(span.close)); // "]..."
  return out;
}
