/**
 * Pane geometry for a screenshot. Kept free of the DOM (no `document`), so the
 * request/response sizing rule can be unit-tested in plain Node.
 */
export type Pane = { x: number; y: number; width: number; height: number };

/** The gap between panes, and the padding around them. */
export const GAP = 12;

/**
 * Even out the panes and lay them out in order, GAP apart. When `match` is on,
 * stacked panes all take the widest width and side-by-side panes all take the
 * tallest height, so the request and response are one size. Stacked panes run
 * downward (same x), side-by-side ones run across (same y).
 */
export function layoutPanes(
  sizes: { width: number; height: number }[],
  stacked: boolean,
  match: boolean,
): Pane[] {
  const widest = Math.max(...sizes.map((s) => s.width));
  const tallest = Math.max(...sizes.map((s) => s.height));
  const panes: Pane[] = [];
  let x = 0;
  let y = 0;
  for (const size of sizes) {
    const width = stacked && match ? widest : size.width;
    const height = !stacked && match ? tallest : size.height;
    panes.push({ x, y, width, height });
    if (stacked) y += height + GAP;
    else x += width + GAP;
  }
  return panes;
}
