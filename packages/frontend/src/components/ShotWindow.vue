<script setup lang="ts">
import Button from "primevue/button";
import { type Exchange, messageFromText } from "shared";
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  useTemplateRef,
  watch,
} from "vue";

import Switch from "./Switch.vue";

import {
  countRows,
  fetchRows,
  listSessions,
  payloadCount,
  type SessionRef,
} from "@/automate";
import {
  type AutomateSettings,
  coerceAutomateProfiles,
  parseAutomateProfileFile,
  serializeAutomateProfiles,
} from "@/automateProfiles";
import {
  type AutomateRow,
  buildTable,
  columnsFor,
  decodePayload,
  summaryLine,
  tallyStatuses,
  type Visible,
} from "@/automateTable";
import {
  type Choice,
  type Choices,
  type Mode,
  type Part,
  render,
  type Rendered,
  toRows,
} from "@/focus";
import { highlight } from "@/highlight";
import {
  coerceProfiles,
  parseProfileFile,
  type ProfileSettings,
  serializeProfiles,
} from "@/profiles";
import {
  detectArrays,
  type DetectedArray,
  keptToRanges,
  rangesToKept,
  type RecordSlice,
  recordSummaries,
} from "@/records";
import {
  type Annotation,
  boxAt,
  caidoScheme,
  canCopyImages,
  capture,
  colourToken,
  draw,
  type Handle,
  handleAt,
  handleCursor,
  handlePoint,
  HANDLES,
  hitBox,
  moveBox,
  pngBlob,
  resizeBox,
  SCALE,
  type Scheme,
  tableSnapshot,
} from "@/screenshot";
import type { FrontendSDK } from "@/types";
import { useProfiles } from "@/useProfiles";

const {
  sdk,
  exchange,
  notes,
  typedRequest = undefined,
  automate = false,
} = defineProps<{
  sdk: FrontendSDK;
  exchange: Exchange;
  notes: string[];
  /** The request as typed on screen (Replay), when it differs from the one
   * sent; enables the Sent / As typed switch. Undefined hides it. */
  typedRequest?: string;
  /** Automate mode: draw a results table instead of the request/response. */
  automate?: boolean;
}>();

type Show = "both" | Part;
type Layout = "stacked" | "side";
/** Caido keeps these between uses and restarts. */
type Stored = {
  show?: Show;
  layout?: Layout;
  /** Panes of one size: same height side by side, same width stacked. */
  match?: boolean;
  focus?: boolean;
  choices?: Record<string, unknown>;
  /** 0 means no wrapping. */
  columns?: number;
  trim?: boolean;
  lines?: number;
  numbers?: boolean;
  colours?: boolean;
  prettyRequest?: boolean;
  prettyResponse?: boolean;
  /** Records subset: chosen arrays in the response and the windows to keep. */
  records?: RecordSlice[];
  /** Pre-0.7.0 single-array selection, migrated on open. */
  recordsIndex?: number;
  recordsFrom?: number;
  recordsTo?: number;
  /** Show the stored response size in bytes under the response pane title. */
  showSize?: boolean;
  /** Show the response round-trip time under the response pane title. */
  showTime?: boolean;
  frame?: boolean;
  /** Dark or light theme for the image; defaults to Caido's current theme. */
  scheme?: Scheme;
  /** Show the request as typed on screen, not as sent (Replay only). */
  asTyped?: boolean;
  /** The Image section of the settings is open. */
  imageOpen?: boolean;
  /** Saved presets of the settings above; read defensively. */
  profiles?: unknown;
  activeProfileId?: string;
  /** Saved presets of the Automate display style; read defensively. */
  automateProfiles?: unknown;
};
const stored = (sdk.storage.get() ?? {}) as Stored;

const show = ref<Show>(stored.show ?? "both");
const layout = ref<Layout>(stored.layout ?? "stacked");
const match = ref(stored.match ?? true);
const focused = ref(stored.focus ?? true);
/** Version 0.1.0 saved true or false: keep those choices. */
const upgrade = (saved: Record<string, unknown> | undefined): Choices =>
  Object.fromEntries(
    Object.entries(saved ?? {}).flatMap(([key, value]): [string, Mode][] => {
      if (value === true) return [[key, "show"]];
      if (value === false) return [[key, "hide"]];
      return value === "show" ||
        value === "shorten" ||
        value === "redact" ||
        value === "hide"
        ? [[key, value]]
        : [];
    }),
  );
const choices = ref<Choices>(upgrade(stored.choices));
const columns = ref(stored.columns ?? 120);
const trim = ref(stored.trim ?? true);
const lines = ref(stored.lines ?? 30);
const frame = ref(stored.frame ?? true);
const numbers = ref(stored.numbers ?? true);
const colours = ref(stored.colours ?? true);
const prettyRequest = ref(stored.prettyRequest ?? true);
const prettyResponse = ref(stored.prettyResponse ?? true);
/** Arrays in the response body, largest first; empty hides the section. */
const detectedArrays = computed<DetectedArray[]>(() =>
  automate || !exchange.response ? [] : detectArrays(exchange.response.body),
);
// Records subset (response body only). Each detected array is sliced to a
// kept-set the user edits two ways — Preview (drop records in place) or List
// (tick records by content) — stored as the union of 1-based windows the
// render pipeline already understands. Persisted like the display settings
// above, but never in a profile.
const newRange = () => ({ from: 1, to: 20 });
const initSlices = (): RecordSlice[] => {
  if (Array.isArray(stored.records))
    return stored.records
      .filter(
        (s): s is RecordSlice =>
          typeof s?.index === "number" && Array.isArray(s.ranges),
      )
      .map((s) => ({
        index: s.index,
        ranges: s.ranges
          .filter(
            (r) => typeof r?.from === "number" && typeof r.to === "number",
          )
          .map((r) => ({ from: r.from, to: r.to })),
      }))
      .filter((s) => s.ranges.length > 0);
  // Migrate the pre-0.7.0 single selection.
  if (
    stored.recordsIndex !== undefined ||
    stored.recordsFrom !== undefined ||
    stored.recordsTo !== undefined
  ) {
    const index = stored.recordsIndex ?? detectedArrays.value[0]?.index;
    return index === undefined
      ? []
      : [
          {
            index,
            ranges: [
              { from: stored.recordsFrom ?? 1, to: stored.recordsTo ?? 20 },
            ],
          },
        ];
  }
  // Fresh: slice the largest array by default, as earlier versions did.
  const largest = detectedArrays.value[0];
  return largest ? [{ index: largest.index, ranges: [newRange()] }] : [];
};
const slices = ref<RecordSlice[]>(initSlices());
const sliceOf = (index: number) => slices.value.find((s) => s.index === index);
const arrayLength = (index: number) =>
  detectedArrays.value.find((a) => a.index === index)?.length ?? 1;
const toggleSlice = (index: number, on: boolean) => {
  if (!on) slices.value = slices.value.filter((s) => s.index !== index);
  else if (!sliceOf(index))
    slices.value = [...slices.value, { index, ranges: [newRange()] }];
};
// A kept[] per array, derived from its windows; edits compress back to windows.
// The persistence watch tracks `slices` by reference, so we always replace it.
const keptOf = (index: number): boolean[] =>
  rangesToKept(sliceOf(index)?.ranges ?? [], arrayLength(index));
const setKept = (index: number, kept: boolean[]) => {
  const ranges = keptToRanges(kept);
  slices.value = slices.value.flatMap((s) =>
    s.index !== index ? [s] : ranges.length > 0 ? [{ index, ranges }] : [],
  );
};
// Keep at least one record: a report always shows a row, and the window model
// cannot express "keep none" (an empty slice reads as "keep all").
const toggleRecord = (index: number, i: number, shift: boolean) => {
  const kept = keptOf(index);
  if (shift && recAnchor?.index === index && recAnchor.pos < kept.length) {
    const lo = Math.min(recAnchor.pos, i);
    const hi = Math.max(recAnchor.pos, i);
    const to = kept[i] !== true;
    for (let k = lo; k <= hi; k++) kept[k] = to;
  } else kept[i] = kept[i] !== true;
  recAnchor = { index, pos: i };
  if (kept.some((k) => k)) setKept(index, kept);
};
let recAnchor: { index: number; pos: number } | undefined;
const restoreRun = (index: number, from: number, to: number) => {
  const kept = keptOf(index);
  for (let k = from; k <= to; k++) kept[k] = true;
  setKept(index, kept);
};
const keepAll = (index: number) =>
  setKept(index, new Array<boolean>(arrayLength(index)).fill(true));
const keepEnd = (index: number, n: number, last: boolean) => {
  const len = arrayLength(index);
  const kept = new Array<boolean>(len).fill(false);
  for (let c = 0; c < n && c < len; c++) kept[last ? len - 1 - c : c] = true;
  setKept(index, kept);
};
const keptCountOf = (index: number) => keptOf(index).filter((k) => k).length;
// Each array's records as one-line labels, for the List and Preview views.
const recordRows = computed<Record<number, string[]>>(() => {
  if (automate || !exchange.response) return {};
  const out: Record<number, string[]> = {};
  for (const { index, summaries } of recordSummaries(exchange.response.body))
    out[index] = summaries;
  return out;
});
const summariesOf = (index: number): string[] => recordRows.value[index] ?? [];
const labelOf = (index: number, i: number): string =>
  summariesOf(index)[i] ?? `record ${i + 1}`;
