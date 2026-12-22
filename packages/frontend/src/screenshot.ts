/**
 * Draws the request and response panes as an image. Everything happens in the
 * page: no request leaves Caido, and no library is needed.
 */
import { type Cell, type TableModel } from "./automateTable";
import { ROLES } from "./highlight";
import { GAP, layoutPanes, type Pane } from "./layout";

export type Scheme = "dark" | "light";
/** A rectangle the user drew, in image (CSS) pixels from the top-left. */
export type Rect = {
  kind: "box";
  x: number;
  y: number;
  w: number;
  h: number;
  /** A Caido colour token name, such as `fg-danger`; resolved when drawn. */
  colour: string;
  stroke: number;
  /** An optional short caption drawn on a chip at the box's top-left. */
  label?: string;
};
/** A standalone caption placed at a point, drawn as the same chip. */
export type TextLabel = {
  kind: "text";
  /** Top-left of the chip, in image (CSS) pixels, like a box. */
  x: number;
  y: number;
  colour: string;
  text: string;
};
export type Annotation = Rect | TextLabel;
export type Options = {
  scheme: Scheme;
  frame: boolean;
  annotations?: Annotation[];
};

// --- Selecting, moving and resizing a box (all in image pixels) ---
type XYWH = { x: number; y: number; w: number; h: number };

// --- Chip (box caption and standalone label) metrics, in image pixels ---
const CHIP_FONT_PX = 12;
const CHIP_PAD_X = 6;
const CHIP_HEIGHT = CHIP_FONT_PX + 8;
const CHIP_FONT = `600 ${CHIP_FONT_PX}px ui-sans-serif, system-ui, sans-serif`;
// Average glyph width of the chip font, for the no-canvas fallback below.
const CHIP_CHAR_W = CHIP_FONT_PX * 0.6;
/**
 * The painted chip width in image (CSS) pixels: the real measured text, so the
 * hit-box and the selection/draft outline match the chip `draw()` paints. Falls
 * back to a per-character estimate when there is no canvas (Node, tests). Empty
 * text has no width. `measure` is initialised below, before any call runs.
 */
export function labelWidth(text: string): number {
  const t = text.trim();
  if (t === "") return 0;
  if (measure) {
    measure.font = CHIP_FONT;
    return measure.measureText(t).width + CHIP_PAD_X * 2;
  }
  return t.length * CHIP_CHAR_W + CHIP_PAD_X * 2;
}
/**
 * The chip bounds of a text label, for hit-testing and the selection outline.
 * Width comes from `labelWidth`, so it tracks the drawn chip. Empty text has no
 * box.
 */
export function labelBox(l: { x: number; y: number; text: string }): XYWH {
  return { x: l.x, y: l.y, w: labelWidth(l.text), h: CHIP_HEIGHT };
}
/** The hit-box of any annotation: a box is itself, a text label is its chip. */
export function hitBox(a: Annotation): XYWH {
  return a.kind === "text" ? labelBox(a) : a;
}
/** The eight resize handles, named by the compass point they sit on. */
export const HANDLES = ["nw", "n", "ne", "e", "se", "s", "sw", "w"] as const;
export type Handle = (typeof HANDLES)[number];

