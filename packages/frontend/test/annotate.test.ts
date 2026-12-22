import { describe, expect, it } from "vitest";

import {
  boxAt,
  handleAt,
  handleCursor,
  handlePoint,
  hitBox,
  labelBox,
  moveBox,
  resizeBox,
} from "../src/screenshot";

const box = { x: 10, y: 20, w: 100, h: 50 };

describe("handlePoint", () => {
  it("places each handle on the box", () => {
    expect(handlePoint(box, "nw")).toEqual({ x: 10, y: 20 });
    expect(handlePoint(box, "se")).toEqual({ x: 110, y: 70 });
    expect(handlePoint(box, "n")).toEqual({ x: 60, y: 20 });
    expect(handlePoint(box, "e")).toEqual({ x: 110, y: 45 });
    expect(handlePoint(box, "s")).toEqual({ x: 60, y: 70 });
    expect(handlePoint(box, "w")).toEqual({ x: 10, y: 45 });
    expect(handlePoint(box, "sw")).toEqual({ x: 10, y: 70 });
    expect(handlePoint(box, "ne")).toEqual({ x: 110, y: 20 });
  });
});

describe("handleAt", () => {
  it("finds a handle within tolerance, nothing outside it", () => {
    expect(handleAt(box, 12, 22, 5)).toBe("nw");
    expect(handleAt(box, 110, 70, 3)).toBe("se");
    expect(handleAt(box, 60, 45, 5)).toBeUndefined(); // centre is no handle
    expect(handleAt(box, 200, 200, 5)).toBeUndefined();
  });
});

describe("boxAt", () => {
  const a = { x: 0, y: 0, w: 50, h: 50 };
  const b = { x: 20, y: 20, w: 50, h: 50 };
  it("returns the topmost (last) box under the point", () => {
    expect(boxAt([a, b], 30, 30)).toBe(1); // overlap → last wins
    expect(boxAt([a, b], 5, 5)).toBe(0);
    expect(boxAt([a, b], 200, 200)).toBe(-1);
  });
  it("counts the exact edge as inside, and handles an empty list", () => {
    expect(boxAt([a], 0, 0)).toBe(0); // top-left corner
    expect(boxAt([a], 50, 50)).toBe(0); // bottom-right corner
    expect(boxAt([], 10, 10)).toBe(-1);
  });
});

describe("resizeBox", () => {
  it("drags one corner, keeps the opposite fixed", () => {
    expect(resizeBox(box, "se", 160, 120, 8)).toEqual({
      x: 10,
      y: 20,
      w: 150,
      h: 100,
    });
    expect(resizeBox(box, "nw", 0, 0, 8)).toEqual({
      x: 0,
      y: 0,
      w: 110,
      h: 70,
    });
  });
  it("an edge handle changes only its axis", () => {
    expect(resizeBox(box, "e", 200, 999, 8)).toEqual({
      x: 10,
      y: 20,
      w: 190,
      h: 50,
    });
    expect(resizeBox(box, "w", 0, 999, 8)).toEqual({ x: 0, y: 20, w: 110, h: 50 });
    expect(resizeBox(box, "n", 999, 0, 8)).toEqual({ x: 10, y: 0, w: 100, h: 70 });
    expect(resizeBox(box, "s", 999, 200, 8)).toEqual({
      x: 10,
      y: 20,
      w: 100,
      h: 180,
    });
  });
  it("the other corners anchor the opposite corner", () => {
    expect(resizeBox(box, "ne", 200, 0, 8)).toEqual({
      x: 10,
      y: 0,
      w: 190,
      h: 70,
    });
    expect(resizeBox(box, "sw", 0, 200, 8)).toEqual({
      x: 0,
      y: 20,
      w: 110,
      h: 180,
    });
  });
  it("clamps to min when an edge is dragged across the box", () => {
    expect(resizeBox(box, "e", -999, 45, 8)).toEqual({
      x: 10,
      y: 20,
      w: 8,
      h: 50,
    }); // east edge dragged far west
    expect(resizeBox(box, "nw", 999, 999, 8)).toEqual({
      x: 102,
      y: 62,
      w: 8,
      h: 8,
    }); // nw dragged past the se corner
  });
  it("never shrinks below min or flips the box", () => {
    const r = resizeBox(box, "se", 0, 0, 8); // dragged past the top-left
    expect(r).toEqual({ x: 10, y: 20, w: 8, h: 8 });
  });
});