// List rows: label + kept state per record, with `kept` read once per array
// (not once per cell), so a large array stays O(n) to render.
const listRows = (
  index: number,
): { i: number; label: string; kept: boolean }[] => {
  const kept = keptOf(index);
  return summariesOf(index).map((label, i) => ({
    i,
    label,
    kept: kept[i] === true,
  }));
};
// Preview rows: each kept record is a row; each maximal dropped run is one
// marker (click to restore it), mirroring the image's [+N records] note.
type PreviewRow =
  | { marker: false; pos: number }
  | { marker: true; from: number; to: number; count: number };
const previewRows = (index: number): PreviewRow[] => {
  const kept = keptOf(index);
  const rows: PreviewRow[] = [];
  for (let i = 0; i < kept.length;) {
    if (kept[i] === true) {
      rows.push({ marker: false, pos: i });
      i++;
    } else {
      let j = i;
      while (j + 1 < kept.length && kept[j + 1] !== true) j++;
      rows.push({ marker: true, from: i, to: j, count: j - i + 1 });
      i = j + 1;
    }
  }
  return rows;
};
// Preview | List, per array (ephemeral UI, not stored).
const recordView = ref<Record<number, "preview" | "list">>({});
const viewOf = (index: number): "preview" | "list" =>
  recordView.value[index] ?? "list";
const setView = (index: number, v: "preview" | "list") =>
  (recordView.value = { ...recordView.value, [index]: v });
const RECORD_VIEWS = [
  { id: "preview", label: "Preview" },
  { id: "list", label: "List" },
] as const;
/** Only arrays still in the body, with at least one window. */
const activeRecords = computed<RecordSlice[] | undefined>(() => {
  const live = slices.value.filter(
    (s) =>
      s.ranges.length > 0 &&
      detectedArrays.value.some((a) => a.index === s.index),
  );
  return live.length > 0 ? live : undefined;
});
const showSize = ref(stored.showSize ?? false);
const showTime = ref(stored.showTime ?? false);
// Default off, so the shown request matches the response; the "edited after
// sent" note explains why. Only reachable when `typedRequest` is set (Replay).
const asTyped = ref(stored.asTyped ?? false);
const requestMsg = computed(() =>
  asTyped.value && typedRequest !== undefined
    ? messageFromText(typedRequest)
    : exchange.request,
);
const imageOpen = ref(stored.imageOpen ?? false);
// Always starts like Caido, so a choice made for one report is not kept.
const scheme = ref<Scheme>(stored.scheme ?? caidoScheme());
const choosing = ref(false);
const currentSettings = (): ProfileSettings => ({
  show: show.value,
  layout: layout.value,
  match: match.value,
  focus: focused.value,
  columns: columns.value,
  trim: trim.value,
  lines: lines.value,
  numbers: numbers.value,
  colours: colours.value,
  prettyRequest: prettyRequest.value,
  prettyResponse: prettyResponse.value,
  showSize: showSize.value,
  showTime: showTime.value,
  frame: frame.value,
  scheme: scheme.value,
});
const applySettings = (s: ProfileSettings) => {
  show.value = s.show;
  layout.value = s.layout;
  match.value = s.match;
  focused.value = s.focus;
  columns.value = s.columns;
  trim.value = s.trim;
  lines.value = s.lines;
  numbers.value = s.numbers;
  colours.value = s.colours;
  prettyRequest.value = s.prettyRequest;
  prettyResponse.value = s.prettyResponse;
  showSize.value = s.showSize;
  showTime.value = s.showTime;
  frame.value = s.frame;
  scheme.value = s.scheme;
};
// One template ref for the single hidden file input (shared by both profile
// sets; only the live mode's section renders it). useTemplateRef must not be
// called twice with the same name, so the composable gets a pickFile callback.
const importFile = useTemplateRef<HTMLInputElement>("importFile");
const {
  profiles,
  activeProfileId,
  naming,
  draftName,
  modified,
  onSelect,
  startNew,
  startRename,
  saveName,
  updateProfile,
  removeProfile,
  exportProfiles,
  importProfiles,
  onImport,
} = useProfiles<ProfileSettings>({
  sdk,
  storedProfiles: stored.profiles,
  storedActiveId: stored.activeProfileId,
  coerceList: coerceProfiles,
  parseFile: parseProfileFile,
  serialize: serializeProfiles,
  fileName: "betterscreenshot-profiles.json",
  pickFile: () => importFile.value?.click(),
  capture: currentSettings,
  apply: applySettings,
});

const SHOWS = computed(() => [
  { id: "both" as const, label: "Both", disabled: !exchange.response },
  { id: "request" as const, label: "Request" },
  { id: "response" as const, label: "Response", disabled: !exchange.response },
]);
const LAYOUTS = [
  { id: "stacked", label: "Stacked" },
  { id: "side", label: "Side by side" },
] as const;
const SIZES = [
  { id: false, label: "Fit" },
  { id: true, label: "Match" },
] as const;
const BODIES = [
  { id: false, label: "Raw" },
  { id: true, label: "Pretty" },
] as const;
const SOURCES = [
  { id: false, label: "Sent" },
  { id: true, label: "As typed" },
] as const;
const ON_OFF = [
  { id: false, label: "Off" },
  { id: true, label: "On" },
] as const;
const SCHEMES = [
  { id: "dark", label: "Dark" },
  { id: "light", label: "Light" },
] as const;

const number = (event: Event, min: number, max: number) => {
  const input = event.target as HTMLInputElement;
  const typed = Math.round(Number(input.value));
  const value = typed > 0 ? Math.min(Math.max(typed, min), max) : 0;
  input.value = value === 0 ? "" : String(value);
  return value;
};

const rendered = computed(() => {
  if (automate) return []; // automate mode draws a table, not the exchange
  const options = {
    focus: focused.value,
    choices: choices.value,
    lines: trim.value ? lines.value : 0,
  };
  const parts: {
    part: Part;
    title: string;
    result: Rendered;
  }[] = [];
  if (show.value !== "response" || !exchange.response)
    parts.push({
      part: "request",
      title: "Request",
      result: render(requestMsg.value, "request", {
        ...options,
        pretty: prettyRequest.value,
      }),
    });
  if (show.value !== "request" && exchange.response)
    parts.push({
      part: "response",
      title: "Response",
      result: render(exchange.response, "response", {
        ...options,
        pretty: prettyResponse.value,
        records: activeRecords.value,
      }),
    });
  return parts;
});
const MODES: { id: Mode; label: string }[] = [
  { id: "show", label: "Show" },
  { id: "shorten", label: "Shorten" },
  { id: "redact", label: "Redact" },
  { id: "hide", label: "Hide" },
];
const setMode = ({ key, automatic }: Choice, mode: Mode) => {
  const { [key]: _, ...others } = choices.value;
  // Only remember what differs from the automatic choice.
  choices.value = mode === automatic ? others : { ...others, [key]: mode };
};
const filter = ref("");
/** How many parts on screen the user set differently from the automatic choice. */
const changed = computed(
  () =>
    new Set(
      rendered.value
        .flatMap(({ result }) => result.choices)
        .filter((c) => c.mode !== c.automatic)
        .map((c) => c.key),
    ).size,
);
/** The Image settings in one line, for when the section is closed. */
const imageSummary = computed(() =>
  [
    columns.value === 0 ? "no wrapping" : `${columns.value} columns`,
    numbers.value ? "numbers" : "no numbers",
    colours.value ? "colours" : "no colours",
    scheme.value,
    frame.value ? "frame" : "no frame",
  ].join(" · "),
);
/** Every part once, in groups: the request, the response, then parameters. */
const groups = computed(() => {
  const all = rendered.value.flatMap(({ result }) => result.choices);
  const wanted = filter.value.trim().toLowerCase();
  const unique = all.filter(
    (c, i) =>
      all.findIndex((o) => o.key === c.key) === i &&
      (wanted === "" || c.label.toLowerCase().includes(wanted)),
  );
  return [
    {
      title: "Request headers",
      items: unique.filter((c) => c.part === "request" && c.kind === "header"),
    },
    {
      title: "Request cookies",
      items: unique.filter((c) => c.part === "request" && c.kind === "cookie"),
    },
    {
      title: "Response headers",
      items: unique.filter((c) => c.part === "response" && c.kind === "header"),
    },
    {
      title: "Response cookies",
      items: unique.filter((c) => c.part === "response" && c.kind === "cookie"),
    },
    {
      title: "Parameters and JSON keys, in the request and the response",
      items: unique.filter((c) => c.kind === "param"),
    },
  ].filter((g) => g.items.length > 0);
});

