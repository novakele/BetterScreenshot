import { describe, expect, it, vi } from "vitest";

import { fetchRows, listSessions, payloadCount } from "../src/automate";
import { type FrontendSDK } from "../src/types";

const node = (over: Record<string, unknown>) => ({
  node: {
    sequenceId: "1",
    error: null,
    payloads: [],
    request: { length: 100, response: { statusCode: 200, length: 1204, roundtripTime: 48 } },
    ...over,
  },
});

function fakeSdk(edges: unknown[], capture?: (v: unknown) => void): FrontendSDK {
  return {
    graphql: {
      automateEntryRequestsByOffset: vi.fn(async (vars: unknown) => {
        capture?.(vars);
        return { automateEntry: { requestsByOffset: { edges } } };
      }),
    },
  } as unknown as FrontendSDK;
}

describe("fetchRows", () => {
  it("maps rows, orders payloads by position, keeps response fields", async () => {
    const sdk = fakeSdk([
      node({
        sequenceId: "21",
        payloads: [
          { position: 1, raw: "Winter2026!" },
          { position: 0, raw: "d.obrien" },
        ],
        request: { length: 90, response: { statusCode: 200, length: 1204, roundtripTime: 44 } },
      }),
    ]);
    const rows = await fetchRows(sdk, "e1", 21, 21);
    expect(rows[0]).toEqual({
      id: "21",
      payloads: ["d.obrien", "Winter2026!"],
      status: 200,
      length: 1204,
      roundtrip: 44,
    });
  });

  it("keeps the error and no status when there is no response", async () => {
    const sdk = fakeSdk([
      node({ sequenceId: "3", error: "timeout", request: { length: 90, response: null } }),
    ]);
    const rows = await fetchRows(sdk, "e1", 3, 3);
    expect(rows[0]).toEqual({ id: "3", payloads: [], error: "timeout" });
    expect(rows[0]?.status).toBeUndefined();
  });

  it("turns a 1-based inclusive range into offset and limit", async () => {
    let vars: { offset: number; limit: number } | undefined;
    const sdk = fakeSdk([], (v) => (vars = v as typeof vars));
    await fetchRows(sdk, "e1", 18, 23);
    expect(vars).toMatchObject({ offset: 17, limit: 6 });
  });

  it("fetches nothing for an inverted range", async () => {
    const call = vi.fn();
    const sdk = fakeSdk([], call);
    expect(await fetchRows(sdk, "e1", 5, 3)).toEqual([]);
    expect(call).not.toHaveBeenCalled();
  });
});

describe("payloadCount & listSessions", () => {
  it("counts the most payload positions in any row", () => {
    expect(payloadCount([{ id: "1", payloads: ["a"] }, { id: "2", payloads: ["a", "b"] }])).toBe(2);
  });

  it("lists sessions with their entries", () => {
    const sdk = {
      automate: {
        getSessions: () => [{ id: "s1", name: "spray", entryIds: ["e1"] }],
        getEntries: (id: string) => (id === "s1" ? [{ id: "e1", name: "attack 1" }] : []),
      },
    } as unknown as FrontendSDK;
    expect(listSessions(sdk)).toEqual([
      { id: "s1", name: "spray", entries: [{ id: "e1", name: "attack 1" }] },
    ]);
  });
});
