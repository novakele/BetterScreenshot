import type { Message } from "./http";

/** A stored request and its response, ready to show. */
export type Exchange = {
  id: string;
  host: string;
  request: Message;
  response?: Message;
};