/** Where a handle sits on a box. */
export function handlePoint(b: XYWH, h: Handle): { x: number; y: number } {
  return {
    x: h.includes("w") ? b.x : h.includes("e") ? b.x + b.w : b.x + b.w / 2,
    y: h.includes("n") ? b.y : h.includes("s") ? b.y + b.h : b.y + b.h / 2,
  };
}
/** The handle of `b` within `tol` of (x, y), or undefined. */
export function handleAt(
  b: XYWH,
  x: number,
  y: number,
  tol: number,
): Handle | undefined {
  return HANDLES.find((h) => {
    const p = handlePoint(b, h);
    return Math.abs(p.x - x) <= tol && Math.abs(p.y - y) <= tol;
  });
}
/** The topmost box containing (x, y), or -1. Later boxes are drawn on top. */
export function boxAt(boxes: XYWH[], x: number, y: number): number {
  for (let i = boxes.length - 1; i >= 0; i--) {
    const b = boxes[i];
    if (b && x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) return i;
  }
  return -1;
}
/** Resize by dragging `h` to (x, y); the opposite side stays, `min` is kept. */
export function resizeBox(
  b: XYWH,
  h: Handle,
  x: number,
  y: number,
  min: number,
): XYWH {
  let left = b.x;
  let right = b.x + b.w;
  let top = b.y;
  let bottom = b.y + b.h;
  if (h.includes("w")) left = Math.min(x, right - min);
  if (h.includes("e")) right = Math.max(x, left + min);
  if (h.includes("n")) top = Math.min(y, bottom - min);
  if (h.includes("s")) bottom = Math.max(y, top + min);
  return { x: left, y: top, w: right - left, h: bottom - top };
}
/** Move by (dx, dy), kept whole inside a `maxW` × `maxH` image. */
export function moveBox(
  b: XYWH,
  dx: number,
  dy: number,
  maxW: number,
  maxH: number,
): XYWH {
  return {
    x: Math.max(0, Math.min(b.x + dx, maxW - b.w)),
    y: Math.max(0, Math.min(b.y + dy, maxH - b.h)),
    w: b.w,
    h: b.h,
  };
}
/** The CSS cursor for a handle. */
export function handleCursor(h: Handle): string {
  if (h === "n" || h === "s") return "ns-resize";
  if (h === "e" || h === "w") return "ew-resize";
  return h === "nw" || h === "se" ? "nwse-resize" : "nesw-resize";
}
/** Match: panes of one size, the same height side by side, the same width stacked. */
export type CaptureOptions = { match: boolean };

type Run = {
  text: string;
  x: number;
  y: number;
  font: string;
  muted: boolean;
  /** A colour of Caido's HTTP editor, `--color-syntax-<role>`. */
  role?: string;
  /** A concrete colour (from `colourToken`), overriding muted/role/text. */
  color?: string;
};
/** What was on screen, including the text that needs scrolling. */
export type Snapshot = {
  width: number;
  height: number;
  radius: number;
  panes: Pane[];
  runs: Run[];
};

/** Browsers cannot draw endless images, and nobody could read them. */
const MAX_HEIGHT = 8000;
export const SCALE = 2;

const measure =
  typeof document === "undefined"
    ? null
    : document.createElement("canvas").getContext("2d");

export const caidoScheme = (): Scheme =>
  getComputedStyle(document.documentElement).colorScheme === "light"
    ? "light"
    : "dark";

