import { describe, expect, it } from "vitest";

import {
  type AutomateProfile,
  type AutomateSettings,
  coerceAutomateProfiles,
  coerceAutomateSettings,
  DEFAULT_AUTOMATE_SETTINGS,
  parseAutomateProfileFile,
  serializeAutomateProfiles,
} from "../src/automateProfiles";

const settings: AutomateSettings = {
  truncateAt: 25,
  showSummary: false,
  decode: false,
  colVisible: {
    id: false,
    status: true,
    length: false,
    roundtrip: true,
    payloadsOff: [0, 2],
  },
  colours: false,
  scheme: "light",
  frame: false,
};

describe("coerceAutomateSettings", () => {
  it("keeps valid settings and fills the rest with defaults", () => {
    expect(coerceAutomateSettings(settings)).toEqual(settings);
    expect(coerceAutomateSettings({})).toEqual(DEFAULT_AUTOMATE_SETTINGS);
  });

  it("coerces junk defensively", () => {
    const s = coerceAutomateSettings({
      truncateAt: "lots",
      showSummary: 1,
      decode: null,
      colVisible: "nope",
      colours: "yes",
      scheme: "neon",
      frame: undefined,
    });
    expect(s).toEqual(DEFAULT_AUTOMATE_SETTINGS);
  });

  it("clamps truncateAt and cleans payloadsOff", () => {
    const s = coerceAutomateSettings({
      truncateAt: 9999,
      colVisible: { payloadsOff: [3, -1, 1, 3, 2.7, "x", NaN] },
    });
    expect(s.truncateAt).toBe(1000);
    // negatives/non-numbers dropped, floored, deduped, sorted
    expect(s.colVisible.payloadsOff).toEqual([1, 2, 3]);
  });
});

describe("automate profile files", () => {
  it("round-trips through serialize/parse", () => {
    const profiles: AutomateProfile[] = [
      { id: "a", name: "Dirbust", settings },
    ];
    const parsed = parseAutomateProfileFile(serializeAutomateProfiles(profiles));
    expect(parsed).toEqual(profiles);
  });

  it("rejects a request/response profiles file (wrong tag)", () => {
    const wrong = JSON.stringify({
      format: "betterscreenshot-profiles",
      version: 1,
      profiles: [{ id: "a", name: "x", settings: {} }],
    });
    expect(() => parseAutomateProfileFile(wrong)).toThrow();
  });

  it("drops nameless entries when coercing a list", () => {
    expect(
      coerceAutomateProfiles([
        { name: "Keep", settings: {} },
        { settings: {} },
        "junk",
      ]),
    ).toHaveLength(1);
  });
});
