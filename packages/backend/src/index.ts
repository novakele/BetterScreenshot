import type { DefineAPI, SDK } from "caido:plugin";
import { type Exchange, messageFromBytes } from "shared";

/** Read a stored request and its response. Nothing is changed or sent. */
async function getExchange(
  sdk: SDK,
  id: string,
): Promise<Exchange | undefined> {
  const found = await sdk.requests.get(id);
  if (!found) return undefined;
  const { request, response } = found;
  const exchange: Exchange = {
    id: request.getId(),
    host: request.getHost(),
    request: messageFromBytes(request.getRaw().toBytes()),
  };
  if (response) {
    const bytes = response.getRaw().toBytes();
    exchange.response = messageFromBytes(bytes);
    exchange.size = bytes.length;
    exchange.time = response.getRoundtripTime();
  }
  return exchange;
}

export type API = DefineAPI<{ getExchange: typeof getExchange }>;
export type BackendEvents = Record<string, never>;

export function init(sdk: SDK<API>) {
  sdk.api.register("getExchange", getExchange);
}
