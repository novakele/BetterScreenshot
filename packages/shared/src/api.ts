import type { Message } from "./http";

/** A stored request and its response, ready to show. */
export type Exchange = {
  id: string;
  host: string;
  request: Message;
  response?: Message;
  /** The stored response's raw size in bytes. */
  size?: number;
  /** The response's round-trip time in milliseconds. */
  time?: number;
};
