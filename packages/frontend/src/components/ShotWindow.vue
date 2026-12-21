<script setup lang="ts">
import Button from "primevue/button";
import type { Exchange } from "shared";
import { computed, nextTick, ref, useTemplateRef, watch } from "vue";

import Switch from "./Switch.vue";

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
  newId,
  parseProfileFile,
  type Profile,
  type ProfileSettings,
  serializeProfiles,
  uniqueName,
} from "@/profiles";
import {
  caidoScheme,
  canCopyImages,
  capture,
  draw,
  pngBlob,
  SCALE,
  type Scheme,
} from "@/screenshot";
import type { FrontendSDK } from "@/types";

const { sdk, exchange, notes } = defineProps<{
  sdk: FrontendSDK;
  exchange: Exchange;
  notes: string[];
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
  /** Show the stored response size in bytes under the response pane title. */
  showSize?: boolean;
  /** Show the response round-trip time under the response pane title. */
  showTime?: boolean;
  frame?: boolean;
  /** The Image section of the settings is open. */
  imageOpen?: boolean;
  /** Saved presets of the settings above; read defensively. */
  profiles?: unknown;
  activeProfileId?: string;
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
const showSize = ref(stored.showSize ?? false);
const showTime = ref(stored.showTime ?? false);
const imageOpen = ref(stored.imageOpen ?? false);
// Always starts like Caido, so a choice made for one report is not kept.
const scheme = ref<Scheme>(caidoScheme());
const choosing = ref(false);
const profiles = ref<Profile[]>(coerceProfiles(stored.profiles));
// Reuse the profile the user last selected only if it still exists; otherwise
// start with none selected so the dropdown shows the placeholder and the first
// profile stays pickable (a native select can't re-fire change on the option it
// already shows).
const restoredId = stored.activeProfileId ?? "";
const activeProfileId = ref(
  profiles.value.some((p) => p.id === restoredId) ? restoredId : "",
);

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
    showSize,
    showTime,
    frame,
    imageOpen,
    profiles,
    activeProfileId,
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
      showSize: showSize.value,
      showTime: showTime.value,
      frame: frame.value,
      imageOpen: imageOpen.value,
      profiles: profiles.value,
      activeProfileId: activeProfileId.value,
    } satisfies Stored),
);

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
});
const applyProfile = (id: string) => {
  const profile = profiles.value.find((p) => p.id === id);
  if (!profile) {
    // The placeholder ("") or a stale id: nothing to apply, just deselect.
    activeProfileId.value = "";
    return;
  }
  const s = profile.settings;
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
  activeProfileId.value = id;
};
const onSelect = (event: Event) => {
  applyProfile((event.target as HTMLSelectElement).value);
};
const activeProfile = computed(() =>
  profiles.value.find((p) => p.id === activeProfileId.value),
);
// The selected profile stays selected while the user tweaks; `modified` reports
// when the shown settings have diverged from it, so the dropdown never lies and
// Update can save them back into the profile.
const modified = computed(() => {
  const saved = activeProfile.value?.settings;
  if (!saved) return false;
  const now = currentSettings();
  return (Object.keys(now) as (keyof ProfileSettings)[]).some(
    (k) => now[k] !== saved[k],
  );
});
const updateProfile = () => {
  const id = activeProfileId.value;
  profiles.value = profiles.value.map((p) =>
    p.id === id ? { ...p, settings: currentSettings() } : p,
  );
};

