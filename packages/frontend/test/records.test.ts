import { describe, expect, it } from "vitest";

import type { Piece } from "../src/focus";
import {
  detectArrays,
  keptToRanges,
  rangesToKept,
  recordSummaries,
  subsetRecords,
} from "../src/records";
import { formatJson } from "../src/pretty";

const breaks = (text: string) => (text.match(/\n/g) ?? []).length;
const joined = (pieces: Piece[]) => pieces.map((p) => p.text).join("");
/** Original line breaks must be conserved, or line numbers after drift. */
const accounted = (pieces: Piece[]) =>
  pieces.reduce((n, p) => n + (p.lines ?? breaks(p.text)), 0);
const markers = (pieces: Piece[]) => pieces.filter((p) => p.marker);

const SCALARS = formatJson("[1,2,3,4,5]"); // one array, index 0

/** One array sliced to a single from–to window (the common case). */
const one = (index: number, from: number, to: number) => [
  { index, ranges: [{ from, to }] },
];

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
    const text = joined(subsetRecords(body, one(two?.index ?? -1, 1, 1)));
    expect(text).toContain("9"); // the [9,9] array was sliced
    expect(text).toContain("[1,2,3]"); // the other array is left intact
    expect(markers(subsetRecords(body, one(two?.index ?? -1, 1, 1)))).toHaveLength(1);
  });

  it("returns the text unchanged when the index is out of range", () => {
    const pieces = subsetRecords(SCALARS, one(5, 1, 3));
    expect(joined(pieces)).toBe(SCALARS);
    expect(markers(pieces)).toHaveLength(0);
  });

  it("returns the text unchanged for no slices", () => {
    expect(joined(subsetRecords(SCALARS, []))).toBe(SCALARS);
  });

  it("keeps a whole array (no markers) when the range covers it all", () => {
    const pieces = subsetRecords(SCALARS, one(0, 0, 100)); // clamped to 1..5
    expect(joined(pieces)).toBe(SCALARS);
    expect(markers(pieces)).toHaveLength(0);
  });

  it("collapses a mid-array range into two markers with correct line counts", () => {
    const pieces = subsetRecords(SCALARS, one(0, 3, 3)); // keep only record 3
    const ms = markers(pieces);
    expect(ms.map((m) => m.text)).toEqual(["[+2 records]", "[+2 records]"]);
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
    expect(markers(subsetRecords(SCALARS, one(0, 1, 3))).map((m) => m.text)).toEqual(
      ["[+2 records]"],
    );
    expect(markers(subsetRecords(SCALARS, one(0, 3, 5))).map((m) => m.text)).toEqual(
      ["[+2 records]"],
    );
  });

  it("uses the singular for one hidden record", () => {
    expect(markers(subsetRecords(SCALARS, one(0, 2, 5))).map((m) => m.text)).toEqual(
      ["[+1 record]"],
    );
  });

  it("swaps a reversed range (from > to)", () => {
    const rev = subsetRecords(SCALARS, one(0, 4, 2));
    const fwd = subsetRecords(SCALARS, one(0, 2, 4));
    expect(joined(rev)).toBe(joined(fwd));
    expect(markers(rev).map((m) => m.text)).toEqual([
      "[+1 record]",
      "[+1 record]",
    ]);
  });

  it("keeps several windows of one array, with a marker in each gap", () => {
    const body = formatJson("[1,2,3,4,5,6,7,8,9,10]");
    // keep 1..2 and 5..6: drops 3..4 and 7..10.
    const pieces = subsetRecords(body, [
      { index: 0, ranges: [{ from: 1, to: 2 }, { from: 5, to: 6 }] },
    ]);
    const text = joined(pieces);
    expect(markers(pieces).map((m) => m.text)).toEqual([
      "[+2 records]",
      "[+4 records]",
    ]);
    for (const n of ["1", "2", "5", "6"]) expect(text).toContain(`${n},`);
    expect(text).not.toMatch(/\b3,/);
    expect(text).not.toContain("10");
    expect(accounted(pieces)).toBe(breaks(body));
  });

  it("merges overlapping windows of one array", () => {
    const pieces = subsetRecords(SCALARS, [
      { index: 0, ranges: [{ from: 1, to: 3 }, { from: 2, to: 4 }] },
    ]); // union is 1..4, so only record 5 drops
    expect(markers(pieces).map((m) => m.text)).toEqual(["[+1 record]"]);
  });

  it("slices two sibling arrays independently", () => {
    const body = formatJson('{"users":[1,2,3],"orders":[9,8,7,6]}');
    const arrays = detectArrays(body); // users (3) then orders (4), largest first
    const users = arrays.find((a) => a.path === "users")?.index ?? -1;
    const orders = arrays.find((a) => a.path === "orders")?.index ?? -1;
    const pieces = subsetRecords(body, [
      { index: users, ranges: [{ from: 1, to: 1 }] },
      { index: orders, ranges: [{ from: 1, to: 2 }] },
    ]);
    expect(markers(pieces).map((m) => m.text)).toEqual([
      "[+2 records]", // users 2,3 dropped (document order: users first)
      "[+2 records]", // orders 7,6 dropped
    ]);
    expect(accounted(pieces)).toBe(breaks(body));
  });

  it("swallows a sliced nested array inside a collapsed record of its parent", () => {
    const body = formatJson(
      '{"rows":[{"cells":[1,2,3]},{"cells":[4,5,6]}]}',
    );
    // rows index 0, rows[0].cells index 1, rows[1].cells index 2.
    // Keep only rows[1], and try to slice rows[0].cells (which is dropped).
    const pieces = subsetRecords(body, [
      { index: 0, ranges: [{ from: 2, to: 2 }] },
      { index: 1, ranges: [{ from: 1, to: 1 }] },
    ]);
    // The inner marker is swallowed by the outer one: exactly one marker.
    expect(markers(pieces).map((m) => m.text)).toEqual(["[+1 record]"]);
    expect(joined(pieces)).toContain("4"); // the kept row survives whole
    expect(accounted(pieces)).toBe(breaks(body));
  });

  it("preserves big integers and unicode escapes in the kept slice verbatim", () => {
    const body = formatJson(
      '[{"id":1},{"id":12345678901234567890,"name":"caf\\u00e9 \\"x\\""},{"id":3}]',
    );
    const pieces = subsetRecords(body, one(0, 2, 2)); // keep the middle record
    const text = joined(pieces);
    expect(text).toContain("12345678901234567890");
    expect(text).toContain('caf\\u00e9 \\"x\\"');
    expect(accounted(pieces)).toBe(breaks(body));
  });

  it("slices a nested array by its index, leaving the outer JSON intact", () => {
    const body = formatJson(
      '{"data":{"edges":[{"n":1},{"n":2},{"n":3},{"n":4}]}}',
    );
    const pieces = subsetRecords(body, one(0, 2, 3)); // the sole array is index 0
    const text = joined(pieces);
    expect(text).toContain('"data"');
    expect(text).toContain('"edges"');
    expect(markers(pieces).map((m) => m.text)).toEqual([
      "[+1 record]",
      "[+1 record]",
    ]);
    expect(accounted(pieces)).toBe(breaks(body));
  });
});

