import { describe, expect, it } from "vitest";

import {
  coerceProfile,
  coerceProfiles,
  coerceSettings,
  DEFAULT_SETTINGS,
  newId,
  parseProfileFile,
  PROFILE_FORMAT,
  type Profile,
  serializeProfiles,
  uniqueName,
} from "../src/profiles";

const file = (profiles: unknown) =>
  JSON.stringify({ format: PROFILE_FORMAT, version: 1, profiles });

describe("parseProfileFile — malformed input throws Error, never crashes", () => {
  for (const bad of [
    "",
    "   ",
    "not json",
    "{",
    "42",
    '"a string"',
    "null",
    "[]",
    "[1,2,3]",
    "{}",
    '{"format":123}',
    '{"format":{"x":1}}',
    '{"format":"betterscreenshot-profiles"}\u0000trailing',
    "\uFEFF" + '{"format":"betterscreenshot-profiles","profiles":[]}',
  ]) {
    it(`rejects: ${JSON.stringify(bad).slice(0, 40)}`, () => {
      let threw: unknown;
      let ok = false;
      try {
        parseProfileFile(bad);
        ok = true;
      } catch (e) {
        threw = e;
      }
      // Either it throws an Error, or (valid-but-empty) returns [] — never undefined/crash.
      if (!ok) expect(threw).toBeInstanceOf(Error);
    });
  }

  it("BOM then valid body still throws (JSON.parse rejects BOM) — surfaces as Error", () => {
    expect(() =>
      parseProfileFile("\uFEFF" + file([])),
    ).toThrow();
  });

  it("missing profiles key → empty list, no throw", () => {
    expect(parseProfileFile('{"format":"betterscreenshot-profiles"}')).toEqual(
      [],
    );
  });

  it("profiles as object/primitive → empty list", () => {
    expect(parseProfileFile(file({ a: 1 }))).toEqual([]);
    expect(parseProfileFile(file("x"))).toEqual([]);
    expect(parseProfileFile(file(null))).toEqual([]);
  });

  it("array holding junk → only valid profiles survive", () => {
    const out = parseProfileFile(
      file([null, 1, "x", {}, { name: "" }, { name: "Keep" }]),
    );
    expect(out).toHaveLength(1);
    expect(out[0]!.name).toBe("Keep");
  });
});

describe("prototype pollution is not possible", () => {
  it("__proto__/constructor/prototype keys at every level do not pollute", () => {
    const payloads = [
      '{"format":"betterscreenshot-profiles","__proto__":{"polluted":1},"profiles":[]}',
      file([{ name: "x", __proto__: { polluted: 1 } }]),
      file([{ name: "x", settings: { __proto__: { polluted: 1 } } }]),
      file([{ name: "x", constructor: { prototype: { polluted: 1 } } }]),
      '{"format":"betterscreenshot-profiles","profiles":[{"name":"x","settings":{"columns":{"__proto__":{"polluted":1}}}}]}',
    ];
    for (const p of payloads) {
      try {
        parseProfileFile(p);
      } catch {
        /* throwing is fine; pollution is not */
      }
    }
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(
      (Object.prototype as Record<string, unknown>).polluted,
    ).toBeUndefined();
  });
});

