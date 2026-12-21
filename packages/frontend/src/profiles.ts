/**
 * Profiles: named presets of the general screenshot settings, with a file format
 * for import/export. Pure and DOM-free (no sdk, window or Vue), so the model and
 * its validation are unit-tested. Per-request Parts and transient UI state are
 * deliberately not part of a profile.
 */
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
};

const SHOWS = ["both", "request", "response"] as const;
const LAYOUTS = ["stacked", "side"] as const;

const asRecord = (v: unknown): Record<string, unknown> =>
  typeof v === "object" && v !== null ? (v as Record<string, unknown>) : {};

const oneOf = <T extends string>(
  v: unknown,
  allowed: readonly T[],
  fallback: T,
): T =>
  typeof v === "string" && (allowed as readonly string[]).includes(v)
    ? (v as T)
    : fallback;

const bool = (v: unknown, fallback: boolean): boolean =>
  typeof v === "boolean" ? v : fallback;

/** A whole number in [0, max], or the default for anything else. */
const count = (v: unknown, fallback: number, max: number): number =>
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
  };
}

export function newId(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

export function uniqueName(name: string, existing: Profile[]): string {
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

export function coerceProfile(v: unknown): Profile | undefined {
  const o = asRecord(v);
  const name = typeof o.name === "string" ? o.name.trim().slice(0, 100) : "";
  if (name === "") return undefined;
  const id = typeof o.id === "string" && o.id !== "" ? o.id : newId();
  return { id, name, settings: coerceSettings(o.settings) };
}

export function coerceProfiles(v: unknown): Profile[] {
  if (!Array.isArray(v)) return [];
  return v.flatMap((item) => {
    const p = coerceProfile(item);
    return p ? [p] : [];
  });
}

export function serializeProfiles(profiles: Profile[]): string {
  return JSON.stringify(
    { format: PROFILE_FORMAT, version: PROFILE_VERSION, profiles },
    null,
    2,
  );
}

export function parseProfileFile(text: string): Profile[] {
  const data: unknown = JSON.parse(text);
  if (asRecord(data).format !== PROFILE_FORMAT)
    throw new Error("Not a BetterScreenshot profiles file");
  return coerceProfiles(asRecord(data).profiles);
}
