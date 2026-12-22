import { describe, expect, it } from "vitest";

import type { Piece } from "../src/focus";
import { detectArrays, subsetRecords } from "../src/records";
import { formatJson } from "../src/pretty";

const breaks = (text: string) => (text.match(/\n/g) ?? []).length;
const joined = (pieces: Piece[]) => pieces.map((p) => p.text).join("");
/** Original line breaks must be conserved, or line numbers after drift. */
const accounted = (pieces: Piece[]) =>
  pieces.reduce((n, p) => n + (p.lines ?? breaks(p.text)), 0);
const markers = (pieces: Piece[]) => pieces.filter((p) => p.marker);

const SCALARS = formatJson("[1,2,3,4,5]"); // one array, index 0

describe("detectArrays", () => {
  it("lists arrays largest first, with index, path and length", () => {
    const body =
      '{"data":{"users":{"edges":[{"n":1},{"n":2},{"n":3}]}},"meta":{"tags":["a","b"]}}';
    expect(detectArrays(body)).toEqual([
      { index: 0, path: "data.users.edges", length: 3 },
      { index: 1, path: "meta.tags", length: 2 },
    ]);
  });
  it("finds nested arrays with an indexed path", () => {
    const body = '{"rows":[{"cells":[1,2]},{"cells":[3]}]}';
    expect(detectArrays(body)).toEqual([
      { index: 0, path: "rows", length: 2 },
      { index: 1, path: "rows[0].cells", length: 2 },
      { index: 2, path: "rows[1].cells", length: 1 },
    ]);
  });
  it("handles a root array of scalars", () => {
    expect(detectArrays("[1,2,3]")).toEqual([
      { index: 0, path: "$", length: 3 },
    ]);
  });
  it("is inactive on an object with no array", () => {
    expect(detectArrays('{"a":1,"b":{"c":2}}')).toEqual([]);
  });
  it("is inactive and never throws on malformed or non-JSON bodies", () => {
    expect(detectArrays("not json at all")).toEqual([]);
    expect(detectArrays('{"a":[1,2,')).toEqual([]);
    expect(detectArrays("")).toEqual([]);
  });
});

describe("subsetRecords", () => {
  it("addresses arrays by index even when two render to the same path", () => {
    // Both arrays render to "a.b" (a dotted key vs a nested key), so a path
    // key would collide; the index keeps them distinct and addressable.
    const body = '{"a.b":[1,2,3],"a":{"b":[9,9]}}';
    const arrays = detectArrays(body);
    expect(arrays.map((a) => a.path)).toEqual(["a.b", "a.b"]);
    const two = arrays.find((a) => a.length === 2);
    expect(two).toBeDefined();
    const text = joined(subsetRecords(body, two?.index ?? -1, 1, 1));
    expect(text).toContain("9"); // the [9,9] array was sliced
    expect(text).toContain("[1,2,3]"); // the other array is left intact
    expect(markers(subsetRecords(body, two?.index ?? -1, 1, 1))).toHaveLength(1);
  });

  it("returns the text unchanged when the index is out of range", () => {
    const pieces = subsetRecords(SCALARS, 5, 1, 3);
    expect(joined(pieces)).toBe(SCALARS);
    expect(markers(pieces)).toHaveLength(0);
  });

  it("keeps a whole array (no markers) when the range covers it all", () => {
    const pieces = subsetRecords(SCALARS, 0, 0, 100); // clamped to 1..5
    expect(joined(pieces)).toBe(SCALARS);
    expect(markers(pieces)).toHaveLength(0);
  });

  it("collapses a mid-array range into two markers with correct line counts", () => {
    const pieces = subsetRecords(SCALARS, 0, 3, 3); // keep only record 3
    const ms = markers(pieces);
    expect(ms.map((m) => m.text)).toEqual([
      "… 2 more records …",
      "… 2 more records …",
    ]);
    // Each marker stands for one extra line (two one-line records joined by a
    // separator that is kept), so lines = 1; and the body's total is conserved.
    expect(ms.every((m) => m.lines === 1)).toBe(true);
    expect(accounted(pieces)).toBe(breaks(SCALARS));
    // The kept value is present once, the hidden ones are gone.
    expect(joined(pieces)).toContain("3");
    expect(joined(pieces)).not.toContain("1");
    expect(joined(pieces)).not.toContain("5");
  });

  it("marks only before or only after at the ends of the array", () => {
    expect(markers(subsetRecords(SCALARS, 0, 1, 3)).map((m) => m.text)).toEqual([
      "… 2 more records …",
    ]);
    expect(markers(subsetRecords(SCALARS, 0, 3, 5)).map((m) => m.text)).toEqual([
      "… 2 more records …",
    ]);
  });

  it("uses the singular for one hidden record", () => {
    expect(markers(subsetRecords(SCALARS, 0, 2, 5)).map((m) => m.text)).toEqual([
      "… 1 more record …",
    ]);
  });

  it("swaps a reversed range (from > to)", () => {
    const rev = subsetRecords(SCALARS, 0, 4, 2);
    const fwd = subsetRecords(SCALARS, 0, 2, 4);
    expect(joined(rev)).toBe(joined(fwd));
    expect(markers(rev).map((m) => m.text)).toEqual([
      "… 1 more record …",
      "… 1 more record …",
    ]);
  });

  it("preserves big integers and unicode escapes in the kept slice verbatim", () => {
    const body = formatJson(
      '[{"id":1},{"id":12345678901234567890,"name":"caf\\u00e9 \\"x\\""},{"id":3}]',
    );
    const pieces = subsetRecords(body, 0, 2, 2); // keep the middle record
    const text = joined(pieces);
    expect(text).toContain("12345678901234567890");
    expect(text).toContain('caf\\u00e9 \\"x\\"');
    expect(accounted(pieces)).toBe(breaks(body));
  });

  it("slices a nested array by its index, leaving the outer JSON intact", () => {
    const body = formatJson(
      '{"data":{"edges":[{"n":1},{"n":2},{"n":3},{"n":4}]}}',
    );
    const pieces = subsetRecords(body, 0, 2, 3); // the sole array is index 0
    const text = joined(pieces);
    expect(text).toContain('"data"');
    expect(text).toContain('"edges"');
    expect(markers(pieces).map((m) => m.text)).toEqual([
      "… 1 more record …",
      "… 1 more record …",
    ]);
    expect(accounted(pieces)).toBe(breaks(body));
  });
});