/** The response size and time, when asked for, as one muted line. */
const responseInfo = computed(() => {
  // Only shown on the response pane: stays empty when the response is hidden,
  // so toggling it there does not needlessly reflow or clear annotations.
  if (show.value === "request") return "";
  const parts: string[] = [];
  if (showSize.value && exchange.size !== undefined)
    parts.push(`${exchange.size.toLocaleString("en-US")} bytes`);
  if (showTime.value && exchange.time !== undefined)
    parts.push(`${exchange.time.toLocaleString("en-US")} ms`);
  return parts.join(" · ");
});

/** Half a column more, so that rounding never wraps one character early. */
const limit = computed(() =>
  columns.value === 0 ? undefined : `calc(${columns.value + 0.5}ch)`,
);
/** Each pane as lines, with room for the largest line number. */
const panesData = computed(() => {
  const panes = rendered.value.map(({ part, title, result }) => ({
    part,
    title,
    rows: toRows(
      colours.value ? highlight(result.pieces, part) : result.pieces,
    ),
  }));
  // One width for both panes, so their text starts at the same place.
  const numbers = panes.flatMap((p) => p.rows.map((r) => r.number ?? 0));
  const gutter = { width: `${String(Math.max(1, ...numbers)).length}ch` };
  return panes.map((pane) => ({ ...pane, gutter }));
});
/** Each pane is as wide as its text, up to the columns. Match evens them out when drawn. */
const textStyle = computed(() => ({
  width: "fit-content",
  maxWidth: limit.value,
}));
/** The panes are drawn off screen, at their real size, then measured. */
const stageStyle = computed(() => ({
  position: "fixed" as const,
  left: "0",
  top: "0",
  width: `${Math.max(window.innerWidth - 96, 600)}px`,
  visibility: "hidden" as const,
  pointerEvents: "none" as const,
  zIndex: "-1",
}));

/** Never taller than the screen, less Caido's dialog title and margins. */
const windowStyle = { maxHeight: "calc(100vh - 11rem)" };

/** Boxes and text labels the user placed on the preview. Transient: not stored. */
const annotate = ref(false);
const annotations = ref<Annotation[]>([]);
/** The Annotate tool: a box is dragged, a text label is clicked into place. */
const tool = ref<"box" | "text">("box");
const TOOLS = [
  { id: "box", label: "Box" },
  { id: "text", label: "Text" },
] as const;
/** Caido colour tokens, resolved per scheme so a box follows the image. */
const ANN_COLOURS = ["fg-danger", "fg-warn", "fg-success", "fg-info"];
const ANN_WIDTHS = [1, 2, 3, 4];
const annColour = ref("fg-danger");
const annWidth = ref(3);
const previewImg = useTemplateRef<HTMLImageElement>("previewImg");
/** The selected annotation (for move, resize, delete), as an index. */
const selected = ref<number>();
const selectedAnn = computed<Annotation | undefined>(() =>
  selected.value !== undefined ? annotations.value[selected.value] : undefined,
);
/** The annotation being dragged — new, moved or resized — shown live. */
const draft = ref<Annotation>();
// The one Label field: a text label edits its own text, a box its caption.
// Editing redraws (annotations is a deep redraw dep) and is transient — not
// saved, not in a profile.
const selectedLabel = computed(() => {
  const a = selectedAnn.value;
  if (a === undefined) return "";
  return a.kind === "text" ? a.text : (a.label ?? "");
});
const setLabel = (e: Event) => {
  const i = selected.value;
  const a = selectedAnn.value;
  if (i === undefined || a === undefined) return;
  const value = (e.target as HTMLInputElement).value;
  const arr = annotations.value.slice();
  arr[i] = a.kind === "text" ? { ...a, text: value } : { ...a, label: value };
  annotations.value = arr;
};
const gesture = ref<"draw" | "move" | "resize">();
let grab: { x: number; y: number } | undefined; // pointer at press, image px
let origin: Annotation | undefined; // the annotation as it was when the drag began
let handle: Handle | undefined; // which handle a resize is dragging
let handleOffset: { x: number; y: number } | undefined; // grab point vs handle
let liftIndex: number | undefined; // where a lifted box goes back
const ANN_MIN = 16; // image px: smallest box you can draw or resize to
/**
 * End the current drag. `reinsert` puts a moved/resized box back untouched
 * (a cancelled or interrupted edit must not lose it); a reflow clears instead.
 */
const cancelEdit = (reinsert: boolean) => {
  if (
    reinsert &&
    (gesture.value === "move" || gesture.value === "resize") &&
    origin &&
    liftIndex !== undefined
  ) {
    const arr = annotations.value.slice();
    arr.splice(liftIndex, 0, origin);
    annotations.value = arr;
  }
  draft.value = undefined;
  gesture.value = undefined;
  grab = origin = handle = handleOffset = liftIndex = undefined;
};

const panes = useTemplateRef<HTMLElement[]>("panes");
const image = ref<string>();
/** The image's size on screen: one image pixel per two screen pixels. */
const imageStyle = ref<{ width: string }>();
/** The image's size in its own (CSS) pixels, to map boxes onto it. */
const imageWidthCss = ref(0);
const imageHeightCss = ref(0);
const problem = ref<string>();

// --- Automate mode: the results table ---
const fontProbe = useTemplateRef<HTMLElement>("fontProbe");
const sessions = ref<SessionRef[]>([]);
const sessionId = ref("");
const entryId = ref("");
const rows = ref<AutomateRow[]>([]);
const total = ref(0);
const rangeFrom = ref(1);
const rangeTo = ref(20);
const truncateAt = ref(40);
const showSummary = ref(true);
// A payload's raw value is as sent, so one in the URL arrives percent-encoded;
// decode it for display by default. Off shows it exactly as Caido sent it.
const decode = ref(true);
const colVisible = ref<Visible>({
  id: true,
  status: true,
  length: true,
  roundtrip: true,
  payloadsOff: [],
});
const loadingRows = ref(false);

// Automate profiles store the display style only (truncation, summary, decode,
// columns, colours, scheme, frame) — never the per-run session/attack/range.
const captureAutomate = (): AutomateSettings => ({
  truncateAt: truncateAt.value,
  showSummary: showSummary.value,
  decode: decode.value,
  colVisible: colVisible.value,
  colours: colours.value,
  scheme: scheme.value,
  frame: frame.value,
});
const applyAutomate = (s: AutomateSettings) => {
  truncateAt.value = s.truncateAt;
  showSummary.value = s.showSummary;
  decode.value = s.decode;
  colVisible.value = s.colVisible;
  colours.value = s.colours;
  scheme.value = s.scheme;
  frame.value = s.frame;
};
const {
  profiles: autoProfiles,
  activeProfileId: autoActiveProfileId,
  naming: autoNaming,
  draftName: autoDraftName,
  modified: autoModified,
  onSelect: autoOnSelect,
  startNew: autoStartNew,
  startRename: autoStartRename,
  saveName: autoSaveName,
  updateProfile: autoUpdateProfile,
  removeProfile: autoRemoveProfile,
  exportProfiles: autoExportProfiles,
  importProfiles: autoImportProfiles,
  onImport: autoOnImport,
} = useProfiles<AutomateSettings>({
  sdk,
  storedProfiles: stored.automateProfiles,
  // The Automate display settings are not persisted live, so a restored
  // selection would not match them. Start deselected; the saved list persists.
  storedActiveId: undefined,
  coerceList: coerceAutomateProfiles,
  parseFile: parseAutomateProfileFile,
  serialize: serializeAutomateProfiles,
  fileName: "betterscreenshot-automate-profiles.json",
  pickFile: () => importFile.value?.click(),
  capture: captureAutomate,
  apply: applyAutomate,
});

// This window is fixed in one mode (`automate` is a constant prop), so the
// Profiles panel binds to whichever set is live. Same hidden file input, so
// both composables' useTemplateRef("importFile") resolve to it; only the live
// one's handler is wired, and only its buttons render.
const pProfiles = automate ? autoProfiles : profiles;
const pActiveProfileId = automate ? autoActiveProfileId : activeProfileId;
const pNaming = automate ? autoNaming : naming;
const pDraftName = automate ? autoDraftName : draftName;
const pModified = automate ? autoModified : modified;
const pOnSelect = automate ? autoOnSelect : onSelect;
const pStartNew = automate ? autoStartNew : startNew;
const pStartRename = automate ? autoStartRename : startRename;
const pSaveName = automate ? autoSaveName : saveName;
const pUpdateProfile = automate ? autoUpdateProfile : updateProfile;
const pRemoveProfile = automate ? autoRemoveProfile : removeProfile;
const pExportProfiles = automate ? autoExportProfiles : exportProfiles;
const pImportProfiles = automate ? autoImportProfiles : importProfiles;
const pOnImport = automate ? autoOnImport : onImport;

