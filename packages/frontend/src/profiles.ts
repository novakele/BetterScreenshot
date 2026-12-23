/**
 * Profiles: named presets of the general screenshot settings, with a file format
 * for import/export. Pure and DOM-free (no sdk, window or Vue), so the model and
 * its validation are unit-tested. Per-request Parts and transient UI state are
 * deliberately not part of a profile.
 */
import type { Scheme } from "./screenshot";

export const PROFILE_FORMAT = "betterscreenshot-profiles";
export const PROFILE_VERSION = 1;

export type ProfileSettings = {
  show: "both" | "request" | "response";
  layout: "stacked" | "side";
  match: boolean;
  focus: boolean;
  /** 0 means no wrapping. */
  columns: number;
  trim: boolean;
  lines: number;
  numbers: boolean;
  colours: boolean;
  prettyRequest: boolean;
  prettyResponse: boolean;
  /** Show the stored response size in bytes under the response pane title. */
  showSize: boolean;
  /** Show the response round-trip time under the response pane title. */
  showTime: boolean;
  frame: boolean;
  scheme: Scheme;
};
export type Profile = { id: string; name: string; settings: ProfileSettings };

export const DEFAULT_SETTINGS: ProfileSettings = {
  show: "both",
  layout: "stacked",
  match: true,
  focus: true,
  columns: 120,
  trim: true,
  lines: 30,
  numbers: true,
  colours: true,
  prettyRequest: true,
  prettyResponse: true,
  showSize: false,
  showTime: false,
  frame: true,
  scheme: "dark",
};

const SHOWS = ["both", "request", "response"] as const;
const LAYOUTS = ["stacked", "side"] as const;
const SCHEMES = ["dark", "light"] as const;

export const asRecord = (v: unknown): Record<string, unknown> =>
  typeof v === "object" && v !== null ? (v as Record<string, unknown>) : {};

export const oneOf = <T extends string>(
  v: unknown,
  allowed: readonly T[],
  fallback: T,
): T =>
  typeof v === "string" && (allowed as readonly string[]).includes(v)
    ? (v as T)
    : fallback;

export const bool = (v: unknown, fallback: boolean): boolean =>
  typeof v === "boolean" ? v : fallback;

/** A whole number in [0, max], or the default for anything else. */
export const count = (v: unknown, fallback: number, max: number): number =>
  typeof v === "number" && Number.isFinite(v)
    ? Math.min(max, Math.max(0, Math.floor(v)))
    : fallback;

export function coerceSettings(v: unknown): ProfileSettings {
  const o = asRecord(v);
  const d = DEFAULT_SETTINGS;
  return {
    show: oneOf(o.show, SHOWS, d.show),
    layout: oneOf(o.layout, LAYOUTS, d.layout),
    match: bool(o.match, d.match),
    focus: bool(o.focus, d.focus),
    columns: count(o.columns, d.columns, 1000),
    trim: bool(o.trim, d.trim),
    lines: count(o.lines, d.lines, 10000),
    numbers: bool(o.numbers, d.numbers),
    colours: bool(o.colours, d.colours),
    prettyRequest: bool(o.prettyRequest, d.prettyRequest),
    prettyResponse: bool(o.prettyResponse, d.prettyResponse),
    showSize: bool(o.showSize, d.showSize),
    showTime: bool(o.showTime, d.showTime),
    frame: bool(o.frame, d.frame),
    scheme: oneOf(o.scheme, SCHEMES, d.scheme),
  };
}

export function newId(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

export function uniqueName(name: string, existing: { name: string }[]): string {
  const base = (name.trim() || "Profile").slice(0, 100);
  const taken = new Set(existing.map((p) => p.name.toLowerCase()));
  let candidate = base;
  let n = 2;
  while (taken.has(candidate.toLowerCase())) {
    candidate = `${base} (${n})`;
    n += 1;
  }
  return candidate;
}

/** A named preset over any settings shape. */
export type NamedProfile<S> = { id: string; name: string; settings: S };

/**
 * Generic profile reading/writing, reused for each kind of profile (the
 * request/response display below and the Automate table in `automateProfiles`).
 * A kind supplies its own settings coercer and its own format tag, so the two
 * cannot cross-import.
 */
export function coerceNamedProfile<S>(
  v: unknown,
  coerce: (s: unknown) => S,
): NamedProfile<S> | undefined {
  const o = asRecord(v);
  const name = typeof o.name === "string" ? o.name.trim().slice(0, 100) : "";
  if (name === "") return undefined;
  const id = typeof o.id === "string" && o.id !== "" ? o.id : newId();
  return { id, name, settings: coerce(o.settings) };
}

export function coerceNamedProfiles<S>(
  v: unknown,
  coerce: (s: unknown) => S,
): NamedProfile<S>[] {
  if (!Array.isArray(v)) return [];
  return v.flatMap((item) => {
    const p = coerceNamedProfile(item, coerce);
    return p ? [p] : [];
  });
}

export function serializeNamedProfiles<S>(
  profiles: NamedProfile<S>[],
  format: string,
  version: number,
): string {
  return JSON.stringify({ format, version, profiles }, null, 2);
}

export function parseNamedProfileFile<S>(
  text: string,
  format: string,
  coerce: (s: unknown) => S,
): NamedProfile<S>[] {
  const data: unknown = JSON.parse(text);
  if (asRecord(data).format !== format)
    throw new Error("Not an Exhibit profiles file");
  return coerceNamedProfiles(asRecord(data).profiles, coerce);
}

export function coerceProfile(v: unknown): Profile | undefined {
  return coerceNamedProfile(v, coerceSettings);
}

export function coerceProfiles(v: unknown): Profile[] {
  return coerceNamedProfiles(v, coerceSettings);
}

export function serializeProfiles(profiles: Profile[]): string {
  return serializeNamedProfiles(profiles, PROFILE_FORMAT, PROFILE_VERSION);
}

export function parseProfileFile(text: string): Profile[] {
  return parseNamedProfileFile(text, PROFILE_FORMAT, coerceSettings);
}
