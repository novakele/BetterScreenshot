/**
 * Profiles for Automate mode: named presets of the *display* settings only
 * (truncation, summary, decode, which columns, colours, scheme, frame) — never
 * the per-run selections (session, attack, row range). A separate store and a
 * distinct file-format tag from the request/response profiles in `profiles.ts`,
 * so the two kinds can never cross-import. Pure and DOM-free, so it is tested.
 */
import type { Visible } from "./automateTable";
import {
  asRecord,
  bool,
  coerceNamedProfiles,
  count,
  type NamedProfile,
  oneOf,
  parseNamedProfileFile,
  serializeNamedProfiles,
} from "./profiles";
import type { Scheme } from "./screenshot";

export const AUTOMATE_PROFILE_FORMAT = "betterscreenshot-automate-profiles";
export const AUTOMATE_PROFILE_VERSION = 1;

export type AutomateSettings = {
  /** 0 means no truncation. */
  truncateAt: number;
  showSummary: boolean;
  decode: boolean;
  colVisible: Visible;
  colours: boolean;
  scheme: Scheme;
  frame: boolean;
};
export type AutomateProfile = NamedProfile<AutomateSettings>;

export const DEFAULT_AUTOMATE_SETTINGS: AutomateSettings = {
  truncateAt: 40,
  showSummary: true,
  decode: true,
  colVisible: {
    id: true,
    status: true,
    length: true,
    roundtrip: true,
    payloadsOff: [],
  },
  colours: true,
  scheme: "dark",
  frame: true,
};

const SCHEMES = ["dark", "light"] as const;

/** Keep only finite, non-negative, whole payload positions, deduped and sorted. */
function coerceVisible(v: unknown): Visible {
  const o = asRecord(v);
  const off = Array.isArray(o.payloadsOff)
    ? o.payloadsOff.filter(
        (n): n is number =>
          typeof n === "number" && Number.isFinite(n) && n >= 0,
      )
    : [];
  return {
    id: bool(o.id, true),
    status: bool(o.status, true),
    length: bool(o.length, true),
    roundtrip: bool(o.roundtrip, true),
    payloadsOff: [...new Set(off.map((n) => Math.floor(n)))]
      .sort((a, b) => a - b)
      .slice(0, 1000),
  };
}

export function coerceAutomateSettings(v: unknown): AutomateSettings {
  const o = asRecord(v);
  const d = DEFAULT_AUTOMATE_SETTINGS;
  return {
    truncateAt: count(o.truncateAt, d.truncateAt, 1000),
    showSummary: bool(o.showSummary, d.showSummary),
    decode: bool(o.decode, d.decode),
    colVisible: coerceVisible(o.colVisible),
    colours: bool(o.colours, d.colours),
    scheme: oneOf(o.scheme, SCHEMES, d.scheme),
    frame: bool(o.frame, d.frame),
  };
}

export const coerceAutomateProfiles = (v: unknown): AutomateProfile[] =>
  coerceNamedProfiles(v, coerceAutomateSettings);

export const serializeAutomateProfiles = (
  profiles: AutomateProfile[],
): string =>
  serializeNamedProfiles(
    profiles,
    AUTOMATE_PROFILE_FORMAT,
    AUTOMATE_PROFILE_VERSION,
  );

export const parseAutomateProfileFile = (text: string): AutomateProfile[] =>
  parseNamedProfileFile(text, AUTOMATE_PROFILE_FORMAT, coerceAutomateSettings);