// One writer for the whole stored blob (both profile kinds included), so no
// key is clobbered. The Automate display settings themselves are not persisted
// live — they are reset on open and only kept inside a profile.
watch(
  [
    show,
    layout,
    match,
    focused,
    choices,
    columns,
    trim,
    lines,
    numbers,
    colours,
    prettyRequest,
    prettyResponse,
    slices,
    showSize,
    showTime,
    asTyped,
    frame,
    scheme,
    imageOpen,
    profiles,
    activeProfileId,
    autoProfiles,
  ],
  () =>
    sdk.storage.set({
      show: show.value,
      layout: layout.value,
      match: match.value,
      focus: focused.value,
      choices: { ...choices.value },
      columns: columns.value,
      trim: trim.value,
      lines: lines.value,
      numbers: numbers.value,
      colours: colours.value,
      prettyRequest: prettyRequest.value,
      prettyResponse: prettyResponse.value,
      records: slices.value,
      showSize: showSize.value,
      showTime: showTime.value,
      asTyped: asTyped.value,
      frame: frame.value,
      scheme: scheme.value,
      imageOpen: imageOpen.value,
      profiles: profiles.value,
      activeProfileId: activeProfileId.value,
      automateProfiles: autoProfiles.value,
    } satisfies Stored),
);

const entries = computed(
  () => sessions.value.find((s) => s.id === sessionId.value)?.entries ?? [],
);
const payloads = computed(() => payloadCount(rows.value));
// Just "Automate" — the session number and attack date add nothing to a report
// and leak a timestamp into the image (user decision 2026-12-22).
const automateTitle = "Automate";
const payloadOn = (i: number) =>
  !(colVisible.value.payloadsOff ?? []).includes(i);
const togglePayload = (i: number) => {
  const off = new Set(colVisible.value.payloadsOff ?? []);
  if (off.has(i)) off.delete(i);
  else off.add(i);
  colVisible.value = {
    ...colVisible.value,
    payloadsOff: [...off].sort((a, b) => a - b),
  };
};

let loadToken = 0;
const loadRows = async () => {
  const turn = ++loadToken;
  if (!entryId.value) {
    rows.value = [];
    total.value = 0;
    await redraw();
    return;
  }
  loadingRows.value = true;
  try {
    const t = await countRows(sdk, entryId.value);
    const r = await fetchRows(
      sdk,
      entryId.value,
      rangeFrom.value,
      rangeTo.value,
    );
    if (turn !== loadToken) return; // a newer load started: drop this result
    total.value = t;
    rows.value = r;
    problem.value = undefined;
  } catch (err) {
    if (turn !== loadToken) return;
    rows.value = [];
    problem.value = err instanceof Error ? err.message : String(err);
  } finally {
    if (turn === loadToken) loadingRows.value = false;
  }
  if (turn === loadToken) await redraw();
};

let drawing = 0;
const redraw = async () => {
  const turn = ++drawing;
  await nextTick();
  await document.fonts.ready;
  if (turn !== drawing) return;
  if (automate) {
    const probe = fontProbe.value;
    if (!probe) return;
    try {
      const cs = getComputedStyle(probe);
      const font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
      // Status counts and the shown/total tally come from the raw rows; only
      // the displayed payload text is decoded (before truncate sanitises it).
      const data = decode.value
        ? rows.value.map((r) => ({
            ...r,
            payloads: r.payloads.map(decodePayload),
          }))
        : rows.value;
      const model = buildTable(
        data,
        columnsFor(payloads.value, colVisible.value),
        {
          truncateAt: truncateAt.value,
          colours: colours.value,
          ...(showSummary.value
            ? {
                summary: summaryLine(
                  total.value,
                  rows.value.length,
                  tallyStatuses(rows.value),
                ),
              }
            : {}),
        },
      );
      const canvas = draw(
        tableSnapshot(model, {
          font,
          scheme: scheme.value,
          colours: colours.value,
          title: automateTitle,
        }),
        {
          scheme: scheme.value,
          frame: frame.value,
          annotations: annotations.value,
        },
      );
      image.value = canvas.toDataURL("image/png");
      imageWidthCss.value = canvas.width / SCALE;
      imageHeightCss.value = canvas.height / SCALE;
      imageStyle.value = { width: `${imageWidthCss.value}px` };
      problem.value = undefined;
    } catch (err) {
      image.value = undefined;
      problem.value = err instanceof Error ? err.message : String(err);
    }
    return;
  }
  if (!panes.value) return;
  try {
    const options = {
      scheme: scheme.value,
      frame: frame.value,
      annotations: annotations.value,
    };
    const capturing = { match: match.value };
    // Vue does not keep refs from a v-for in list order: use the page order.
    const ordered = [...panes.value].sort((a, b) =>
      a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1,
    );
    const canvas = draw(capture(ordered, capturing), options);
    image.value = canvas.toDataURL("image/png");
    imageWidthCss.value = canvas.width / SCALE;
    imageHeightCss.value = canvas.height / SCALE;
    imageStyle.value = { width: `${imageWidthCss.value}px` };
    problem.value = undefined;
  } catch (err) {
    image.value = undefined;
    problem.value = err instanceof Error ? err.message : String(err);
  }
};
watch(
  [
    rendered,
    responseInfo,
    layout,
    match,
    columns,
    numbers,
    colours,
    scheme,
    frame,
    annotations,
    truncateAt,
    showSummary,
    decode,
    colVisible,
  ],
  redraw,
  {
    immediate: true,
    deep: true,
  },
);

// Automate mode: re-fetch when the chosen entry or row range changes.
watch(sessionId, () => {
  entryId.value = entries.value[0]?.id ?? "";
});
watch([entryId, rangeFrom, rangeTo], () => {
  if (automate) void loadRows();
});

// Annotations are in image pixels, so anything that moves the panes would
// leave a box on the wrong place. Clear them when the image reflows. Colours
// and scheme only repaint, they do not move anything, so they are left out:
// a box keeps its place and follows the scheme (its colour is a token).
watch(
  [
    rendered,
    responseInfo,
    show,
    layout,
    match,
    columns,
    trim,
    lines,
    numbers,
    frame,
    rows,
    truncateAt,
    showSummary,
    decode,
    colVisible,
  ],
  () => {
    // A reflow moves the panes: every box (and any live edit) is now wrong.
    annotations.value = [];
    selected.value = undefined;
    cancelEdit(false);
  },
  { deep: true },
);
// Leaving Annotate, or opening the Parts panel, abandons any in-progress edit
// (the box is kept) and drops the selection, so no handles linger.
watch([annotate, choosing], ([on, inParts]) => {
  if (!on || inParts) {
    cancelEdit(true);
    selected.value = undefined;
  }
});
// A text label with no text draws nothing and has a zero-width hit-box, so once
// deselected it can't be clicked again. Drop such an orphan when the selection
// leaves it (keep it while selected, so the field can still be typed into).
watch(selected, (now) => {
  if (now !== undefined) return;
  const kept = annotations.value.filter(
    (a) => !(a.kind === "text" && a.text.trim() === ""),
  );
  if (kept.length !== annotations.value.length) annotations.value = kept;
});