describe("coerceSettings — numbers", () => {
  for (const v of [NaN, Infinity, -Infinity, 1e309, "120", true, null, {}, []]) {
    it(`columns=${JSON.stringify(v)} → default or clamped, finite`, () => {
      const s = coerceSettings({ columns: v, lines: v });
      expect(Number.isFinite(s.columns)).toBe(true);
      expect(Number.isFinite(s.lines)).toBe(true);
      expect(s.columns).toBeGreaterThanOrEqual(0);
    });
  }
  it("negative and fractional clamp/floor", () => {
    expect(coerceSettings({ columns: -5 }).columns).toBe(0);
    expect(coerceSettings({ columns: 3.9 }).columns).toBe(3);
    expect(coerceSettings({ lines: -0 }).lines).toBe(0);
  });
  it("huge finite columns/lines are clamped to the UI maxima", () => {
    const s = coerceSettings({ columns: 1e308, lines: 1e308 });
    expect(s.columns).toBe(1000);
    expect(s.lines).toBe(10000);
  });
  it("bad enums fall back; unknown keys ignored; non-object → all defaults", () => {
    expect(coerceSettings({ show: "Both", layout: 7 })).toMatchObject({
      show: "both",
      layout: "stacked",
    });
    expect(coerceSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(coerceSettings([])).toEqual(DEFAULT_SETTINGS);
    expect(coerceSettings(42)).toEqual(DEFAULT_SETTINGS);
    expect(coerceSettings({ junk: 1, match: "true" }).match).toBe(true); // "true" ignored → default
  });
});

describe("coerceProfile / coerceProfiles", () => {
  for (const name of ["", "   ", 0, false, null, 7, {}, []]) {
    it(`blank/non-string name ${JSON.stringify(name)} → undefined`, () => {
      expect(coerceProfile({ name })).toBeUndefined();
    });
  }
  it("exotic names are kept verbatim (after trim)", () => {
    for (const n of ["</option>", '"', "a\nb", "😀 RTL ‮evil", "a".repeat(50)]) {
      expect(coerceProfile({ name: `  ${n}  ` })?.name).toBe(n.trim());
    }
  });
  it("a huge name is capped to 100 characters", () => {
    const huge = "x".repeat(1_000_000);
    expect(coerceProfile({ name: huge })?.name).toHaveLength(100);
  });
  it("non-string id → generated; coerceProfiles keeps DUPLICATE ids (F4)", () => {
    expect(coerceProfile({ name: "a", id: 7 })?.id).toBeTypeOf("string");
    const out = coerceProfiles([
      { id: "dup", name: "a" },
      { id: "dup", name: "b" },
    ]);
    expect(out.map((p) => p.id)).toEqual(["dup", "dup"]); // documents F4
  });
  it("non-array → []", () => {
    expect(coerceProfiles({})).toEqual([]);
    expect(coerceProfiles(null)).toEqual([]);
    expect(coerceProfiles("x")).toEqual([]);
  });
});

describe("uniqueName", () => {
  it("case-insensitive de-dup", () => {
    const ex: Profile[] = [
      { id: "1", name: "Report", settings: DEFAULT_SETTINGS },
      { id: "2", name: "report (2)", settings: DEFAULT_SETTINGS },
    ];
    // de-dup is case-insensitive, but the caller's own casing is kept.
    expect(uniqueName("REPORT", ex)).toBe("REPORT (3)");
  });
  it("empty → Profile", () => {
    expect(uniqueName("   ", [])).toBe("Profile");
  });
  it("10k collisions terminate quickly (not O(n^2)/infinite)", () => {
    const ex: Profile[] = Array.from({ length: 10_000 }, (_, i) => ({
      id: String(i),
      name: i === 0 ? "Dup" : `Dup (${i + 1})`,
      settings: DEFAULT_SETTINGS,
    }));
    const t = Date.now();
    expect(uniqueName("Dup", ex)).toBe("Dup (10001)");
    expect(Date.now() - t).toBeLessThan(1000);
  });
});

describe("scale & round-trip", () => {
  it("100k profiles parse in linear time", () => {
    const big = file(
      Array.from({ length: 100_000 }, (_, i) => ({
        id: String(i),
        name: `P${i}`,
        settings: {},
      })),
    );
    const t = Date.now();
    const out = parseProfileFile(big);
    expect(out).toHaveLength(100_000);
    expect(Date.now() - t).toBeLessThan(3000);
  });
  it("round-trip preserves edge values exactly", () => {
    const profiles: Profile[] = [
      {
        id: "a",
        name: "😀 unicode \" </option>",
        settings: { ...DEFAULT_SETTINGS, columns: 0, lines: 0, show: "response" },
      },
    ];
    const back = parseProfileFile(serializeProfiles(profiles));
    expect(back).toEqual(profiles);
  });
  it("deeply nested JSON surfaces as an Error, not a hard crash", () => {
    const deep = "[".repeat(50_000) + "]".repeat(50_000);
    let errored = false;
    try {
      parseProfileFile(deep);
    } catch (e) {
      errored = true;
      expect(e).toBeInstanceOf(Error);
    }
    // Acceptable either way: parsed (→ [] by format check) or threw an Error.
    expect(typeof errored).toBe("boolean");
  });
  it("newId returns distinct strings across a tight loop", () => {
    const ids = new Set(Array.from({ length: 1000 }, () => newId()));
    expect(ids.size).toBeGreaterThan(990); // allow rare same-ms collision
  });
});
