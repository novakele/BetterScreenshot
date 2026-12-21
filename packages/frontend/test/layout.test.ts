import { describe, expect, it } from "vitest";

import { layoutPanes } from "../src/layout";

// GAP between panes is 12px.
describe("layoutPanes (request/response matching)", () => {
  const req = { width: 300, height: 100 };
  const res = { width: 500, height: 400 };

  it("stacked: both panes take the widest width, laid out downward", () => {
    const panes = layoutPanes([req, res], true, true);
    expect(panes.map((p) => p.width)).toEqual([500, 500]);
    expect(panes[0]).toMatchObject({ x: 0, y: 0, height: 100 });
    // Second pane keeps its own height, one gap below, same left edge.
    expect(panes[1]).toMatchObject({ x: 0, y: 100 + 12, height: 400 });
  });

  it("side by side: both panes take the tallest height, laid out across", () => {
    const panes = layoutPanes([req, res], false, true);
    expect(panes.map((p) => p.height)).toEqual([400, 400]);
    expect(panes[0]).toMatchObject({ x: 0, y: 0, width: 300 });
    // Second pane keeps its own width, one gap right, same top edge.
    expect(panes[1]).toMatchObject({ x: 300 + 12, y: 0, width: 500 });
  });

  it("match off: each pane keeps its own size", () => {
    expect(layoutPanes([req, res], true, false).map((p) => p.width)).toEqual([
      300, 500,
    ]);
    expect(layoutPanes([req, res], false, false).map((p) => p.height)).toEqual([
      100, 400,
    ]);
  });

  it("the narrower/shorter pane first still matches the larger one", () => {
    const stacked = layoutPanes([res, req], true, true);
    expect(stacked.map((p) => p.width)).toEqual([500, 500]);
    const side = layoutPanes([res, req], false, true);
    expect(side.map((p) => p.height)).toEqual([400, 400]);
  });
});