/** A pointer event in the image's own pixels, or undefined if it can't map. */
const atImage = (e: PointerEvent) => {
  if (!previewImg.value) return undefined;
  const r = previewImg.value.getBoundingClientRect();
  if (r.width <= 0) return undefined;
  const f = imageWidthCss.value / r.width; // the preview may be shrunk
  return {
    x: (e.clientX - r.left) * f,
    y: (e.clientY - r.top) * f,
    tol: 9 * f,
  };
};
/** Take a box out of the list so draw() stops painting it while it is edited. */
const lift = (i: number, g: "move" | "resize") => {
  const b = annotations.value[i];
  if (!b) return;
  origin = { ...b };
  draft.value = { ...b };
  liftIndex = i;
  gesture.value = g;
  annotations.value = annotations.value.filter((_, j) => j !== i);
};
const annPointerDown = (e: PointerEvent) => {
  // Left button only, so a right-click still reaches the image's own menu
  // (the plain-HTTP "Copy image"); one drag at a time; never in the Parts panel.
  if (e.button !== 0 || gesture.value) return;
  if (!annotate.value || choosing.value || !previewImg.value) return;
  const p = atImage(e);
  if (!p) return;
  grab = { x: p.x, y: p.y };
  // A handle of the selected box resizes it (text labels have no handles).
  const si = selected.value;
  const sel = si !== undefined ? annotations.value[si] : undefined;
  if (si !== undefined && sel && sel.kind === "box") {
    const h = handleAt(sel, p.x, p.y, p.tol);
    if (h) {
      lift(si, "resize");
      handle = h;
      const hp = handlePoint(sel, h);
      handleOffset = { x: p.x - hp.x, y: p.y - hp.y };
      previewImg.value.setPointerCapture(e.pointerId);
      return;
    }
  }
  // An annotation under the pointer gets selected and moved (either tool).
  const i = boxAt(annotations.value.map(hitBox), p.x, p.y);
  if (i >= 0) {
    selected.value = i;
    lift(i, "move");
    previewImg.value.setPointerCapture(e.pointerId);
    return;
  }
  // Empty space: deselect, then draw a box or place a text label by tool.
  selected.value = undefined;
  gesture.value = "draw";
  draft.value =
    tool.value === "text"
      ? { kind: "text", x: p.x, y: p.y, colour: annColour.value, text: "Label" }
      : {
          kind: "box",
          x: p.x,
          y: p.y,
          w: 0,
          h: 0,
          colour: annColour.value,
          stroke: annWidth.value,
        };
  previewImg.value.setPointerCapture(e.pointerId);
};
/** The cursor to show while hovering, by what is under the pointer. */
const cursor = ref("crosshair");
const previewStyle = computed(() => ({
  ...imageStyle.value,
  cursor: annotate.value && !choosing.value ? cursor.value : undefined,
}));
const annPointerMove = (e: PointerEvent) => {
  const p = atImage(e);
  if (!gesture.value) {
    if (!annotate.value || choosing.value || !p) {
      cursor.value = "default";
      return;
    }
    const sel = selectedAnn.value;
    const h =
      sel && sel.kind === "box" ? handleAt(sel, p.x, p.y, p.tol) : undefined;
    cursor.value = h
      ? handleCursor(h)
      : boxAt(annotations.value.map(hitBox), p.x, p.y) >= 0
        ? "move"
        : tool.value === "text"
          ? "copy"
          : "crosshair";
    return;
  }
  if (!p || !grab) return;
  if (gesture.value === "draw") {
    // A text label is dropped at the press point; only a box grows on drag.
    if (draft.value?.kind === "box")
      draft.value = {
        kind: "box",
        x: Math.min(p.x, grab.x),
        y: Math.min(p.y, grab.y),
        w: Math.abs(p.x - grab.x),
        h: Math.abs(p.y - grab.y),
        colour: annColour.value,
        stroke: annWidth.value,
      };
  } else if (gesture.value === "move" && origin) {
    const moved = moveBox(
      hitBox(origin),
      p.x - grab.x,
      p.y - grab.y,
      imageWidthCss.value,
      imageHeightCss.value,
    );
    // moveBox keeps the chip's x/y aligned with its hit-box, so a text label
    // just takes the new top-left; a box takes the whole rectangle.
    draft.value =
      origin.kind === "text"
        ? { ...origin, x: moved.x, y: moved.y }
        : { ...origin, ...moved };
  } else if (
    gesture.value === "resize" &&
    origin &&
    origin.kind === "box" &&
    handle
  ) {
    // Keep the grab point's offset from the handle, so the edge doesn't jump.
    const ox = handleOffset?.x ?? 0;
    const oy = handleOffset?.y ?? 0;
    draft.value = {
      ...origin,
      ...resizeBox(origin, handle, p.x - ox, p.y - oy, ANN_MIN),
    };
  }
};
const annPointerUp = () => {
  const d = draft.value;
  const g = gesture.value;
  const i = liftIndex;
  draft.value = undefined;
  gesture.value = undefined;
  grab = origin = handle = handleOffset = liftIndex = undefined;
  if (!d) return;
  if (g === "draw") {
    // A box needs a minimum size (ignore a stray click); a text label drops
    // wherever it was clicked, ready for the user to type over "Label".
    if (d.kind === "box" && (d.w < ANN_MIN || d.h < ANN_MIN)) return;
    annotations.value = [...annotations.value, d];
    selected.value = annotations.value.length - 1;
    return;
  }
  // A moved or resized box goes back where it was, and stays selected.
  const at = i ?? annotations.value.length;
  const arr = annotations.value.slice();
  arr.splice(at, 0, d);
  annotations.value = arr;
  selected.value = at;
};
const annPointerCancel = () => cancelEdit(true);
/** Each colour token resolved for the chosen scheme, for the swatches. */
const annSwatches = computed(() =>
  ANN_COLOURS.map((name) => ({ name, css: colourToken(name, scheme.value) })),
);
/** Position (in % of the image) of a box, so it tracks a shrunk preview. */
const asPercent = (b: { x: number; y: number; w: number; h: number }) => ({
  left: `${(b.x / imageWidthCss.value) * 100}%`,
  top: `${(b.y / imageHeightCss.value) * 100}%`,
  width: `${(b.w / imageWidthCss.value) * 100}%`,
  height: `${(b.h / imageHeightCss.value) * 100}%`,
});
const hasImage = computed(
  () => imageWidthCss.value > 0 && imageHeightCss.value > 0,
);
/** The live outline of the draft: a box border, or the chip bounds of a label. */
const draftStyle = computed(() => {
  const d = draft.value;
  if (!d || !hasImage.value) return undefined;
  const borderColor = colourToken(d.colour, scheme.value);
  return {
    ...asPercent(hitBox(d)),
    borderColor,
    borderWidth: d.kind === "box" ? `${d.stroke}px` : "2px",
  };
});
/** The annotation the selection UI tracks: the live edit, else the selected one. */
const liveSelection = computed<Annotation | undefined>(() =>
  gesture.value === "move" || gesture.value === "resize"
    ? draft.value
    : selectedAnn.value,
);
/** Resize handles sit on a selected box only (a text label has none). */
const handleDots = computed(() => {
  const b = liveSelection.value;
  if (
    !b ||
    b.kind !== "box" ||
    !annotate.value ||
    choosing.value ||
    !hasImage.value
  )
    return [];
  return HANDLES.map((h) => {
    const pt = handlePoint(b, h);
    return {
      h,
      left: `${(pt.x / imageWidthCss.value) * 100}%`,
      top: `${(pt.y / imageHeightCss.value) * 100}%`,
      cursor: handleCursor(h),
    };
  });
});
/** A selected text label gets an outline, since it carries no handles. */
const textOutlineStyle = computed(() => {
  const a = selectedAnn.value;
  // Skipped mid-drag: the draft outline already marks it then.
  if (!a || a.kind !== "text" || gesture.value) return undefined;
  if (!annotate.value || choosing.value || !hasImage.value) return undefined;
  return {
    ...asPercent(hitBox(a)),
    borderColor: colourToken(a.colour, scheme.value),
  };
});
const annUndo = () => {
  annotations.value = annotations.value.slice(0, -1);
  if (
    selected.value !== undefined &&
    selected.value >= annotations.value.length
  )
    selected.value = undefined;
};
const annClear = () => {
  annotations.value = [];
  selected.value = undefined;
};
/** Delete the selected box with Delete/Backspace, unless typing in a field. */
const onKey = (e: KeyboardEvent) => {
  if (e.key !== "Delete" && e.key !== "Backspace") return;
  // Not mid-drag: the selected index is stale while a box is lifted out.
  if (gesture.value) return;
  if (!annotate.value || choosing.value || selected.value === undefined) return;
  const el = document.activeElement;
  if (
    el instanceof HTMLElement &&
    (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))
  )
    return;
  e.preventDefault();
  const i = selected.value;
  annotations.value = annotations.value.filter((_, j) => j !== i);
  selected.value = undefined;
};
onMounted(() => {
  window.addEventListener("keydown", onKey);
  if (automate) {
    sessions.value = listSessions(sdk);
    const first = sessions.value[0];
    if (first) {
      sessionId.value = first.id;
      entryId.value = first.entries[0]?.id ?? "";
    }
    void loadRows();
  }
});
onBeforeUnmount(() => window.removeEventListener("keydown", onKey));

const name = computed(() => {
  const time = new Date().toLocaleString("sv").replace(/\D/g, "-");
  if (automate) return `automate-${time}`.replace(/[^\w.-]/g, "_");
  const method = /^\S+/.exec(exchange.request.head)?.[0] ?? "request";
  return `${exchange.host}-${method}-${time}`.replace(/[^\w.-]/g, "_");
});

const copyable = canCopyImages();
const copy = async () => {
  if (image.value === undefined) return;
  try {
    await navigator.clipboard.write([
      new ClipboardItem({ "image/png": pngBlob(image.value) }),
    ]);
    sdk.window.showToast("Image copied", {
      variant: "success",
      duration: 1500,
    });
  } catch (err) {
    sdk.window.showToast(`Could not copy: ${err}`, { variant: "error" });
  }
};
const save = () => {
  if (image.value === undefined) return;
  const link = document.createElement("a");
  link.href = image.value;
  link.download = `${name.value}.png`;
  document.body.append(link);
  link.click();
  link.remove();
};

const lineCount = (event: Event) => {
  const value = number(event, 1, 10000);
  trim.value = value > 0;
  if (value > 0) lines.value = value;
};
</script>