describe("moveBox", () => {
  it("moves by the delta", () => {
    expect(moveBox(box, 5, -4, 1000, 1000)).toMatchObject({ x: 15, y: 16 });
  });
  it("keeps the box whole inside the image", () => {
    expect(moveBox(box, 10_000, 10_000, 200, 100)).toMatchObject({
      x: 100,
      y: 50,
    });
    expect(moveBox(box, -10_000, -10_000, 200, 100)).toMatchObject({
      x: 0,
      y: 0,
    });
  });
  it("pins a box larger than the image to the top-left (no crash)", () => {
    expect(moveBox(box, 5, 5, 50, 30)).toMatchObject({ x: 0, y: 0 });
  });
});

describe("labelBox", () => {
  it("sizes a chip from the character count, fixed height, at its point", () => {
    // width = len * 7.2 + 12 (padding); height = 12 + 8.
    expect(labelBox({ x: 10, y: 20, text: "Label" })).toEqual({
      x: 10,
      y: 20,
      w: 5 * 7.2 + 12,
      h: 20,
    });
  });
  it("gives empty or blank text no width, so it cannot be hit", () => {
    expect(labelBox({ x: 5, y: 5, text: "" }).w).toBe(0);
    expect(labelBox({ x: 5, y: 5, text: "   " }).w).toBe(0);
  });
});

describe("hitBox", () => {
  it("returns a box as itself and a text label as its chip bounds", () => {
    const b = { kind: "box" as const, ...box, colour: "fg-danger", stroke: 3 };
    expect(hitBox(b)).toBe(b); // a box is its own hit-box
    expect(hitBox(b)).toMatchObject(box);
    const t = { kind: "text" as const, x: 4, y: 8, colour: "fg-info", text: "Hi" };
    expect(hitBox(t)).toEqual({ x: 4, y: 8, w: 2 * 7.2 + 12, h: 20 });
  });
  it("lets boxAt hit a text label through its chip bounds", () => {
    const t = { kind: "text" as const, x: 0, y: 0, colour: "fg-info", text: "Hi" };
    expect(boxAt([hitBox(t)], 5, 5)).toBe(0); // inside the chip
    expect(boxAt([hitBox(t)], 500, 5)).toBe(-1); // past the chip
  });
  it("picks the later annotation when a box and a label overlap", () => {
    const b = { kind: "box" as const, x: 0, y: 0, w: 100, h: 100, colour: "fg-danger", stroke: 3 };
    const t = { kind: "text" as const, x: 10, y: 10, colour: "fg-info", text: "Hi" };
    // Both cover (15, 15); the topmost is the one drawn last, so order decides.
    expect(boxAt([b, t].map(hitBox), 15, 15)).toBe(1); // label on top
    expect(boxAt([t, b].map(hitBox), 15, 15)).toBe(1); // box on top
  });
});

describe("moving a text label", () => {
  it("moves its chip and clamps the whole chip in-bounds", () => {
    const hb = hitBox({ kind: "text", x: 10, y: 10, colour: "fg-info", text: "Hi" });
    expect(moveBox(hb, 5, 5, 1000, 1000)).toMatchObject({ x: 15, y: 15 });
    const clamped = moveBox(hb, 10_000, 10_000, 100, 50);
    expect(clamped).toMatchObject({ x: 100 - hb.w, y: 50 - hb.h });
  });
});

describe("handleCursor", () => {
  it("maps handles to resize cursors", () => {
    expect(handleCursor("n")).toBe("ns-resize");
    expect(handleCursor("w")).toBe("ew-resize");
    expect(handleCursor("nw")).toBe("nwse-resize");
    expect(handleCursor("ne")).toBe("nesw-resize");
  });
});
