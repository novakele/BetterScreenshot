import type { CommandContext } from "@caido/sdk-frontend";
import { type Exchange, joinMessage, messageFromText } from "shared";

import type { FrontendSDK } from "./types";

export type Loaded = {
  exchange: Exchange;
  notes: string[];
  /** The request as typed on screen, when it differs from the one sent
   * (e.g. unconverted Tagvertor tags): lets the window show it in place of
   * the sent request. Only set for Replay, where that text is available. */
  typedRequest?: string;
};

/** The request Replay shows, and the ID of the last one it sent. */
async function replayEntry(sdk: FrontendSDK) {
  const session = sdk.replay.getCurrentSession();
  if (!session) return undefined;
  const { replaySession } = await sdk.graphql.activeReplayEntryBySession({
    sessionId: session.id,
  });
  const entry = replaySession?.activeEntry;
  if (entry?.__typename !== "ReplayEntryHttp") return undefined;
  return {
    id: entry.request?.id,
    host: (entry.draft?.connection ?? entry.connection).host,
    raw: entry.draft?.raw ?? entry.raw,
  };
}

const sameText = (a: string, b: string) =>
  a.replace(/\r\n/g, "\n") === b.replace(/\r\n/g, "\n");

/** A request typed but not sent: there is no response to show. */
const unsent = (host: string, raw: string): Loaded => ({
  exchange: { id: "", host, request: messageFromText(raw) },
  notes: ["This request was not sent yet, so there is no response."],
});

/** Load a stored request and its response, and say what differs from the screen. */
async function stored(
  sdk: FrontendSDK,
  id: string,
  onScreen?: string,
): Promise<Loaded | undefined> {
  const exchange = await sdk.backend.getExchange(id);
  if (!exchange) return undefined;
  const notes: string[] = [];
  const edited =
    onScreen !== undefined &&
    exchange.request.note === undefined &&
    !sameText(joinMessage(exchange.request), onScreen);
  if (edited)
    notes.push(
      "The request was edited after it was sent. This shows it as sent, to match the response.",
    );
  if (!exchange.response) notes.push("There is no response for this request.");
  return { exchange, notes, typedRequest: edited ? onScreen : undefined };
}

/** Find what to show from where the user clicked. */
export async function load(
  sdk: FrontendSDK,
  context: CommandContext,
): Promise<Loaded | undefined> {
  switch (context.type) {
    case "RequestRowContext": {
      const [first, ...others] = context.requests;
      if (!first) return undefined;
      const loaded = await stored(sdk, first.id);
      if (loaded && others.length > 0)
        loaded.notes.push(
          `Showing the first of the ${others.length + 1} selected requests.`,
        );
      return loaded;
    }
    case "ResponseContext":
      return stored(sdk, context.request.id);
    case "RequestContext": {
      const { request } = context;
      if ("id" in request && request.id !== "")
        return stored(sdk, request.id, request.raw);
      const entry = await replayEntry(sdk).catch(() => undefined);
      if (entry?.id !== undefined) return stored(sdk, entry.id, request.raw);
      return unsent(request.host, request.raw);
    }
    default: {
      if (sdk.window.getContext().page?.kind !== "Replay") return undefined;
      const entry = await replayEntry(sdk);
      if (!entry) return undefined;
      if (entry.id !== undefined) return stored(sdk, entry.id, entry.raw);
      return unsent(entry.host, entry.raw);
    }
  }
}
