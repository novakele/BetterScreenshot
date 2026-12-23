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

describe("coerceSettings", () => {
  it("DEFAULT_SETTINGS has every field", () => {
    expect(Object.keys(DEFAULT_SETTINGS).sort()).toEqual(
      [
        "colours",
        "columns",
        "focus",
        "frame",
        "layout",
        "lines",
        "match",
        "numbers",
        "prettyRequest",
        "prettyResponse",
        "scheme",
        "showSize",
        "showTime",
        "show",
        "trim",
      ].sort(),
    );
  });

  it("fills missing fields from the defaults", () => {
    expect(coerceSettings({})).toEqual(DEFAULT_SETTINGS);
    expect(coerceSettings(undefined)).toEqual(DEFAULT_SETTINGS);
    expect(coerceSettings("nonsense")).toEqual(DEFAULT_SETTINGS);
    expect(coerceSettings({ match: false }).match).toBe(false);
  });

  it("rejects bad enums and non-booleans", () => {
    expect(coerceSettings({ show: "nope" }).show).toBe("both");
    expect(coerceSettings({ layout: 5 }).layout).toBe("stacked");
    expect(coerceSettings({ match: "yes" }).match).toBe(true);
    expect(coerceSettings({ scheme: "light" }).scheme).toBe("light");
    expect(coerceSettings({ scheme: "nope" }).scheme).toBe("dark");
  });

  it("floors and clamps columns and lines", () => {
    expect(coerceSettings({ columns: 80.7 }).columns).toBe(80);
    expect(coerceSettings({ columns: -5 }).columns).toBe(0);
    expect(coerceSettings({ lines: "x" }).lines).toBe(DEFAULT_SETTINGS.lines);
    expect(coerceSettings({ columns: Infinity }).columns).toBe(
      DEFAULT_SETTINGS.columns,
    );
  });

  it("ignores unknown keys", () => {
    const s = coerceSettings({ junk: 1, show: "request" });
    expect(s.show).toBe("request");
    expect(s).not.toHaveProperty("junk");
  });
});

describe("newId and uniqueName", () => {
  it("newId yields a fresh value each call", () => {
    expect(newId()).not.toBe(newId());
  });

  it("uniqueName de-dupes case-insensitively and names the empty", () => {
    const existing: Profile[] = [
      { id: "a", name: "Report", settings: DEFAULT_SETTINGS },
      { id: "b", name: "Report (2)", settings: DEFAULT_SETTINGS },
    ];
    expect(uniqueName("New", existing)).toBe("New");
    expect(uniqueName("report", existing)).toBe("report (3)");
    expect(uniqueName("  ", existing)).toBe("Profile");
  });
});

describe("coerceProfile and coerceProfiles", () => {
  it("returns undefined on an empty or missing name", () => {
    expect(coerceProfile({ settings: {} })).toBeUndefined();
    expect(coerceProfile({ name: "  ", settings: {} })).toBeUndefined();
    expect(coerceProfile(42)).toBeUndefined();
  });

  it("generates an id when missing and coerces the settings", () => {
    const p = coerceProfile({ name: " Light ", settings: { frame: false } });
    expect(p?.id).toBeTruthy();
    expect(p?.name).toBe("Light");
    expect(p?.settings.frame).toBe(false);
    expect(p?.settings.columns).toBe(DEFAULT_SETTINGS.columns);
  });

  it("keeps a given id", () => {
    expect(coerceProfile({ id: "keep", name: "x", settings: {} })?.id).toBe(
      "keep",
    );
  });

  it("drops junk in coerceProfiles", () => {
    expect(coerceProfiles(undefined)).toEqual([]);
    expect(coerceProfiles("nope")).toEqual([]);
    const out = coerceProfiles([{ name: "Keep", settings: {} }, { name: "" }, 42]);
    expect(out.map((p) => p.name)).toEqual(["Keep"]);
  });
});

describe("serialize and parse", () => {
  const profiles: Profile[] = [
    {
      id: "x1",
      name: "Report",
      settings: { ...DEFAULT_SETTINGS, frame: false, columns: 100 },
    },
    { id: "x2", name: "Full", settings: { ...DEFAULT_SETTINGS, focus: false } },
  ];

  it("round-trips faithfully", () => {
    expect(parseProfileFile(serializeProfiles(profiles))).toEqual(profiles);
  });

  it("writes the format marker", () => {
    expect(JSON.parse(serializeProfiles(profiles)).format).toBe(PROFILE_FORMAT);
  });

  it("throws on a wrong or absent format, or a non-object", () => {
    expect(() => parseProfileFile('{"profiles":[]}')).toThrow();
    expect(() => parseProfileFile('{"format":"other","profiles":[]}')).toThrow();
    expect(() => parseProfileFile("123")).toThrow();
  });

  it("throws on invalid JSON", () => {
    expect(() => parseProfileFile("{not json")).toThrow();
  });

  it("drops invalid profiles but keeps the valid ones", () => {
    const text = JSON.stringify({
      format: PROFILE_FORMAT,
      version: 1,
      profiles: [{ name: "Good", settings: {} }, { name: "" }, "junk"],
    });
    expect(parseProfileFile(text).map((p) => p.name)).toEqual(["Good"]);
  });
});