const fontOf = (style: CSSStyleDeclaration) =>
  `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;

/** Distance from the top of a text box to the line the letters stand on. */
function ascentOf(font: string): number {
  if (!measure) return 0;
  measure.font = font;
  return Math.round(measure.measureText("x").fontBoundingBoxAscent);
}

/** One run for each piece of a text node that is on one line. */
function textRuns(node: Text, x: number, y: number): Run[] {
  const parent = node.parentElement;
  if (!parent) return [];
  const font = fontOf(getComputedStyle(parent));
  const ascent = ascentOf(font);
  const muted = parent.closest(".text-fg-muted") !== null;
  const role = parent.closest<HTMLElement>("[data-role]")?.dataset.role;
  const runs: Run[] = [];
  const range = document.createRange();
  let top: number | undefined;
  let at = 0;
  // Characters, not UTF-16 units: an emoji must not be split.
  for (const char of node.data) {
    const from = at;
    at += char.length;
    if (/[\r\n\t]/.test(char)) {
      top = undefined;
      continue;
    }
    range.setStart(node, from);
    range.setEnd(node, at);
    const rect = range.getBoundingClientRect();
    const run = runs[runs.length - 1];
    if (run && top !== undefined && Math.abs(rect.top - top) < 3) {
      run.text += char;
      run.x = Math.min(run.x, rect.left - x);
      continue;
    }
    // Trailing spaces at the end of a wrapped line have no box.
    if (rect.height === 0) continue;
    top = rect.top;
    runs.push({
      text: char,
      x: rect.left - x,
      y: rect.top - y + ascent,
      font,
      muted,
      ...(role === undefined ? {} : { role }),
    });
  }
  return runs;
}

function iconRun(icon: Element, x: number, y: number): Run | undefined {
  const style = getComputedStyle(icon, "::before");
  const text = /^"(.+)"/.exec(style.content)?.[1];
  if (text === undefined) return undefined;
  const font = fontOf(style);
  const rect = icon.getBoundingClientRect();
  if (!measure) return undefined;
  measure.font = font;
  const size = measure.measureText(text);
  const ascent = size.fontBoundingBoxAscent;
  const height = ascent + size.fontBoundingBoxDescent;
  return {
    text,
    x: rect.left - x,
    y: rect.top - y + (rect.height - height) / 2 + ascent,
    font,
    muted: false,
  };
}

/** Read the boxes on screen. Each one is a title, a `pre` and some notes. */
export function capture(
  elements: HTMLElement[],
  { match }: CaptureOptions = { match: true },
): Snapshot {
  const stacked =
    elements.length < 2 ||
    elements[0]?.getBoundingClientRect().left ===
      elements[1]?.getBoundingClientRect().left;

  const sizes = elements.map((element) => {
    const pre = element.querySelector("pre");
    const style = getComputedStyle(element);
    const box = element.getBoundingClientRect();
    const last = element.lastElementChild?.getBoundingClientRect();
    const overflow = pre ? pre.scrollHeight - pre.clientHeight : 0;
    return {
      width: box.width - (pre ? pre.offsetWidth - pre.clientWidth : 0),
      height:
        (last?.bottom ?? box.bottom) -
        box.top +
        overflow +
        parseFloat(style.paddingBottom),
      overflow,
      pre,
      box,
    };
  });
  const total = stacked
    ? sizes.reduce((sum, s) => sum + s.height + GAP, 0)
    : Math.max(...sizes.map((s) => s.height));
  if (total > MAX_HEIGHT) {
    throw new Error(
      "This is too long for one image. Turn on Trim or Focus, or show fewer lines",
    );
  }

  const panes = layoutPanes(sizes, stacked, match);
  const runs: Run[] = [];
  elements.forEach((element, i) => {
    const size = sizes[i];
    const pane = panes[i];
    if (!size || !pane) return;
    const { box, pre, overflow } = size;
    const originX = box.left - pane.x;
    const originY = box.top - pane.y;
    const scrolled = pre?.scrollTop ?? 0;
    // A self-end footer (the response size/time) is right-aligned to the pane's
    // natural width in the DOM. When `match` widens this pane, follow it to the
    // widened right edge, or the footer floats mid-pane. `widen` is 0 otherwise.
    const info = element.querySelector("[data-info]");
    const widen = pane.width - size.width;
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const node = walker.currentNode as Text;
      const inside = pre?.contains(node) === true;
      const after =
        pre !== null &&
        !inside &&
        (pre.compareDocumentPosition(node) &
          Node.DOCUMENT_POSITION_FOLLOWING) !==
          0;
      const shift = inside ? scrolled : after ? overflow : 0;
      if (node.data.trim() === "" && !inside) continue;
      const nudge = info?.contains(node) === true ? widen : 0;
      runs.push(...textRuns(node, originX - nudge, originY - shift));
    }
    for (const icon of Array.from(element.querySelectorAll("i"))) {
      const run = iconRun(icon, originX, originY - overflow);
      if (run) runs.push(run);
    }
  });

  const first = elements[0];
  return {
    width: Math.max(...panes.map((p) => p.x + p.width)),
    height: Math.max(...panes.map((p) => p.y + p.height)),
    radius: first ? parseFloat(getComputedStyle(first).borderRadius) || 0 : 0,
    panes,
    runs,
  };
}

/**
 * Caido defines each colour for both schemes, but the page only offers the one
 * in use. This finds the original definition, to get the other one. It is
 * `light-dark(a, b)`, or the two switches its build makes from that.
 */
function definitionOf(variable: string): string | undefined {
  const search = (rules: CSSRuleList): string | undefined => {
    let found: string | undefined;
    for (const rule of Array.from(rules)) {
      if (rule instanceof CSSStyleRule && /:root|:host/.test(rule.selectorText))
        found = rule.style.getPropertyValue(variable).trim() || found;
      else if (rule instanceof CSSGroupingRule)
        found = search(rule.cssRules) ?? found;
    }
    return found;
  };
  let found: string | undefined;
  for (const sheet of Array.from(document.styleSheets)) {
    try {
      found = search(sheet.cssRules) ?? found;
    } catch {
      // Style sheets from other sites cannot be read.
    }
  }
  return /light-dark\(|--lightningcss-/.test(found ?? "") ? found : undefined;
}

/**
 * One Caido semantic colour (`--color-<name>`) resolved to a concrete value
 * for a scheme, even the one not on screen. Concrete, so a drawn box keeps its
 * colour in the exported image. Same probe technique as `palette()`.
 */
export function colourToken(
  name: string,
  scheme: Scheme,
  fallback = "CanvasText",
): string {
  const light = scheme === "light";
  const probe = document.createElement("span");
  document.body.append(probe);
  probe.style.cssText = `--lightningcss-light: ${light ? "initial" : ""}; --lightningcss-dark: ${light ? "" : "initial"}; color-scheme: ${scheme}`;
  const variable = `--color-${name}`;
  // The fallback keeps a box visible if Caido ever drops the token: a missing
  // custom property would otherwise inherit the page's text colour.
  probe.style.color =
    scheme === caidoScheme()
      ? `var(${variable}, ${fallback})`
      : (definitionOf(variable) ?? `var(${variable}, ${fallback})`);
  const colour = getComputedStyle(probe).color;
  probe.remove();
  return colour;
}

/** Caido's own colours for a scheme, even if the other one is on screen. */
function palette(scheme: Scheme) {
  const light = scheme === "light";
  const probe = document.createElement("span");
  document.body.append(probe);
  const read = (value: string) => {
    // "initial" turns a switch on, and an empty value turns it off.
    probe.style.cssText = `--lightningcss-light: ${light ? "initial" : ""}; --lightningcss-dark: ${light ? "" : "initial"}; color-scheme: ${scheme}; color: ${value}`;
    return getComputedStyle(probe).color;
  };
  /** The fallback keeps light images readable if Caido changes its colours. */
  const token = (name: string, fallback = "CanvasText") => {
    const variable = `--color-${name}`;
    if (scheme === caidoScheme()) return read(`var(${variable})`);
    const other = definitionOf(variable);
    return read(other ?? (light ? fallback : `var(${variable})`));
  };
  const colors = {
    // Light images are for printing: white boxes with an outline save ink.
    paper: read("Canvas"),
    window: light ? read("Canvas") : token("surface-page"),
    pane: light ? read("Canvas") : token("surface-raised"),
    line: light ? token("line-default", "GrayText") : undefined,
    text: token(light ? "fg-strong" : "fg-default"),
    muted: token("fg-muted", "GrayText"),
    dots: ["fg-danger", "fg-warn", "fg-success"].map((name) =>
      token(name, "GrayText"),
    ),
    syntax: new Map<string, string>(),
  };
  // The fallback is the text colour: a missing colour must not hide text.
  for (const role of ROLES)
    colors.syntax.set(role, token(`syntax-${role}`, colors.text));
  probe.remove();
  return colors;
}

/** A bold variant of a `fontOf` string (weight is its second token). */
function boldOf(font: string): string {
  const parts = font.split(" ");
  if (parts.length >= 2) parts[1] = "700";
  return parts.join(" ");
}

/**
 * Lay a table model out as a Snapshot of positioned monospace runs: one pane
 * box, a bold title, a muted header, the rows and a muted summary. Columns are
 * as wide as their widest value (in characters), so they shrink to fit.
 */
export function tableSnapshot(
  model: TableModel,
  opts: { font: string; scheme: Scheme; colours: boolean; title?: string },
): Snapshot {
  if (!measure) throw new Error("The browser could not measure text");
  measure.font = opts.font;
  const charW = measure.measureText("0").width;
  const metrics = measure.measureText("Mg");
  const ascent = metrics.fontBoundingBoxAscent;
  const lineH = ascent + metrics.fontBoundingBoxDescent;
  const step = Math.round(lineH * 1.55);
  const padX = Math.round(charW * 1.6);
  const padY = Math.round(lineH * 0.7);
  const gap = Math.round(charW * 2);
  const bold = boldOf(opts.font);

  const colLeft: number[] = [];
  let x = padX;
  for (const w of model.widths) {
    colLeft.push(x);
    x += w * charW + gap;
  }
  let tableW = model.widths.length > 0 ? x - gap + padX : padX * 2;
  // A long summary must not run past the edge of a narrow table.
  if (model.summary !== undefined) {
    const summaryW = measure.measureText(model.summary).width + padX * 2;
    if (summaryW > tableW) tableW = summaryW;
  }

  const runs: Run[] = [];
  let line = 0;
  const baseline = () => padY + ascent + line * step;

  if (opts.title !== undefined) {
    runs.push({
      text: opts.title,
      x: padX,
      y: baseline(),
      font: bold,
      muted: false,
    });
    line++;
  }
  model.headers.forEach((h, i) => {
    runs.push({
      text: h,
      x: colLeft[i] ?? padX,
      y: baseline(),
      font: opts.font,
      muted: true,
    });
  });
  line++;
  for (const cells of model.rows) {
    const y = baseline();
    cells.forEach((cell: Cell, i) => {
      const left = colLeft[i] ?? padX;
      const colW = (model.widths[i] ?? 0) * charW;
      const color =
        cell.token !== undefined && opts.colours
          ? colourToken(cell.token, opts.scheme)
          : undefined;
      if (cell.align === "right") {
        runs.push({
          text: cell.text,
          x: left + colW - cell.text.length * charW,
          y,
          font: opts.font,
          muted: false,
          ...(color === undefined ? {} : { color }),
        });
      } else {
        runs.push({
          text: cell.text,
          x: left,
          y,
          font: opts.font,
          muted: false,
          ...(color === undefined ? {} : { color }),
        });
        if (cell.marker !== undefined)
          runs.push({
            text: cell.marker,
            x: left + cell.text.length * charW,
            y,
            font: opts.font,
            muted: true,
          });
      }
    });
    line++;
  }
  if (model.summary !== undefined) {
    const w = measure.measureText(model.summary).width;
    runs.push({
      text: model.summary,
      x: Math.max(padX, tableW - padX - w),
      y: baseline(),
      font: opts.font,
      muted: true,
    });
    line++;
  }

  const tableH = padY * 2 + line * step - Math.round(step - lineH);
  if (tableH > MAX_HEIGHT)
    throw new Error(
      "This is too many rows for one image. Show a smaller range",
    );
  return {
    width: tableW,
    height: tableH,
    radius: 8,
    panes: [{ x: 0, y: 0, width: tableW, height: tableH }],
    runs,
  };
}

export function draw(
  snapshot: Snapshot,
  { scheme, frame, annotations }: Options,
): HTMLCanvasElement {
  const colors = palette(scheme);
  const margin = frame ? 32 : 0;
  const bar = frame ? 24 : 0;
  const width = snapshot.width + 2 * GAP;
  const height = snapshot.height + 2 * GAP + bar;

  const canvas = document.createElement("canvas");
  // Floor, not ceil: the fills run to the exact scaled size, so a canvas even
  // one device pixel larger would leave a transparent strip on the right and
  // bottom edges — invisible when saved as a PNG, but flattened to black when
  // the image is pasted from the clipboard without an alpha channel.
  canvas.width = Math.floor((width + 2 * margin) * SCALE);
  canvas.height = Math.floor((height + 2 * margin) * SCALE);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("The browser could not create an image");
  ctx.scale(SCALE, SCALE);

  // White margins, whatever the scheme: that is the colour of a report.
  ctx.fillStyle = scheme === "light" ? colors.paper : palette("light").paper;
  ctx.fillRect(0, 0, width + 2 * margin, height + 2 * margin);

  const box = (
    x: number,
    y: number,
    w: number,
    h: number,
    radius: number,
    fill: string,
  ) => {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, radius);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.shadowColor = "transparent";
    if (colors.line === undefined) return;
    ctx.strokeStyle = colors.line;
    ctx.lineWidth = 1;
    ctx.stroke();
  };

  ctx.translate(margin, margin);
  if (frame) {
    if (scheme === "dark") {
      // The shadow ignores the scale, so it is given in real pixels.
      ctx.shadowColor = colors.muted;
      ctx.shadowBlur = 12 * SCALE;
      ctx.shadowOffsetY = 4 * SCALE;
    }
    box(0, 0, width, height, 10, colors.window);
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    colors.dots.forEach((color, i) => {
      ctx.beginPath();
      ctx.arc(GAP + 8 + i * 20, GAP + 7, 6, 0, 2 * Math.PI);
      ctx.fillStyle = color;
      ctx.fill();
    });
  } else {
    ctx.fillStyle = colors.window;
    ctx.fillRect(0, 0, width, height);
  }

  ctx.translate(GAP, GAP + bar);
  for (const pane of snapshot.panes)
    box(pane.x, pane.y, pane.width, pane.height, snapshot.radius, colors.pane);
  ctx.textBaseline = "alphabetic";
  for (const run of snapshot.runs) {
    ctx.font = run.font;
    ctx.fillStyle =
      run.color ??
      (run.muted
        ? colors.muted
        : ((run.role === undefined ? undefined : colors.syntax.get(run.role)) ??
          colors.text));
    ctx.fillText(run.text, run.x, run.y);
  }

  // Accent fill, text in the scheme's base colour (dark on a dark theme, light
  // on a light one): reads either way, and uses no raw colour. Width is the
  // real measured text, so the on-image chip fits its caption exactly.
  const drawChip = (x: number, y: number, text: string, fill: string) => {
    ctx.font = CHIP_FONT;
    ctx.textBaseline = "middle";
    const chipW = labelWidth(text);
    ctx.beginPath();
    ctx.roundRect(x, y, chipW, CHIP_HEIGHT, 3);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.fillStyle = colors.paper;
    ctx.fillText(text, x + CHIP_PAD_X, y + CHIP_HEIGHT / 2 + 0.5);
  };

  // Annotations are in image (CSS) pixels from the top-left, so paint them in
  // the plain scaled space, over everything, baked into the PNG.
  if (annotations && annotations.length > 0) {
    ctx.setTransform(SCALE, 0, 0, SCALE, 0, 0);
    for (const a of annotations) {
      const colour = colourToken(a.colour, scheme);
      if (a.kind === "text") {
        const text = a.text.trim();
        if (text !== "") drawChip(a.x, a.y, text, colour); // empty draws nothing
        continue;
      }
      ctx.beginPath();
      ctx.roundRect(a.x, a.y, a.w, a.h, 3);
      ctx.lineWidth = a.stroke;
      ctx.strokeStyle = colour;
      ctx.stroke();
      const label = a.label?.trim();
      if (label !== undefined && label !== "") {
        // Above the box, or just inside its top when there is no room above.
        const ly = a.y - CHIP_HEIGHT - 2 < 0 ? a.y + 2 : a.y - CHIP_HEIGHT - 2;
        drawChip(a.x, ly, label, colour);
      }
    }
  }
  return canvas;
}

/** The bytes of an image made with `toDataURL`. */
export const pngBlob = (dataUrl: string) =>
  new Blob(
    [
      Uint8Array.from(atob(dataUrl.slice(dataUrl.indexOf(",") + 1)), (c) =>
        c.charCodeAt(0),
      ),
    ],
    { type: "image/png" },
  );

/** Browsers only allow copying images on localhost and over HTTPS. */
export const canCopyImages = () =>
  isSecureContext && typeof ClipboardItem !== "undefined";