<template>
  <div
    class="w-300 max-w-full p-1 flex flex-col gap-3"
    :style="windowStyle"
    data-testid="shot-window"
  >
    <div class="flex-1 flex gap-4 min-h-0">
      <aside
        class="w-72 shrink-0 pr-4 border-r border-line-subtle flex flex-col gap-5 min-h-0 overflow-y-auto"
        aria-label="Settings"
        data-testid="settings"
      >
        <template v-if="!choosing">
          <section class="flex flex-col gap-2">
            <h2 class="text-caption font-bold uppercase text-fg-muted">
              Profiles
            </h2>
            <select
              v-if="pProfiles.length > 0"
              class="px-2 py-1 rounded bg-surface-subtle border border-line-subtle"
              :value="pActiveProfileId"
              :disabled="pNaming !== undefined"
              title="Apply a saved set of settings"
              data-testid="profile-select"
              @change="pOnSelect"
            >
              <option value="">Apply a profile…</option>
              <option v-for="p in pProfiles" :key="p.id" :value="p.id">
                {{ p.name }}
              </option>
            </select>
            <span
              v-if="pModified && pNaming === undefined"
              class="text-caption text-fg-muted"
              data-testid="profile-modified"
              >Unsaved changes — Update to save them.</span
            >
            <div v-if="pNaming !== undefined" class="flex items-center gap-2">
              <input
                v-model="pDraftName"
                type="text"
                placeholder="Profile name"
                class="flex-1 min-w-0 px-2 py-0.5 rounded bg-surface-subtle border border-line-subtle"
                title="A name for this profile"
                data-testid="profile-name"
                @keyup.enter="pSaveName"
              />
              <Button
                label="Save"
                size="small"
                data-testid="profile-save"
                @click="pSaveName"
              />
              <Button
                label="Cancel"
                size="small"
                severity="secondary"
                outlined
                data-testid="profile-cancel"
                @click="pNaming = undefined"
              />
            </div>
            <div v-else class="flex flex-wrap gap-2">
              <Button
                label="New"
                size="small"
                severity="secondary"
                outlined
                title="Save the current settings as a new profile"
                data-testid="profile-new"
                @click="pStartNew"
              />
              <Button
                label="Update"
                size="small"
                severity="secondary"
                outlined
                :disabled="!pModified"
                title="Save the current settings into the selected profile"
                data-testid="profile-update"
                @click="pUpdateProfile"
              />
              <Button
                label="Rename"
                size="small"
                severity="secondary"
                outlined
                :disabled="!pActiveProfileId"
                title="Rename the selected profile"
                data-testid="profile-rename"
                @click="pStartRename"
              />
              <Button
                label="Delete"
                size="small"
                severity="secondary"
                outlined
                :disabled="!pActiveProfileId"
                title="Delete the selected profile"
                data-testid="profile-delete"
                @click="pRemoveProfile"
              />
            </div>
            <div class="flex flex-wrap gap-2">
              <Button
                label="Import"
                icon="fas fa-upload"
                size="small"
                severity="secondary"
                outlined
                title="Add profiles from a file"
                data-testid="profile-import"
                @click="pImportProfiles"
              />
              <Button
                label="Export"
                icon="fas fa-download"
                size="small"
                severity="secondary"
                outlined
                :disabled="pProfiles.length === 0"
                title="Save all profiles to a file"
                data-testid="profile-export"
                @click="pExportProfiles"
              />
              <input
                ref="importFile"
                type="file"
                accept="application/json,.json"
                class="hidden"
                data-testid="profile-import-file"
                @change="pOnImport"
              />
            </div>
          </section>

          <section v-if="automate" class="flex flex-col gap-2">
            <h2 class="text-caption font-bold uppercase text-fg-muted">
              Automate
            </h2>
            <label class="flex flex-col gap-1">
              Session
              <select
                v-model="sessionId"
                class="px-2 py-1 rounded bg-surface-subtle border border-line-subtle"
                data-testid="automate-session"
              >
                <option v-for="s in sessions" :key="s.id" :value="s.id">
                  {{ s.name }}
                </option>
              </select>
            </label>
            <label class="flex flex-col gap-1">
              Attack
              <select
                v-model="entryId"
                class="px-2 py-1 rounded bg-surface-subtle border border-line-subtle"
                data-testid="automate-entry"
              >
                <option v-for="e in entries" :key="e.id" :value="e.id">
                  {{ e.name }}
                </option>
              </select>
            </label>
            <div
              class="flex items-center justify-between gap-2"
              title="The rows to show, by position in the run (1 is the first)"
            >
              Rows
              <span class="flex items-center gap-1">
                <input
                  type="number"
                  min="1"
                  max="100000"
                  class="w-16 px-2 py-0.5 rounded bg-surface-subtle border border-line-subtle"
                  :value="rangeFrom"
                  data-testid="automate-from"
                  @change="rangeFrom = number($event, 1, 100000)"
                />
                to
                <input
                  type="number"
                  min="1"
                  max="100000"
                  class="w-16 px-2 py-0.5 rounded bg-surface-subtle border border-line-subtle"
                  :value="rangeTo"
                  data-testid="automate-to"
                  @change="rangeTo = number($event, 1, 100000)"
                />
              </span>
            </div>
            <label
              class="flex items-center justify-between gap-2"
              title="Cut long cells to this many characters. Empty: keep them whole"
            >
              Truncate to
              <span class="flex items-center gap-1">
                <input
                  type="number"
                  min="0"
                  max="1000"
                  placeholder="none"
                  class="w-16 px-2 py-0.5 rounded bg-surface-subtle border border-line-subtle"
                  :value="truncateAt === 0 ? '' : truncateAt"
                  data-testid="automate-truncate"
                  @change="truncateAt = number($event, 0, 1000)"
                />
                chars
              </span>
            </label>
            <div class="flex items-center justify-between gap-2">
              Summary
              <Switch
                v-model="showSummary"
                label="Summary"
                :options="ON_OFF"
                testid="automate-summary"
              />
            </div>
            <div
              class="flex items-center justify-between gap-2"
              title="Decode: show percent-encoded payloads (e.g. %2f) as the characters they stand for"
            >
              Decode payloads
              <Switch
                v-model="decode"
                label="Decode payloads"
                :options="ON_OFF"
                testid="automate-decode"
              />
            </div>
            <div class="flex flex-col gap-1">
              <span class="text-caption text-fg-muted">Columns</span>
              <div class="flex flex-wrap gap-x-3 gap-y-1">
                <label class="flex items-center gap-1.5">
                  <input v-model="colVisible.id" type="checkbox" /> ID
                </label>
                <label
                  v-for="i in payloads"
                  :key="i"
                  class="flex items-center gap-1.5"
                >
                  <input
                    type="checkbox"
                    :checked="payloadOn(i - 1)"
                    @change="togglePayload(i - 1)"
                  />
                  Payload {{ i }}
                </label>
                <label class="flex items-center gap-1.5">
                  <input v-model="colVisible.status" type="checkbox" /> Status
                </label>
                <label class="flex items-center gap-1.5">
                  <input v-model="colVisible.length" type="checkbox" /> Length
                </label>
                <label class="flex items-center gap-1.5">
                  <input v-model="colVisible.roundtrip" type="checkbox" />
                  Roundtrip
                </label>
              </div>
            </div>
            <span
              v-if="loadingRows"
              class="text-caption text-fg-muted"
              data-testid="automate-loading"
              >Loading…</span
            >
            <span
              v-else-if="sessions.length === 0"
              class="text-caption text-fg-muted"
              >No Automate sessions yet.</span
            >
          </section>

          <section v-if="!automate" class="flex flex-col gap-2">
            <h2 class="text-caption font-bold uppercase text-fg-muted">Show</h2>
            <div class="flex items-center justify-between gap-2">
              Part
              <Switch
                v-model="show"
                label="Part"
                :options="SHOWS"
                testid="show"
              />
            </div>
            <div class="flex items-center justify-between gap-2">
              Layout
              <Switch
                v-model="layout"
                label="Layout"
                :options="LAYOUTS"
                testid="layout"
              />
            </div>
            <div
              class="flex items-center justify-between gap-2"
              title="Match: both panes the same height side by side, the same width stacked"
            >
              Pane size
              <Switch
                v-model="match"
                label="Pane size"
                :options="SIZES"
                testid="match"
              />
            </div>
            <div
              v-if="typedRequest !== undefined"
              class="flex items-center justify-between gap-2"
              title="As typed: show the request as it is on screen (with any unconverted tags), not as it was sent. The response is unchanged"
            >
              Request
              <Switch
                v-model="asTyped"
                label="Request source"
                :options="SOURCES"
                testid="request-source"
              />
            </div>
          </section>

          <section
            v-if="!automate"
            class="flex flex-col gap-2"
            title="Pretty: indent JSON and GraphQL, one tag per line for HTML and XML. Only white space changes"
          >
            <h2 class="text-caption font-bold uppercase text-fg-muted">
              Bodies
            </h2>
            <div class="flex items-center justify-between gap-2">
              Request
              <Switch
                v-model="prettyRequest"
                label="Request body"
                :options="BODIES"
                testid="pretty-request"
              />
            </div>
            <div class="flex items-center justify-between gap-2">
              Response
              <Switch
                v-model="prettyResponse"
                label="Response body"
                :options="BODIES"
                testid="pretty-response"
              />
            </div>
            <label
              class="flex items-center justify-between gap-2"
              title="Keep only the first lines of the response body. Empty: keep them all"
            >
              Trim response to
              <span class="flex items-center gap-1">
                <input
                  type="number"
                  min="1"
                  max="10000"
                  placeholder="all"
                  class="w-16 px-2 py-0.5 rounded bg-surface-subtle border border-line-subtle"
                  :value="trim ? lines : ''"
                  data-testid="lines"
                  @change="lineCount"
                />
                lines
              </span>
            </label>
          </section>

          <section v-if="!automate" class="flex flex-col gap-2">
            <h2 class="text-caption font-bold uppercase text-fg-muted">
              Hide and redact
            </h2>
            <div
              class="flex items-center justify-between gap-2"
              title="Hide the headers, cookies and long values a finding rarely needs"
            >
              Focus
              <Switch
                v-model="focused"
                label="Focus"
                :options="ON_OFF"
                testid="focus"
              />
            </div>
            <button
              type="button"
              class="flex items-center justify-between px-2 py-1.5 rounded border border-line-subtle cursor-pointer hover:bg-surface-hover"
              data-testid="parts-button"
              @click="choosing = true"
            >
              <span>Parts…</span>
              <span class="text-fg-secondary"
                >{{ changed === 0 ? "automatic" : `${changed} set` }}
                <i class="fas fa-chevron-right"></i
              ></span>
            </button>
          </section>

          <section class="flex flex-col gap-2 pt-3 border-t border-line-subtle">
            <button
              type="button"
              class="flex items-center gap-2 cursor-pointer text-caption font-bold uppercase text-fg-muted"
              :aria-expanded="imageOpen"
              data-testid="image-section"
              @click="imageOpen = !imageOpen"
            >
              <i
                class="fas"
                :class="imageOpen ? 'fa-chevron-down' : 'fa-chevron-right'"
              ></i>
              Image
            </button>
            <template v-if="imageOpen">
              <label
                v-if="!automate"
                class="flex items-center justify-between gap-2"
                title="Wrap the text after this many characters. Empty: no wrapping"
              >
                Columns
                <input
                  type="number"
                  min="20"
                  max="1000"
                  placeholder="none"
                  class="w-16 px-2 py-0.5 rounded bg-surface-subtle border border-line-subtle"
                  :value="columns === 0 ? '' : columns"
                  data-testid="columns"
                  @change="columns = number($event, 20, 1000)"
                />
              </label>
              <div
                v-if="!automate"
                class="flex items-center justify-between gap-2"
              >
                Line numbers
                <Switch
                  v-model="numbers"
                  label="Line numbers"
                  :options="ON_OFF"
                  testid="numbers"
                />
              </div>
              <div
                class="flex items-center justify-between gap-2"
                title="The colours of Caido's HTTP editor"
              >
                Colours
                <Switch
                  v-model="colours"
                  label="Colours"
                  :options="ON_OFF"
                  testid="colours"
                />
              </div>
              <div class="flex items-center justify-between gap-2">
                Theme
                <Switch
                  v-model="scheme"
                  label="Theme"
                  :options="SCHEMES"
                  testid="shot"
                />
              </div>
              <div class="flex items-center justify-between gap-2">
                Frame
                <Switch
                  v-model="frame"
                  label="Frame"
                  :options="ON_OFF"
                  testid="shot-frame"
                />
              </div>
            </template>
            <span
              v-else
              class="text-caption text-fg-muted"
              data-testid="image-summary"
              >{{ imageSummary }}</span
            >
          </section>

          <section class="flex flex-col gap-2 pt-3 border-t border-line-subtle">
            <div class="flex items-center justify-between gap-2">
              <h2 class="text-caption font-bold uppercase text-fg-muted">
                Annotate
              </h2>
              <Switch
                v-model="annotate"
                label="Annotate"
                :options="ON_OFF"
                testid="annotate"
              />
            </div>
            <template v-if="annotate">
              <div class="flex items-center justify-between gap-2">
                Tool
                <Switch
                  v-model="tool"
                  label="Tool"
                  :options="TOOLS"
                  testid="annotate-tool"
                />
              </div>
              <div class="flex items-center justify-between gap-2">
                Colour
                <div class="flex gap-1.5" data-testid="ann-colours">
                  <button
                    v-for="s in annSwatches"
                    :key="s.name"
                    type="button"
                    class="w-6 h-6 rounded cursor-pointer"
                    :style="{
                      backgroundColor: s.css,
                      outline:
                        s.name === annColour ? '2px solid currentColor' : '',
                      outlineOffset: '1px',
                    }"
                    :aria-label="`Draw in ${s.name}`"
                    :aria-pressed="s.name === annColour"
                    @click="annColour = s.name"
                  ></button>
                </div>
              </div>
              <div class="flex items-center justify-between gap-2">
                Line width
                <div class="flex gap-1">
                  <button
                    v-for="w in ANN_WIDTHS"
                    :key="w"
                    type="button"
                    class="w-7 h-7 rounded border border-line-subtle cursor-pointer"
                    :class="
                      w === annWidth
                        ? 'bg-surface-hover font-bold'
                        : 'bg-surface-subtle'
                    "
                    :aria-label="`Line width ${w}`"
                    :aria-pressed="w === annWidth"
                    @click="annWidth = w"
                  >
                    {{ w }}
                  </button>
                </div>
              </div>
              <div
                v-if="selected !== undefined"
                class="flex items-center justify-between gap-2"
              >
                Label
                <input
                  type="text"
                  maxlength="80"
                  placeholder="none"
                  class="w-40 px-2 py-0.5 rounded bg-surface-subtle border border-line-subtle"
                  data-testid="ann-label"
                  :value="selectedLabel"
                  @input="setLabel"
                />
              </div>
              <div class="flex gap-2">
                <button
                  type="button"
                  class="flex-1 px-2 py-1.5 rounded border border-line-subtle cursor-pointer hover:bg-surface-hover disabled:opacity-50 disabled:cursor-default"
                  :disabled="annotations.length === 0"
                  data-testid="ann-undo"
                  @click="annUndo"
                >
                  Undo
                </button>
                <button
                  type="button"
                  class="flex-1 px-2 py-1.5 rounded border border-line-subtle cursor-pointer hover:bg-surface-hover disabled:opacity-50 disabled:cursor-default"
                  :disabled="annotations.length === 0"
                  data-testid="ann-clear"
                  @click="annClear"
                >
                  Clear
                </button>
              </div>
              <span class="text-caption text-fg-muted">
                <template v-if="tool === 'text'"
                  >Click the preview to drop a text label, then type its words
                  in the Label field.</template
                ><template v-else>Drag on the preview to draw a box.</template>
                Click an annotation to select it, then drag to move it (a box
                also resizes by its handles); Delete removes it. Annotations are
                part of the image, so Copy and Save include them.
              </span>
            </template>
          </section>
        </template>

        <div
          v-else
          class="flex-1 flex flex-col gap-3 min-h-0"
          data-testid="parts"
        >
          <button
            type="button"
            class="self-start cursor-pointer text-fg-secondary"
            data-testid="parts-back"
            @click="choosing = false"
          >
            <i class="fas fa-chevron-left"></i> Settings
          </button>
          <h2 class="text-heading font-bold">Parts</h2>
          <span class="text-caption text-fg-muted">
            Show, shorten, redact or hide each part. Your choices are remembered
            by name for the next screenshots. Redact replaces a secret by
            [redacted], even with Focus off<template v-if="!focused"
              >. Focus is off, so the other choices wait until you turn it
              on</template
            >.
          </span>
          <div v-if="exchange.response" class="flex flex-col gap-2">
            <strong class="text-caption text-fg-muted">Response summary</strong>
            <div
              class="flex items-center justify-between gap-2"
              title="Show the stored response size in bytes"
            >
              Response size
              <Switch
                v-model="showSize"
                label="Response size"
                :options="ON_OFF"
                testid="size"
              />
            </div>
            <div
              class="flex items-center justify-between gap-2"
              title="Show the response round-trip time in milliseconds"
            >
              Response time
              <Switch
                v-model="showTime"
                label="Response time"
                :options="ON_OFF"
                testid="time"
              />
            </div>
          </div>
          <div
            v-if="detectedArrays.length > 0"
            class="flex flex-col gap-2 max-h-72 overflow-auto"
            data-testid="records"
          >
            <strong class="text-caption text-fg-muted">Records</strong>
            <span class="text-caption text-fg-muted">
              Show only chosen records of a long JSON array in the response; the
              rest collapse to a grey marker. Drop records in the Preview, or
              tick them in the List.
            </span>
            <div
              v-for="a in detectedArrays"
              :key="a.index"
              class="flex flex-col gap-1.5"
              :data-testid="`records-array-${a.index}`"
            >
              <div class="flex items-center justify-between gap-2">
                <span class="truncate font-mono" :title="a.path"
                  >{{ a.path }} ({{ a.length }})</span
                >
                <Switch
                  :model-value="sliceOf(a.index) !== undefined"
                  :label="`Slice ${a.path}`"
                  :options="ON_OFF"
                  :testid="`records-on-${a.index}`"
                  @update:model-value="toggleSlice(a.index, $event)"
                />
              </div>
              <template v-if="sliceOf(a.index) !== undefined">
                <div class="flex items-center justify-between gap-2 pl-2">
                  <Switch
                    :model-value="viewOf(a.index)"
                    label="How to choose records"
                    :options="RECORD_VIEWS"
                    :testid="`records-view-${a.index}`"
                    @update:model-value="setView(a.index, $event)"
                  />
                  <span
                    class="text-caption text-fg-muted"
                    :data-testid="`records-count-${a.index}`"
                    >{{ keptCountOf(a.index) }} / {{ a.length }}</span
                  >
                </div>
                <div class="flex items-center gap-1 pl-2 flex-wrap">
                  <button
                    type="button"
                    class="px-2 py-0.5 rounded bg-surface-subtle border border-line-subtle text-caption cursor-pointer hover:bg-surface-hover"
                    title="Keep every record"
                    :data-testid="`records-all-${a.index}`"
                    @click="keepAll(a.index)"
                  >
                    All
                  </button>
                  <button
                    type="button"
                    class="px-2 py-0.5 rounded bg-surface-subtle border border-line-subtle text-caption cursor-pointer hover:bg-surface-hover"
                    title="Keep only the first five records"
                    :data-testid="`records-first-${a.index}`"
                    @click="keepEnd(a.index, 5, false)"
                  >
                    First 5
                  </button>
                  <button
                    type="button"
                    class="px-2 py-0.5 rounded bg-surface-subtle border border-line-subtle text-caption cursor-pointer hover:bg-surface-hover"
                    title="Keep only the last five records"
                    :data-testid="`records-last-${a.index}`"
                    @click="keepEnd(a.index, 5, true)"
                  >
                    Last 5
                  </button>
                </div>
                <!-- List: tick records by content -->
                <div
                  v-if="viewOf(a.index) === 'list'"
                  class="flex flex-col max-h-40 overflow-auto rounded border border-line-subtle"
                  :data-testid="`records-list-${a.index}`"
                >
                  <button
                    v-for="r in listRows(a.index)"
                    :key="r.i"
                    type="button"
                    class="flex items-center gap-2 px-2 py-0.5 text-left cursor-pointer hover:bg-surface-hover border-b border-line-subtle last:border-b-0"
                    :title="`${r.label} — click to keep or drop this record`"
                    :aria-pressed="r.kept"
                    :data-testid="`records-item-${a.index}-${r.i}`"
                    @click="toggleRecord(a.index, r.i, false)"
                  >
                    <span
                      class="w-3 h-3 rounded shrink-0 border"
                      :class="
                        r.kept
                          ? 'bg-fg-secondary border-fg-secondary'
                          : 'border-line-subtle'
                      "
                    ></span>
                    <span
                      class="truncate font-mono text-caption"
                      :class="r.kept ? 'text-fg-secondary' : 'text-fg-muted'"
                      >{{ r.i + 1 }}. {{ r.label }}</span
                    >
                  </button>
                </div>
                <!-- Preview: drop records in place, restore from a marker -->
                <div
                  v-else
                  class="flex flex-col max-h-40 overflow-auto rounded border border-line-subtle"
                  :data-testid="`records-preview-${a.index}`"
                >
                  <template v-for="row in previewRows(a.index)">
                    <button
                      v-if="!row.marker"
                      :key="`r${row.pos}`"
                      type="button"
                      class="flex items-center gap-2 px-2 py-0.5 text-left cursor-pointer hover:bg-surface-hover border-b border-line-subtle last:border-b-0"
                      :title="`${labelOf(a.index, row.pos)} — click to drop, Shift-click for a run`"
                      :data-testid="`records-rec-${a.index}-${row.pos}`"
                      @click="toggleRecord(a.index, row.pos, $event.shiftKey)"
                    >
                      <span
                        class="font-mono text-caption text-fg-muted shrink-0"
                        >{{ row.pos + 1 }}</span
                      >
                      <span
                        class="truncate font-mono text-caption text-fg-secondary"
                        >{{ labelOf(a.index, row.pos) }}</span
                      >
                    </button>
                    <button
                      v-else
                      :key="`d${row.from}`"
                      type="button"
                      class="px-2 py-0.5 text-left italic text-fg-muted cursor-pointer hover:text-fg-secondary border-b border-line-subtle last:border-b-0"
                      title="Dropped — click to bring these records back"
                      :data-testid="`records-drop-${a.index}-${row.from}`"
                      @click="restoreRun(a.index, row.from, row.to)"
                    >
                      [+{{ row.count }} record{{ row.count === 1 ? "" : "s" }}]
                    </button>
                  </template>
                </div>
              </template>
            </div>
          </div>
          <input
            v-model="filter"
            type="search"
            placeholder="Filter by name"
            class="px-2 py-1 rounded bg-surface-subtle border border-line-subtle"
            data-testid="parts-filter"
          />
          <div class="flex-1 min-h-0 overflow-auto flex flex-col gap-3 pr-1">
            <div
              v-for="group in groups"
              :key="group.title"
              class="flex flex-col gap-2"
            >
              <strong class="text-caption text-fg-muted">{{
                group.title
              }}</strong>
              <div
                v-for="item in group.items"
                :key="item.key"
                class="flex flex-col gap-1"
                :data-testid="`part-${item.key}`"
              >
                <span class="truncate font-mono" :title="item.label">{{
                  item.label
                }}</span>
                <Switch
                  :model-value="item.mode"
                  :label="item.label"
                  :options="MODES"
                  wide
                  testid="mode"
                  @update:model-value="setMode(item, $event)"
                />
              </div>
            </div>
            <span v-if="groups.length === 0">Nothing to choose.</span>
          </div>
          <button
            type="button"
            class="self-start underline cursor-pointer text-fg-muted"
            data-testid="reset"
            @click="choices = {}"
          >
            Reset to automatic
          </button>
        </div>
      </aside>

      <div class="flex-1 min-w-0 min-h-0 flex flex-col gap-2">
        <p
          v-for="note in notes"
          :key="note"
          class="text-fg-muted"
          data-testid="note"
        >
          <i class="fas fa-circle-info"></i> {{ note }}
        </p>
        <div
          class="flex-1 min-h-0 overflow-auto rounded border border-line-subtle bg-surface-subtle p-3"
        >
          <div v-if="image" class="relative mx-auto w-fit max-w-full">
            <!-- Handlers live on the image itself, so a right-click still
                 reaches its native "Copy image". The draft box and the resize
                 handles float above but let pointer events through. -->
            <img
              ref="previewImg"
              :src="image"
              :style="previewStyle"
              alt="Preview of the screenshot"
              class="block max-w-full"
              draggable="false"
              data-testid="shot-preview"
              @pointerdown="annPointerDown"
              @pointermove="annPointerMove"
              @pointerup="annPointerUp"
              @pointercancel="annPointerCancel"
              @lostpointercapture="annPointerCancel"
            />
            <div
              v-if="draft"
              class="absolute rounded border-solid pointer-events-none"
              :style="draftStyle"
              data-testid="ann-draft"
            ></div>
            <div
              v-if="textOutlineStyle"
              class="absolute rounded border border-dashed pointer-events-none"
              :style="textOutlineStyle"
              data-testid="ann-text-outline"
            ></div>
            <div
              v-for="dot in handleDots"
              :key="dot.h"
              class="absolute w-2.5 h-2.5 rounded border border-solid border-line-subtle bg-fg-secondary pointer-events-none"
              :style="{
                left: dot.left,
                top: dot.top,
                transform: 'translate(-50%, -50%)',
              }"
              :data-testid="`ann-handle-${dot.h}`"
            ></div>
          </div>
          <p v-else class="p-3" data-testid="shot-problem">
            {{ problem ?? "Preparing the image…" }}
          </p>
        </div>
      </div>
    </div>

    <div class="flex items-center gap-3 pt-3 border-t border-line-subtle">
      <span class="flex-1 text-caption text-fg-muted">
        Check the image for tokens and client data before you share it.
        <template v-if="!copyable">
          To copy it here, right-click the image and choose Copy image. The Copy
          button only works when Caido is opened on localhost or over HTTPS.
        </template>
      </span>
      <Button
        label="Copy"
        icon="fas fa-copy"
        size="small"
        severity="secondary"
        outlined
        :disabled="!copyable || !image"
        data-testid="shot-copy"
        @click="copy"
      />
      <Button
        label="Save"
        icon="fas fa-download"
        size="small"
        :disabled="!image"
        data-testid="shot-save"
        @click="save"
      />
    </div>

    <Teleport to="body">
      <div
        class="flex items-start gap-3"
        :class="{ 'flex-col': layout === 'stacked' }"
        :style="stageStyle"
        aria-hidden="true"
      >
        <span ref="fontProbe" class="font-mono text-body">0</span>
        <div
          v-for="part in panesData"
          :key="part.part"
          ref="panes"
          class="min-w-0 flex flex-col gap-2 p-3 rounded bg-surface-raised"
        >
          <strong>{{ part.title }}</strong>
          <div class="font-mono text-body">
            <div v-for="(row, r) in part.rows" :key="r" class="flex gap-3">
              <span
                v-if="numbers"
                class="shrink-0 text-right text-fg-muted"
                :style="part.gutter"
                >{{ row.number ?? "" }}</span><span
                class="whitespace-pre-wrap break-all"
                :style="textStyle"
                ><span
                  v-for="(piece, i) in row.pieces"
                  :key="i"
                  :class="{ 'text-fg-muted italic': piece.marker }"
                  :data-role="piece.marker ? undefined : piece.role"
                  >{{ piece.text }}</span
                ><template v-if="row.pieces.length === 0">&#32;</template></span
              >
            </div>
          </div>
          <span
            v-if="part.part === 'response' && responseInfo"
            class="self-end text-fg-muted text-caption"
            data-info
            >{{ responseInfo }}</span
          >
        </div>
      </div>
    </Teleport>
  </div>
</template>
