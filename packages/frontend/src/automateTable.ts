/**
 * Turns Automate result rows into a table model: which columns, how wide each
 * is (in characters, so a monospace renderer can place them), where long cells
 * are cut, and the summary line. Pure — no DOM — so it is unit-tested.
 */

/** One result row from an Automate run, already in display form. */
export type AutomateRow = {
  /** The sequence number shown in the ID column. */
  id: string;
  /** Payload values by position; empty when the run has no payloads. */
  payloads: string[];
  /** Response status code, or undefined when the request got no response. */
  status?: number;
  /** Response length in bytes. */
  length?: number;
  /** Round-trip time in milliseconds. */
  roundtrip?: number;
  /** An error message when the request failed (so there is no response). */
  error?: string;
};

/** A column of the table. `payload` is 0-based by position. */
export type Column =
  | { kind: "id" }
  | { kind: "payload"; index: number }
  | { kind: "status" }
  | { kind: "length" }
  | { kind: "roundtrip" };

/** Which columns the user turned on. Missing payload index = shown. */
export type Visible = {
  id: boolean;
  status: boolean;
  length: boolean;
  roundtrip: boolean;
  /** Payload positions turned off; all others are shown. */
  payloadsOff?: number[];
};

/** A drawn cell: a value, an optional grey marker, alignment and a colour. */
export type Cell = {
  text: string;
  /** Appended in grey, e.g. " [+12 chars]" for a truncated value. */
  marker?: string;
  align: "left" | "right";
  /** A Caido colour token for the status cell, e.g. "fg-success". */
  token?: string;
};

export type TableModel = {
  headers: string[];
  rows: Cell[][];
  /** Width of each column in characters (header and cells, marker included). */
  widths: number[];
  summary?: string;
};

/** The colour token for a status code, or undefined for none/neutral. */
export function statusToken(status?: number): string | undefined {
  if (status === undefined) return "fg-danger"; // no response / error
  if (status >= 500) return "fg-danger";
  if (status >= 400) return "fg-warn";
  if (status >= 300) return "fg-info";
  if (status >= 200) return "fg-success";
  return undefined;
}

/**
 * A payload's `raw` is the value as sent, so one placed in the URL arrives
 * percent-encoded (`%2fadmin`). Decode it for display; leave anything that is
 * not valid percent-encoding (a lone `%`, e.g. `100%`) exactly as it was.
 */
export function decodePayload(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

/**
 * Cut `text` to `n` characters, marking the remainder; n <= 0 means no cut.
 * Control characters (newlines, tabs) are turned into spaces first: a cell is
 * one monospace line, so a stray line break would misalign every column after
 * it. Counts and slices by code point, so an emoji is never split.
 */
export function truncate(text: string, n: number): Cell {
  // eslint-disable-next-line no-control-regex -- control chars are the target
  const chars = [...text.replace(/[\u0000-\u001f\u007f]/g, " ")];
  if (n > 0 && chars.length > n) {
    return {
      text: chars.slice(0, n).join(""),
      marker: ` [+${chars.length - n} chars]`,
      align: "left",
    };
  }
  return { text: chars.join(""), align: "left" };
}

/** The columns to draw, in order, for a run with `payloadCount` payloads. */
export function columnsFor(payloadCount: number, visible: Visible): Column[] {
  const off = new Set(visible.payloadsOff ?? []);
  const columns: Column[] = [];
  if (visible.id) columns.push({ kind: "id" });
  for (let i = 0; i < payloadCount; i++)
    if (!off.has(i)) columns.push({ kind: "payload", index: i });
  if (visible.status) columns.push({ kind: "status" });
  if (visible.length) columns.push({ kind: "length" });
  if (visible.roundtrip) columns.push({ kind: "roundtrip" });
  return columns;
}

/** The header text for a column. Payload columns are 1-based for the user. */
export function headerOf(column: Column): string {
  switch (column.kind) {
    case "id":
      return "ID";
    case "payload":
      return `Payload ${column.index + 1}`;
    case "status":
      return "Status";
    case "length":
      return "Length";
    case "roundtrip":
      return "Roundtrip";
  }
}

/** The cell for one column of one row. `truncateAt` <= 0 means no truncation. */
function cellOf(
  row: AutomateRow,
  column: Column,
  truncateAt: number,
  colours: boolean,
): Cell {
  switch (column.kind) {
    case "id":
      return { text: row.id, align: "right" };
    case "payload":
      return truncate(row.payloads[column.index] ?? "", truncateAt);
    case "status":
      return {
        text:
          row.status === undefined
            ? row.error !== undefined && row.error !== ""
              ? "error"
              : "—"
            : String(row.status),
        align: "left",
        token: colours ? statusToken(row.status) : undefined,
      };
    case "length":
      return {
        text: row.length === undefined ? "—" : String(row.length),
        align: "right",
      };
    case "roundtrip":
      return {
        text: row.roundtrip === undefined ? "—" : `${row.roundtrip} ms`,
        align: "right",
      };
  }
}

/** The character width of a cell, its marker included. */
const cellWidth = (c: Cell): number => c.text.length + (c.marker?.length ?? 0);

/** A "N× label" tally line, e.g. "240 requests · 1× 200 · 239× 401". */
/**
 * The footer: the whole-run total, "showing N" when fewer rows are drawn than
 * the run holds, then a per-status breakdown of the shown rows. The breakdown
 * is of the shown rows, so it only equals the run's own counts when all of it
 * is shown — hence the "showing N" label when it is not.
 */
export function summaryLine(
  total: number,
  shown: number,
  counts: { label: string; n: number }[],
): string {
  let head = `${total} request${total === 1 ? "" : "s"}`;
  if (shown < total) head += ` · showing ${shown}`;
  return head + counts.map((c) => ` · ${c.n}× ${c.label}`).join("");
}

/** Count rows by status (or "error"), ordered by status then errors last. */
export function tallyStatuses(
  rows: AutomateRow[],
): { label: string; n: number }[] {
  const counts = new Map<string, number>();
  for (const row of rows) {
    const label = row.status === undefined ? "error" : String(row.status);
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([label, n]) => ({ label, n }))
    .sort((a, b) => {
      const na = Number(a.label);
      const nb = Number(b.label);
      if (Number.isNaN(na)) return 1;
      if (Number.isNaN(nb)) return -1;
      return na - nb;
    });
}

/** Build the whole table model from rows and the chosen columns. */
export function buildTable(
  rows: AutomateRow[],
  columns: Column[],
  opts: { truncateAt: number; colours: boolean; summary?: string },
): TableModel {
  const headers = columns.map(headerOf);
  const cells = rows.map((row) =>
    columns.map((c) => cellOf(row, c, opts.truncateAt, opts.colours)),
  );
  const widths = columns.map((_, i) =>
    Math.max(
      headers[i]?.length ?? 0,
      ...cells.map((r) => (r[i] ? cellWidth(r[i]) : 0)),
    ),
  );
  return { headers, rows: cells, widths, summary: opts.summary };
}
