<script setup lang="ts">
import Button from "primevue/button";
import type { Exchange } from "shared";
import { computed, nextTick, ref, useTemplateRef, watch } from "vue";

import { type Choices, type Part, render, type Rendered } from "@/focus";
import {
  caidoScheme,
  canCopyImages,
  capture,
  draw,
  pngBlob,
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
  focus?: boolean;
  choices?: Choices;
  /** 0 means no wrapping. */
  columns?: number;
  trim?: boolean;
  lines?: number;
  frame?: boolean;
};
const stored = (sdk.storage.get() ?? {}) as Stored;

const show = ref<Show>(stored.show ?? "both");
const layout = ref<Layout>(stored.layout ?? "stacked");
const focused = ref(stored.focus ?? true);
const choices = ref<Choices>({ ...stored.choices });
const columns = ref(stored.columns ?? 120);
const trim = ref(stored.trim ?? true);
const lines = ref(stored.lines ?? 30);
const frame = ref(stored.frame ?? true);
// Always starts like Caido, so a choice made for one report is not kept.
const scheme = ref<Scheme>(caidoScheme());
const choosing = ref(false);

watch([show, layout, focused, choices, columns, trim, lines, frame], () =>
  sdk.storage.set({
    show: show.value,
    layout: layout.value,
    focus: focused.value,
    choices: { ...choices.value },
    columns: columns.value,
    trim: trim.value,
    lines: lines.value,
    frame: frame.value,
  } satisfies Stored),
);

const SHOWS = [
  { id: "both", label: "Both" },
  { id: "request", label: "Request" },
  { id: "response", label: "Response" },
] as const;
const LAYOUTS = [
  { id: "stacked", label: "Stacked", icon: "fas fa-bars" },
  { id: "side", label: "Side by side", icon: "fas fa-table-columns" },
] as const;
const SCHEMES = [
  { id: "dark", label: "Dark", icon: "fas fa-moon" },
  { id: "light", label: "Light", icon: "fas fa-sun" },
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
      result: render(exchange.request, "request", options),
    });
  if (show.value !== "request" && exchange.response)
    parts.push({
      part: "response",
      title: "Response",
      result: render(exchange.response, "response", options),
    });
  return parts;
});
const toggle = (key: string, shown: boolean, automatic: boolean) => {
  const { [key]: _, ...others } = choices.value;
  // Only remember what differs from the automatic choice.
  choices.value = !shown === automatic ? others : { ...others, [key]: !shown };
};

/** Half a column more, so that rounding never wraps one character early. */
const limit = computed(() =>
  columns.value === 0 ? undefined : `calc(${columns.value + 0.5}ch)`,
);
const textStyle = computed(() =>
  layout.value === "side" || limit.value === undefined
    ? { width: "fit-content", maxWidth: limit.value }
    : { width: limit.value },
);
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

const panes = useTemplateRef<HTMLElement[]>("panes");
const image = ref<string>();
const problem = ref<string>();
let drawing = 0;
const redraw = async () => {
  const turn = ++drawing;
  await nextTick();
  await document.fonts.ready;
  if (turn !== drawing || !panes.value) return;
  try {
    const options = { scheme: scheme.value, frame: frame.value };
    image.value = draw(capture(panes.value), options).toDataURL("image/png");
    problem.value = undefined;
  } catch (err) {
    image.value = undefined;
    problem.value = err instanceof Error ? err.message : String(err);
  }
};
watch([rendered, layout, columns, scheme, frame], redraw, {
  immediate: true,
  deep: true,
});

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

const toggleClass = (on: boolean) =>
  on ? "bg-surface-selected text-fg-secondary" : "hover:bg-surface-hover";
</script>

