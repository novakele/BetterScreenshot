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
  frame?: boolean;
  /** The Image section of the settings is open. */
  imageOpen?: boolean;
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
const imageOpen = ref(stored.imageOpen ?? false);
// Always starts like Caido, so a choice made for one report is not kept.
const scheme = ref<Scheme>(caidoScheme());
const choosing = ref(false);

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
    frame,
    imageOpen,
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
      frame: frame.value,
      imageOpen: imageOpen.value,
    } satisfies Stored),
);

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
  [rendered, layout, match, columns, numbers, colours, scheme, frame],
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
        </div>
      </div>
    </Teleport>
  </div>
</template>