describe("rangesToKept / keptToRanges", () => {
  it("marks the kept positions of one window", () => {
    expect(rangesToKept([{ from: 2, to: 4 }], 5)).toEqual([
      false, true, true, true, false,
    ]);
  });
  it("clamps out-of-range and swaps a reversed window, like subsetRecords", () => {
    expect(rangesToKept([{ from: 0, to: 99 }], 3)).toEqual([true, true, true]);
    expect(rangesToKept([{ from: 4, to: 2 }], 5)).toEqual([
      false, true, true, true, false,
    ]);
  });
  it("unions several windows", () => {
    expect(rangesToKept([{ from: 1, to: 1 }, { from: 4, to: 5 }], 5)).toEqual([
      true, false, false, true, true,
    ]);
  });
  it("compresses a kept-set into minimal merged windows", () => {
    expect(keptToRanges([true, false, false, true, true])).toEqual([
      { from: 1, to: 1 },
      { from: 4, to: 5 },
    ]);
    expect(keptToRanges([false, false])).toEqual([]);
    expect(keptToRanges([true, true, true])).toEqual([{ from: 1, to: 3 }]);
  });
  it("round-trips: kept -> ranges -> kept is identity", () => {
    for (const kept of [
      [true, false, true, true, false, false, true],
      [false, false, false],
      [true, true, true, true],
    ])
      expect(rangesToKept(keptToRanges(kept), kept.length)).toEqual(kept);
  });
  it("agrees with subsetRecords: ranges from a kept-set drop exactly !kept", () => {
    const kept = [true, false, false, true, false]; // keep records 1 and 4 of 5
    const pieces = subsetRecords(SCALARS, [
      { index: 0, ranges: keptToRanges(kept) },
    ]);
    // Two dropped runs (2-3 and 5) -> two markers; kept scalars 1 and 4 remain.
    expect(markers(pieces).map((m) => m.text)).toEqual([
      "[+2 records]",
      "[+1 record]",
    ]);
    expect(joined(pieces)).toContain("1");
    expect(joined(pieces)).toContain("4");
    expect(accounted(pieces)).toBe(breaks(SCALARS));
  });
});

describe("recordSummaries", () => {
  it("gives a flat, truncated label per record of each array, in order", () => {
    const body =
      '{"data":{"edges":[{"node":{"id":"usr_1","role":"admin"}},{"node":{"id":"usr_2","role":"staff"}}]}}';
    expect(recordSummaries(body)).toEqual([
      {
        index: 0,
        summaries: [
          '{"node":{"id":"usr_1","role":"admin"}}',
          '{"node":{"id":"usr_2","role":"staff"}}',
        ],
      },
    ]);
  });
  it("collapses whitespace and truncates long records with an ellipsis", () => {
    const body = `[\n  "${"x".repeat(200)}"\n]`;
    const [arr] = recordSummaries(body);
    expect(arr?.summaries[0]?.length).toBe(80);
    expect(arr?.summaries[0]?.endsWith("\u2026")).toBe(true);
  });
  it("is empty on a body with no array", () => {
    expect(recordSummaries('{"a":1}')).toEqual([]);
  });
});
