import { gunzipSync, inflateSync, unzlibSync } from "fflate";

/** One HTTP message, split where the headers end. Bodies are made readable. */
export type Message = {
  /** Start line and headers, each with its line ending. */
  head: string;
  /** The empty line between headers and body: "\r\n", "\n", or "" if none. */
  separator: string;
  body: string;
  /** Said before the body, for example that it was decompressed. */
  note?: string;
  /** The message was longer than the limit and was cut. */
  cut?: boolean;
};

/** Text larger than this is cut: nobody can read it in an image anyway. */
export const MAX_MESSAGE = 2_000_000;

const BINARY_TYPE =
  /^\s*(image|audio|video|font)\/|^\s*application\/(octet-stream|zip|gzip|pdf|x-protobuf|protobuf|wasm|x-7z|x-rar|vnd\.ms-|msword)/i;

const count = (n: number) => n.toLocaleString("en-US");

/** UTF-8 to text. Invalid bytes become `\xNN`, so nothing disappears silently. */
export function decodeUtf8(bytes: Uint8Array): {
  text: string;
  invalid: number;
} {
  let text = "";
  let invalid = 0;
  const hex = (b: number) => {
    invalid++;
    text += `\\x${b.toString(16).padStart(2, "0")}`;
  };
  for (let i = 0; i < bytes.length;) {
    const b = bytes[i] ?? 0;
    const size =
      b < 0x80
        ? 1
        : b >= 0xc2 && b < 0xe0
          ? 2
          : b >= 0xe0 && b < 0xf0
            ? 3
            : b >= 0xf0 && b < 0xf5
              ? 4
              : 0;
    if (size === 0) {
      hex(b);
      i++;
      continue;
    }
    if (size === 1) {
      text += String.fromCharCode(b);
      i++;
      continue;
    }
    let code = b & (0xff >> (size + 1));
    let ok = i + size <= bytes.length;
    for (let k = 1; ok && k < size; k++) {
      const c = bytes[i + k] ?? 0;
      if ((c & 0xc0) !== 0x80) ok = false;
      else code = (code << 6) | (c & 0x3f);
    }
    const shortest = [0, 0, 0x80, 0x800, 0x10000][size] ?? 0;
    if (
      !ok ||
      code < shortest ||
      code > 0x10ffff ||
      (code >= 0xd800 && code < 0xe000)
    ) {
      hex(b);
      i++;
      continue;
    }
    text += String.fromCodePoint(code);
    i += size;
  }
  return { text, invalid };
}

/** Characters that never appear in text, such as NUL. */
function controls(text: string): number {
  let found = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (c < 9 || (c > 13 && c < 32 && c !== 27) || c === 0xfffd) found++;
  }
  return found;
}

const looksBinary = (text: string, extra = 0) =>
  controls(text) + extra > Math.max(8, text.length / 100);

/** Where the headers end: after the first line ending of the empty line. */
function headEnd(text: string): { end: number; separator: string } {
  const m = /\r?\n(\r?\n)/.exec(text);
  if (!m) return { end: text.length, separator: "" };
  const first = m[0].length - (m[1]?.length ?? 0);
  return { end: m.index + first, separator: m[1] ?? "" };
}

/** Value of the first header with this name, lowercase. */
export function headerValue(head: string, name: string): string | undefined {
  const re = new RegExp(`^${name}[ \\t]*:[ \\t]*([^\\r\\n]*)`, "im");
  return re.exec(head)?.[1]?.trim().toLowerCase();
}

function dechunk(bytes: Uint8Array): Uint8Array | undefined {
  const out: number[] = [];
  let i = 0;
  for (;;) {
    let line = "";
    while (i < bytes.length && bytes[i] !== 0x0a)
      line += String.fromCharCode(bytes[i++] ?? 0);
    i++;
    const size = parseInt(line.trim().split(";")[0] ?? "", 16);
    if (Number.isNaN(size) || i > bytes.length) return undefined;
    if (size === 0) return Uint8Array.from(out);
    if (i + size > bytes.length) return undefined;
    for (let k = 0; k < size; k++) out.push(bytes[i + k] ?? 0);
    i += size;
    if (bytes[i] === 0x0d) i++;
    if (bytes[i] === 0x0a) i++;
  }
}

function decompress(
  encoding: string,
  bytes: Uint8Array,
): Uint8Array | undefined {
  try {
    if (encoding === "gzip" || encoding === "x-gzip") return gunzipSync(bytes);
    if (encoding === "deflate") {
      try {
        return unzlibSync(bytes);
      } catch {
        return inflateSync(bytes);
      }
    }
  } catch {
    return undefined;
  }
  return undefined;
}

/** A stored message, as bytes. Used by the backend, which has the bytes. */
export function messageFromBytes(
  raw: Uint8Array,
  limit = MAX_MESSAGE,
): Message {
  const cut = raw.length > limit;
  const bytes = cut ? raw.subarray(0, limit) : raw;
  // Headers are ASCII, so their positions are the same in bytes and text.
  let latin = "";
  const scan = Math.min(bytes.length, 65_536);
  for (let i = 0; i < scan; i++) latin += String.fromCharCode(bytes[i] ?? 0);
  const { end, separator } = headEnd(latin);
  const head = decodeUtf8(bytes.subarray(0, end)).text;
  let body = bytes.subarray(end + separator.length);
  const message: Message = { head, separator, body: "" };
  if (cut) message.cut = true;
  if (body.length === 0) return message;

  const encoding = headerValue(head, "content-encoding");
  if (encoding !== undefined && encoding !== "identity") {
    const chunked =
      headerValue(head, "transfer-encoding")?.includes("chunked") === true;
    const joined = chunked ? dechunk(body) : body;
    const plain = joined && !cut ? decompress(encoding, joined) : undefined;
    if (!plain) {
      message.note = `[${encoding} body, ${count(body.length)} bytes]`;
      return message;
    }
    message.note = `[${encoding} body, shown decompressed]`;
    body = plain.length > limit ? plain.subarray(0, limit) : plain;
    if (plain.length > limit) message.cut = true;
  }
  const type = headerValue(head, "content-type") ?? "";
  const decoded = decodeUtf8(body);
  if (BINARY_TYPE.test(type) || looksBinary(decoded.text, decoded.invalid)) {
    message.note = `[binary body, ${count(body.length)} bytes]`;
    return message;
  }
  message.body = decoded.text;
  return message;
}

/** A message as text, for example a Replay request that was never sent. */
export function messageFromText(raw: string, limit = MAX_MESSAGE): Message {
  const cut = raw.length > limit;
  const text = cut ? raw.slice(0, limit) : raw;
  const { end, separator } = headEnd(text);
  const message: Message = {
    head: text.slice(0, end),
    separator,
    body: text.slice(end + separator.length),
  };
  if (cut) message.cut = true;
  const type = headerValue(message.head, "content-type") ?? "";
  if (
    message.body !== "" &&
    (BINARY_TYPE.test(type) || looksBinary(message.body))
  ) {
    message.note = `[binary body, ${count(message.body.length)} characters]`;
    message.body = "";
  }
  return message;
}

/** The text of a message as it was sent, when nothing was decoded. */
export const joinMessage = (m: Message) => m.head + m.separator + m.body;
