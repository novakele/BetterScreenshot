import { describe, expect, it } from "vitest";

import {
  type AutomateRow,
  buildTable,
  columnsFor,
  decodePayload,
  headerOf,
  statusToken,
  summaryLine,
  tallyStatuses,
  truncate,
  type Visible,
} from "../src/automateTable";

describe("decodePayload", () => {
  it("decodes percent-encoding", () => {
    expect(decodePayload("%2fadmin")).toBe("/admin");
    expect(decodePayload("a%20b")).toBe("a b");
  });
  it("leaves invalid percent-encoding unchanged", () => {
    expect(decodePayload("100%")).toBe("100%");
    expect(decodePayload("%zz")).toBe("%zz");
  });
  it("leaves a value with no percent unchanged", () => {
    expect(decodePayload("admin")).toBe("admin");
  });
});

const ALL: Visible = { id: true, status: true, length: true, roundtrip: true };

const rows: AutomateRow[] = [
  { id: "1", payloads: ["admin", "admin"], status: 403, length: 312, roundtrip: 41 },
  { id: "2", payloads: ["admin", "' OR '1'='1"], status: 200, length: 1204, roundtrip: 48 },
  { id: "3", payloads: ["svc", "x"], error: "timeout" },
];

describe("statusToken", () => {
  it("maps status classes to Caido tokens", () => {
    expect(statusToken(204)).toBe("fg-success");
    expect(statusToken(301)).toBe("fg-info");
    expect(statusToken(404)).toBe("fg-warn");
    expect(statusToken(500)).toBe("fg-danger");
    expect(statusToken(undefined)).toBe("fg-danger");
    expect(statusToken(100)).toBeUndefined();
  });
});

describe("truncate", () => {
  it("leaves a short value alone", () => {
    expect(truncate("admin", 20)).toEqual({ text: "admin", align: "left" });
  });
  it("cuts a long value and marks the remainder", () => {
    const full = "'; WAITFOR DELAY '0:0:5'-- -"; // 28 chars
    const c = truncate(full, 20);
    expect(c.text).toBe("'; WAITFOR DELAY '0:");
    expect(c.text).toHaveLength(20);
    expect(c.marker).toBe(" [+8 chars]");
  });
  it("does nothing when n <= 0", () => {
    const long = "x".repeat(50);
    expect(truncate(long, 0)).toEqual({ text: long, align: "left" });
  });
  it("keeps a value exactly n long", () => {
    expect(truncate("12345", 5).marker).toBeUndefined();
  });
  it("turns control characters into spaces so cells stay one line", () => {
    expect(truncate("a\nb\tc", 0)).toEqual({ text: "a b c", align: "left" });
  });
  it("counts and slices by code point, never splitting an emoji", () => {
    const c = truncate("😀😀😀", 2);
    expect(c.text).toBe("😀😀");
    expect(c.marker).toBe(" [+1 chars]");
  });
});

describe("columnsFor", () => {
  it("orders id, payloads, status, length, roundtrip", () => {
    expect(columnsFor(2, ALL)).toEqual([
      { kind: "id" },
      { kind: "payload", index: 0 },
      { kind: "payload", index: 1 },
      { kind: "status" },
      { kind: "length" },
      { kind: "roundtrip" },
    ]);
  });
  it("drops hidden columns and payload positions", () => {
    const v: Visible = { id: true, status: true, length: false, roundtrip: false, payloadsOff: [0] };
    expect(columnsFor(2, v)).toEqual([
      { kind: "id" },
      { kind: "payload", index: 1 },
      { kind: "status" },
    ]);
  });
  it("handles a run with no payloads", () => {
    expect(columnsFor(0, ALL).some((c) => c.kind === "payload")).toBe(false);
  });
});

describe("headerOf", () => {
  it("numbers payloads from 1", () => {
    expect(headerOf({ kind: "payload", index: 0 })).toBe("Payload 1");
    expect(headerOf({ kind: "roundtrip" })).toBe("Roundtrip");
  });
});

describe("tallyStatuses & summaryLine", () => {
  it("counts by status, errors last, ordered by code", () => {
    expect(tallyStatuses(rows)).toEqual([
      { label: "200", n: 1 },
      { label: "403", n: 1 },
      { label: "error", n: 1 },
    ]);
  });
  it("formats the summary, with the whole-run breakdown when all is shown", () => {
    expect(
      summaryLine(240, 240, [
        { label: "200", n: 1 },
        { label: "401", n: 239 },
      ]),
    ).toBe("240 requests · 1× 200 · 239× 401");
    expect(summaryLine(1, 1, [])).toBe("1 request");
  });
  it("labels how many rows are shown when it is a sub-range", () => {
    expect(
      summaryLine(240, 6, [
        { label: "200", n: 1 },
        { label: "401", n: 5 },
      ]),
    ).toBe("240 requests · showing 6 · 1× 200 · 5× 401");
  });
});

describe("buildTable", () => {
  it("builds headers, cells, widths and alignment", () => {
    const cols = columnsFor(2, ALL);
    const t = buildTable(rows, cols, { truncateAt: 0, colours: true });
    expect(t.headers).toEqual(["ID", "Payload 1", "Payload 2", "Status", "Length", "Roundtrip"]);
    // Payload 2 column width = widest of header(9) and "' OR '1'='1"(11) = 11.
    expect(t.widths[2]).toBe(11);
    // ID is right-aligned, payload left.
    expect(t.rows[0]?.[0]?.align).toBe("right");
    expect(t.rows[0]?.[1]?.align).toBe("left");
    // The 200 status carries a success token, the errored row says "error".
    expect(t.rows[1]?.[3]?.token).toBe("fg-success");
    expect(t.rows[2]?.[3]?.text).toBe("error");
    // Roundtrip shows ms; a missing one shows a dash.
    expect(t.rows[0]?.[5]?.text).toBe("41 ms");
    expect(t.rows[2]?.[5]?.text).toBe("—");
  });
  it("drops the status colour when colours are off", () => {
    const t = buildTable(rows, columnsFor(2, ALL), { truncateAt: 0, colours: false });
    expect(t.rows[1]?.[3]?.token).toBeUndefined();
  });
  it("counts a truncation marker in the column width", () => {
    const wide: AutomateRow[] = [{ id: "1", payloads: ["x".repeat(40)], status: 200 }];
    const t = buildTable(wide, columnsFor(1, ALL), { truncateAt: 20, colours: false });
    // 20 kept + " [+20 chars]" (12) = 32.
    expect(t.widths[1]).toBe(32);
  });
});