<template>
  <div
    class="w-240 max-w-full p-1 flex flex-col gap-3"
    data-testid="shot-window"
  >
    <div class="flex flex-wrap items-center gap-x-3 gap-y-2">
      <div class="flex gap-1" role="group" aria-label="Show">
        <button
          v-for="option in SHOWS"
          :key="option.id"
          type="button"
          class="px-2 py-1 rounded cursor-pointer disabled:opacity-50 disabled:cursor-default"
          :class="toggleClass(show === option.id)"
          :aria-pressed="show === option.id"
          :disabled="option.id !== 'request' && !exchange.response"
          :data-testid="`show-${option.id}`"
          @click="show = option.id"
        >
          {{ option.label }}
        </button>
      </div>
      <div class="flex gap-1" role="group" aria-label="Layout">
        <button
          v-for="option in LAYOUTS"
          :key="option.id"
          type="button"
          class="px-2 py-1 rounded cursor-pointer"
          :class="toggleClass(layout === option.id)"
          :aria-pressed="layout === option.id"
          :data-testid="`layout-${option.id}`"
          @click="layout = option.id"
        >
          <i :class="option.icon"></i> {{ option.label }}
        </button>
      </div>
      <button
        type="button"
        class="px-2 py-1 rounded cursor-pointer"
        :class="toggleClass(focused)"
        :aria-pressed="focused"
        title="Hide the headers, cookies and long values a finding rarely needs"
        data-testid="focus"
        @click="focused = !focused"
      >
        <i class="fas fa-filter"></i> Focus
      </button>
      <button
        v-if="focused"
        type="button"
        class="px-2 py-1 rounded cursor-pointer"
        :class="toggleClass(choosing)"
        :aria-expanded="choosing"
        data-testid="headers"
        @click="choosing = !choosing"
      >
        <i class="fas fa-list-check"></i> Headers
      </button>
      <label
        class="flex items-center gap-1"
        title="Wrap the text after this many characters. Empty: no wrapping"
      >
        Columns
        <input
          type="number"
          min="20"
          max="1000"
          placeholder="none"
          class="w-16 px-2 py-1 rounded bg-surface-subtle border border-line-subtle"
          :value="columns === 0 ? '' : columns"
          data-testid="columns"
          @change="columns = number($event, 20, 1000)"
        />
      </label>
      <label
        class="flex items-center gap-1"
        title="Keep only the first lines of the response body"
      >
        <input v-model="trim" type="checkbox" data-testid="trim" />
        Trim response to
        <input
          type="number"
          min="1"
          max="10000"
          class="w-16 px-2 py-1 rounded bg-surface-subtle border border-line-subtle"
          :value="lines"
          :disabled="!trim"
          data-testid="lines"
          @change="lines = number($event, 1, 10000) || 30"
        />
        lines
      </label>
    </div>

    <div
      v-if="focused && choosing"
      class="p-2 rounded bg-surface-raised flex flex-col gap-2"
      data-testid="header-choices"
    >
      <span class="text-fg-muted">
        Headers and cookies to show. Your choices also apply to other requests.
        <button
          type="button"
          class="underline cursor-pointer"
          data-testid="reset"
          @click="choices = {}"
        >
          Reset
        </button>
      </span>
      <div
        v-for="part in rendered"
        :key="part.part"
        class="flex flex-wrap gap-x-4 gap-y-1 max-h-32 overflow-auto"
      >
        <strong class="w-20">{{ part.title }}</strong>
        <label
          v-for="choice in part.result.choices"
          :key="choice.key"
          class="flex items-center gap-1 cursor-pointer font-mono"
        >
          <input
            type="checkbox"
            :checked="choice.shown"
            @change="toggle(choice.key, choice.shown, choice.automatic)"
          />
          {{ choice.label }}
        </label>
        <span v-if="part.result.choices.length === 0">No headers.</span>
      </div>
    </div>

    <div class="flex flex-wrap items-center gap-3">
      <div class="flex gap-1" role="group" aria-label="Colours">
        <button
          v-for="option in SCHEMES"
          :key="option.id"
          type="button"
          class="px-2 py-1 rounded cursor-pointer"
          :class="toggleClass(scheme === option.id)"
          :aria-pressed="scheme === option.id"
          :data-testid="`shot-${option.id}`"
          @click="scheme = option.id"
        >
          <i :class="option.icon"></i> {{ option.label }}
        </button>
      </div>
      <label class="flex items-center gap-1 cursor-pointer">
        <input v-model="frame" type="checkbox" data-testid="shot-frame" />
        Frame
      </label>
      <span class="flex-1"></span>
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

    <p
      v-for="note in notes"
      :key="note"
      class="text-fg-muted"
      data-testid="note"
    >
      <i class="fas fa-circle-info"></i> {{ note }}
    </p>

    <div class="max-h-120 overflow-auto rounded border border-line-subtle">
      <img
        v-if="image"
        :src="image"
        alt="Preview of the screenshot"
        class="block w-full"
        data-testid="shot-preview"
      />
      <p v-else class="p-3" data-testid="shot-problem">
        {{ problem ?? "Preparing the image…" }}
      </p>
    </div>
    <span class="text-caption text-fg-muted">
      Check the image for tokens and client data before you share it.
      <template v-if="!copyable">
        To copy it here, right-click the image and choose Copy image. The Copy
        button only works when Caido is opened on localhost or over HTTPS.
      </template>
    </span>

    <Teleport to="body">
      <div
        class="flex items-start gap-3"
        :class="{ 'flex-col': layout === 'stacked' }"
        :style="stageStyle"
        aria-hidden="true"
      >
        <div
          v-for="part in rendered"
          :key="part.part"
          ref="panes"
          class="min-w-0 flex flex-col gap-2 p-3 rounded bg-surface-raised"
          :class="{ 'self-stretch': layout === 'stacked' && columns === 0 }"
        >
          <strong>{{ part.title }}</strong>
          <pre
            class="font-mono text-body whitespace-pre-wrap break-all"
            :style="textStyle"
          ><span
              v-for="(piece, i) in part.result.pieces"
              :key="i"
              :class="{ 'text-fg-muted italic': piece.marker }"
            >{{ piece.text }}</span></pre>
        </div>
      </div>
    </Teleport>
  </div>
</template>
