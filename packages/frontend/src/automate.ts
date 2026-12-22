/**
 * Reads Automate runs through Caido's SDK: the sessions and entries for the
 * pickers, the total request count, and a range of result rows mapped to the
 * display shape the table model wants.
 */
import { type AutomateRow } from "./automateTable";
import { type FrontendSDK } from "./types";

export type EntryRef = { id: string; name: string };
export type SessionRef = { id: string; name: string; entries: EntryRef[] };

/** Every Automate session with its entries, for the Session/Entry pickers. */
export function listSessions(sdk: FrontendSDK): SessionRef[] {
  return [...sdk.automate.getSessions()]
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
    .map((s) => ({
      id: s.id,
      name: s.name,
      entries: sdk.automate
        .getEntries(s.id)
        .map((e) => ({ id: e.id, name: e.name })),
    }));
}

/** The total number of requests in an entry, for the summary line. */
export async function countRows(
  sdk: FrontendSDK,
  entryId: string,
): Promise<number> {
  const q = await sdk.graphql.automateEntryRequestsCount({ id: entryId });
  return q.automateEntry?.requests.count.value ?? 0;
}

/** The number of payload positions across the given rows. */
export const payloadCount = (rows: AutomateRow[]): number =>
  rows.reduce((n, r) => Math.max(n, r.payloads.length), 0);

/**
 * Rows `from`..`to` (1-based, inclusive) of an entry, in sequence order. An
 * empty or inverted range yields no rows. Payloads are ordered by position; a
 * request with no response carries only its error.
 */
export async function fetchRows(
  sdk: FrontendSDK,
  entryId: string,
  from: number,
  to: number,
): Promise<AutomateRow[]> {
  const offset = Math.max(0, from - 1);
  const limit = Math.max(0, to - offset);
  if (limit === 0) return [];
  const q = await sdk.graphql.automateEntryRequestsByOffset({
    id: entryId,
    offset,
    limit,
    // shortcut: POSITION/ASC to match Caido's Automate grid (send order); if the
    // VM shows a different order, switch `by` to "ID".
    order: { by: "POSITION", ordering: "ASC" },
  });
  const edges = q.automateEntry?.requestsByOffset.edges ?? [];
  return edges.map(({ node }) => {
    const payloads = [...node.payloads]
      .sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
      .map((p) => p.raw ?? "");
    const resp = node.request.response;
    const row: AutomateRow = { id: node.sequenceId, payloads };
    if (resp) {
      row.status = resp.statusCode;
      row.length = resp.length;
      row.roundtrip = resp.roundtripTime;
    }
    if (typeof node.error === "string" && node.error !== "")
      row.error = node.error;
    return row;
  });
}
