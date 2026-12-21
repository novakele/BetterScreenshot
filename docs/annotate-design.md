# Annotate: draw rectangles on a screenshot

Goal: let the user draw a rectangle on the preview to put something in
evidence. Baked into the same PNG, so Copy and Save already include it.

Mockup: Claude artifact "BetterScreenshot — Annotate mockup".

## Feasibility — yes, and it fits the existing flow

`draw()` in `screenshot.ts` already returns one `<canvas>`; the preview is
`canvas.toDataURL()` shown at `canvas.width / SCALE` CSS px. Annotations are
just more shapes painted on that canvas, after the panes. Nothing about
Copy/Save changes — they read the same canvas.

## Smallest shape of the change

- **State**: one `annotations = ref<Rect[]>([])`, each rect in image (canvas)
  coordinates: `{ x, y, w, h, color, stroke }`. Transient — not a Part, not a
  profile, not persisted (a box belongs to one screenshot).
- **Draw**: at the end of `draw()`, after the runs loop, stroke each rect
  (`ctx.strokeRect` + faint fill). Pass `annotations` into `draw()`'s options.
  Already inside the `ctx.scale(SCALE, SCALE)` space, so coordinates are in
  CSS/image px — no scale math in the paint step.
- **Input**: a transparent overlay `<div>` over the preview `<img>`, pointer
  events draw a draft rect; map screen→image px with
  `(clientX - rect.left) / (img.clientWidth / imageWidthCss)`. The preview is
  already `canvas.width / SCALE` wide, so `imageWidthCss === img.clientWidth`
  normally and the factor is ~1; keep the division for zoom/responsive safety.
- **UI**: an "Annotate" section (colour swatches, line width, Undo, Clear).
  See the mockup for layout.
- `redraw()` already re-runs `draw()` on a watch; add `annotations` to its
  deps so a new box repaints.

## Deliberately skipped (until asked)

- Arrow / text / blur tools — rectangle only, as requested. (Mockup greys them
  as "soon".)
- Moving/resizing a placed box — draw, Undo, Clear is enough to start. Handles
  can come later.
- Persistence across screenshots — a box is per-image.

## Settled

- Rectangle only (no arrow/text), no move/resize of a placed box, not
  persisted. Colour + line width kept (they fit the mockup).
- Coordinates live in image px, so a reflow moves a box off its target. A
  watch clears annotations automatically when the image reflows (layout,
  Parts, trim, line numbers, frame). Colours and scheme only repaint — they
  leave boxes in place, and a box follows the scheme because its colour is a
  Caido token resolved by `colourToken()`, not a literal.