const naming = ref<"new" | "rename">();
const draftName = ref("");
const startNew = () => {
  draftName.value = "";
  naming.value = "new";
};
const startRename = () => {
  draftName.value =
    profiles.value.find((p) => p.id === activeProfileId.value)?.name ?? "";
  naming.value = "rename";
};
const saveName = () => {
  const typed = draftName.value;
  if (naming.value === "new") {
    const id = newId();
    profiles.value = [
      ...profiles.value,
      {
        id,
        name: uniqueName(typed, profiles.value),
        settings: currentSettings(),
      },
    ];
    activeProfileId.value = id;
  } else if (naming.value === "rename") {
    const id = activeProfileId.value;
    profiles.value = profiles.value.map((p) =>
      p.id === id
        ? {
            ...p,
            name: uniqueName(
              typed,
              profiles.value.filter((o) => o.id !== id),
            ),
          }
        : p,
    );
  }
  naming.value = undefined;
};
const removeProfile = () => {
  profiles.value = profiles.value.filter((p) => p.id !== activeProfileId.value);
  activeProfileId.value = "";
};
const exportProfiles = () => {
  if (profiles.value.length === 0) return;
  const link = document.createElement("a");
  link.href = `data:application/json;charset=utf-8,${encodeURIComponent(
    serializeProfiles(profiles.value),
  )}`;
  link.download = "betterscreenshot-profiles.json";
  document.body.append(link);
  link.click();
  link.remove();
};
const importFile = useTemplateRef<HTMLInputElement>("importFile");
const importProfiles = () => {
  importFile.value?.click();
};
// Caps at the import trust boundary: a profiles file holds only display settings,
// so a large one is either a mistake or hostile. Without them a crafted file would
// bloat sdk.storage and reload on every open.
const MAX_IMPORT_BYTES = 1_000_000;
const MAX_PROFILES = 200;
const onImport = async (event: Event) => {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = "";
  if (!file) return;
  if (file.size > MAX_IMPORT_BYTES) {
    sdk.window.showToast("That file is too large to be a profiles file.", {
      variant: "error",
    });
    return;
  }
  try {
    const incoming = parseProfileFile(await file.text());
    if (profiles.value.length + incoming.length > MAX_PROFILES) {
      sdk.window.showToast(`Too many profiles (${MAX_PROFILES} at most).`, {
        variant: "error",
      });
      return;
    }
    let merged = profiles.value;
    for (const p of incoming)
      merged = [
        ...merged,
        { id: newId(), name: uniqueName(p.name, merged), settings: p.settings },
      ];
    profiles.value = merged;
    sdk.window.showToast(
      `Imported ${incoming.length} profile${incoming.length === 1 ? "" : "s"}`,
      { variant: "success", duration: 1500 },
    );
  } catch {
    sdk.window.showToast(
      "Could not import the file. Is it a BetterScreenshot profiles file?",
      { variant: "error" },
    );
  }
};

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
      result: render(exchange.request, "request", {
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

const panes = useTemplateRef<HTMLElement[]>("panes");
const image = ref<string>();
/** The image's size on screen: one image pixel per two screen pixels. */
const imageStyle = ref<{ width: string }>();
const problem = ref<string>();
let drawing = 0;
const redraw = async () => {
  const turn = ++drawing;
  await nextTick();
  await document.fonts.ready;
  if (turn !== drawing || !panes.value) return;
  try {
    const options = { scheme: scheme.value, frame: frame.value };
    const capturing = { match: match.value };
    // Vue does not keep refs from a v-for in list order: use the page order.
    const ordered = [...panes.value].sort((a, b) =>
      a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1,
    );
    const canvas = draw(capture(ordered, capturing), options);
    image.value = canvas.toDataURL("image/png");
    imageStyle.value = { width: `${canvas.width / SCALE}px` };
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
  ],
  redraw,
  {
    immediate: true,
    deep: true,
  },
);

const name = computed(() => {
  const method = /^\S+/.exec(exchange.request.head)?.[0] ?? "request";
  const time = new Date().toLocaleString("sv").replace(/\D/g, "-");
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
              class="px-2 py-1 rounded bg-surface-subtle border border-line-subtle"
              :value="activeProfileId"
              :disabled="naming !== undefined || profiles.length === 0"
              title="Apply a saved set of settings"
              data-testid="profile-select"
              @change="onSelect"
            >
              <option value="">
                {{
                  profiles.length === 0 ? "No profiles yet" : "Apply a profile…"
                }}
              </option>
              <option v-for="p in profiles" :key="p.id" :value="p.id">
                {{ p.name }}
              </option>
            </select>
            <span
              v-if="modified && naming === undefined"
              class="text-caption text-fg-muted"
              data-testid="profile-modified"
              >Unsaved changes — Update to save them.</span
            >
            <div v-if="naming !== undefined" class="flex items-center gap-2">
              <input
                v-model="draftName"
                type="text"
                placeholder="Profile name"
                class="flex-1 min-w-0 px-2 py-0.5 rounded bg-surface-subtle border border-line-subtle"
                title="A name for this profile"
                data-testid="profile-name"
                @keyup.enter="saveName"
              />
              <Button
                label="Save"
                size="small"
                data-testid="profile-save"
                @click="saveName"
              />
              <Button
                label="Cancel"
                size="small"
                severity="secondary"
                outlined
                data-testid="profile-cancel"
                @click="naming = undefined"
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
                @click="startNew"
              />
              <Button
                label="Update"
                size="small"
                severity="secondary"
                outlined
                :disabled="!modified"
                title="Save the current settings into the selected profile"
                data-testid="profile-update"
                @click="updateProfile"
              />
              <Button
                label="Rename"
                size="small"
                severity="secondary"
                outlined
                :disabled="!activeProfileId"
                title="Rename the selected profile"
                data-testid="profile-rename"
                @click="startRename"
              />
              <Button
                label="Delete"
                size="small"
                severity="secondary"
                outlined
                :disabled="!activeProfileId"
                title="Delete the selected profile"
                data-testid="profile-delete"
                @click="removeProfile"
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
                @click="importProfiles"
              />
              <Button
                label="Export"
                icon="fas fa-download"
                size="small"
                severity="secondary"
                outlined
                :disabled="profiles.length === 0"
                title="Save all profiles to a file"
                data-testid="profile-export"
                @click="exportProfiles"
              />
              <input
                ref="importFile"
                type="file"
                accept="application/json,.json"
                class="hidden"
                data-testid="profile-import-file"
                @change="onImport"
              />
            </div>
          </section>

          <section class="flex flex-col gap-2">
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
          </section>

          <section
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

          <section class="flex flex-col gap-2">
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
              <div class="flex items-center justify-between gap-2">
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
          <img
            v-if="image"
            :src="image"
            :style="imageStyle"
            alt="Preview of the screenshot"
            class="block max-w-full mx-auto"
            data-testid="shot-preview"
          />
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
            >{{ responseInfo }}</span
          >
        </div>
      </div>
    </Teleport>
  </div>
</template>
