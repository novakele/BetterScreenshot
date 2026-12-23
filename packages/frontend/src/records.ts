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
  `[+${n.toLocaleString("en-US")} record${n === 1 ? "" : "s"}]`;

/** 1-based inclusive window of records to keep. */
export type RecordRange = { from: number; to: number };
/** One sliced array (document-order `index`) and the windows to keep of it. */
export type RecordSlice = { index: number; ranges: RecordRange[] };

/**
 * A boolean per record (index 0 = first) of a `length`-long array: true to keep.
 * Mirrors `subsetRecords`' clamping and reversed-window handling, so the UI's
 * kept-set and the slice agree. Out-of-range windows clamp in; an empty list
 * keeps nothing.
 */
export function rangesToKept(ranges: RecordRange[], length: number): boolean[] {
  const kept = new Array<boolean>(length).fill(false);
  for (const r of ranges) {
    let lo = clamp(r.from, 1, length);
    let hi = clamp(r.to, 1, length);
    if (lo > hi) [lo, hi] = [hi, lo];
    for (let k = lo; k <= hi; k++) kept[k - 1] = true;
  }
  return kept;
}

/** The kept-set as a minimal union of 1-based windows (merged, in order).
 * An all-false kept-set yields `[]`, which `subsetRecords` reads as "keep all"
 * (the opposite of "keep none"): callers must guarantee at least one kept. */
export function keptToRanges(kept: boolean[]): RecordRange[] {
  const ranges: RecordRange[] = [];
  for (let i = 0; i < kept.length;) {
    if (kept[i] !== true) {
      i++;
      continue;
    }
    let j = i;
    while (j + 1 < kept.length && kept[j + 1] === true) j++;
    ranges.push({ from: i + 1, to: j + 1 });
    i = j + 1;
  }
  return ranges;
}

/** A one-line, generic label for each record of every array (document order),
 * built from the raw element text — whitespace collapsed, truncated — so values
 * survive (never parsed) and the user can pick records by what is in them. */
export function recordSummaries(
  body: string,
): { index: number; summaries: string[] }[] {
  return scanArraySpans(body).map((span, index) => ({
    index,
    summaries: span.elements.map((e) => summarize(body.slice(e.start, e.end))),
  }));
}

const SUMMARY_MAX = 80;
const summarize = (text: string): string => {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > SUMMARY_MAX
    ? flat.slice(0, SUMMARY_MAX - 1) + "\u2026"
    : flat;
};

/**
 * Slice one or more JSON arrays in `text`, each to a union of 1-based windows
 * (clamped to its length, reversed windows swapped), collapsing every dropped
 * run of records into a grey marker. Returns pieces: kept text is verbatim
 * substrings of `text`, so values are untouched; each marker carries the
 * original line count it stands for. The surrounding JSON — and every array
 * not named — is kept intact. A dropped run that falls inside another dropped
 * run (a sliced array nested in a collapsed record of an outer one) is
 * swallowed by it. On no effective drop the text is returned unchanged.
 */
export function subsetRecords(text: string, slices: RecordSlice[]): Piece[] {
  const spans = scanArraySpans(text);
  // Each maximal run of dropped records becomes one collapse span over the
  // records' own text (not the separators around them, which stay verbatim).
  const drops: { start: number; end: number; count: number }[] = [];
  for (const { index, ranges } of slices) {
    const span = spans[index];
    if (!span || span.length === 0 || ranges.length === 0) continue;
    const n = span.length;
    const els = span.elements;
    const kept = new Array<boolean>(n).fill(false);
    for (const r of ranges) {
      let lo = clamp(r.from, 1, n);
      let hi = clamp(r.to, 1, n);
      if (lo > hi) [lo, hi] = [hi, lo];
      for (let k = lo; k <= hi; k++) kept[k - 1] = true;
    }
    for (let i = 0; i < n;) {
      if (kept[i] === true) {
        i++;
        continue;
      }
      let j = i;
      while (j + 1 < n && kept[j + 1] !== true) j++;
      const a = els[i];
      const b = els[j];
      if (a && b) drops.push({ start: a.start, end: b.end, count: j - i + 1 });
      i = j + 1;
    }
  }
  if (drops.length === 0) return [{ text, marker: false }];
  // Widest-first at each start, then skip any span swallowed by the one before
  // it (a nested sliced array inside a collapsed record).
  drops.sort((x, y) => x.start - y.start || y.end - x.end);
  const out: Piece[] = [];
  let pos = 0;
  for (const d of drops) {
    if (d.start < pos) continue;
    if (pos < d.start)
      out.push({ text: text.slice(pos, d.start), marker: false });
    out.push({
      text: marker(d.count),
      marker: true,
      lines: breaks(text.slice(d.start, d.end)),
    });
    pos = d.end;
  }
  if (pos < text.length) out.push({ text: text.slice(pos), marker: false });
  return out;
}
