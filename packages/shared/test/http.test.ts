import { gzipSync, zlibSync } from "fflate";
import { describe, expect, it } from "vitest";

import {
  decodeUtf8,
  joinMessage,
  messageFromBytes,
  messageFromText,
} from "../src";

const bytes = (s: string) => new TextEncoder().encode(s);
const join = (...parts: (string | Uint8Array)[]) => {
  const all = parts.map((p) => (typeof p === "string" ? bytes(p) : p));
  const out = new Uint8Array(all.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of all) {
    out.set(p, at);
    at += p.length;
  }
  return out;
};

describe("decodeUtf8", () => {
  it("decodes every kind of character like TextDecoder", () => {
    const text = "aé€😀 日本語";
    expect(decodeUtf8(bytes(text))).toEqual({ text, invalid: 0 });
  });
  it("shows invalid bytes as \\xNN", () => {
    const result = decodeUtf8(Uint8Array.from([0x61, 0xff, 0xc3, 0x28, 0x62]));
    expect(result).toEqual({ text: "a\\xff\\xc3(b", invalid: 2 });
  });
  it("rejects overlong forms and surrogates", () => {
    expect(decodeUtf8(Uint8Array.from([0xc0, 0x80])).invalid).toBe(2);
    expect(decodeUtf8(Uint8Array.from([0xed, 0xa0, 0x80])).invalid).toBe(3);
  });
  it("keeps a character cut at the end visible", () => {
    expect(decodeUtf8(Uint8Array.from([0x61, 0xe2, 0x82])).text).toBe(
      "a\\xe2\\x82",
    );
  });
});

describe("messageFromBytes", () => {
  it("splits head and body with CRLF", () => {
    const m = messageFromBytes(bytes("GET / HTTP/1.1\r\nHost: a\r\n\r\nbody"));
    expect(m).toEqual({
      head: "GET / HTTP/1.1\r\nHost: a\r\n",
      separator: "\r\n",
      body: "body",
    });
    expect(joinMessage(m)).toBe("GET / HTTP/1.1\r\nHost: a\r\n\r\nbody");
  });
  it("splits with LF only", () => {
    const m = messageFromBytes(bytes("HTTP/1.1 200 OK\nA: b\n\nhi"));
    expect([m.head, m.separator, m.body]).toEqual(["HTTP/1.1 200 OK\nA: b\n", "\n", "hi"]);
  });
  it("handles a message without body or without empty line", () => {
    expect(messageFromBytes(bytes("GET / HTTP/1.1\r\nHost: a\r\n\r\n")).body).toBe("");
    expect(messageFromBytes(bytes("GET / HTTP/1.1\r\nHost: a")).separator).toBe("");
  });
  it("decodes UTF-8 bodies", () => {
    const m = messageFromBytes(bytes("HTTP/1.1 200 OK\r\n\r\nété 😀"));
    expect(m.body).toBe("été 😀");
  });
  it("shows gzip bodies decompressed, with a note", () => {
    const m = messageFromBytes(
      join("HTTP/1.1 200 OK\r\nContent-Encoding: gzip\r\n\r\n", gzipSync(bytes("<html>hello</html>"))),
    );
    expect(m.body).toBe("<html>hello</html>");
    expect(m.note).toBe("[gzip body, shown decompressed]");
  });
  it("decompresses chunked gzip and deflate", () => {
    const gz = gzipSync(bytes("chunky"));
    const half = Math.floor(gz.length / 2);
    const m = messageFromBytes(
      join(
        "HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\nContent-Encoding: gzip\r\n\r\n",
        `${half.toString(16)}\r\n`, gz.subarray(0, half), "\r\n",
        `${(gz.length - half).toString(16)};x=1\r\n`, gz.subarray(half), "\r\n0\r\n\r\n",
      ),
    );
    expect(m.body).toBe("chunky");
    const d = messageFromBytes(
      join("HTTP/1.1 200 OK\r\nContent-Encoding: deflate\r\n\r\n", zlibSync(bytes("zz"))),
    );
    expect(d.body).toBe("zz");
  });
  it("says so when it cannot decompress", () => {
    const m = messageFromBytes(join("HTTP/1.1 200 OK\r\nContent-Encoding: br\r\n\r\n", Uint8Array.from([1, 2, 3])));
    expect(m).toMatchObject({ body: "", note: "[br body, 3 bytes]" });
  });
  it("replaces binary bodies by a note", () => {
    const png = Uint8Array.from({ length: 300 }, (_, i) => (i * 37) % 256);
    expect(messageFromBytes(join("HTTP/1.1 200 OK\r\nContent-Type: image/png\r\n\r\n", png))).toMatchObject({
      body: "",
      note: "[binary body, 300 bytes]",
    });
    expect(messageFromBytes(join("HTTP/1.1 200 OK\r\n\r\n", png)).note).toBe("[binary body, 300 bytes]");
  });
  it("keeps text with a few odd characters", () => {
    const m = messageFromBytes(bytes(`HTTP/1.1 200 OK\r\n\r\n${"a".repeat(1000)}\x01`));
    expect(m.note).toBeUndefined();
  });
  it("cuts very long messages", () => {
    const m = messageFromBytes(bytes(`HTTP/1.1 200 OK\r\n\r\n${"a".repeat(100)}`), 50);
    expect(m.cut).toBe(true);
    expect(joinMessage(m).length).toBe(50);
  });
});

describe("messageFromText", () => {
  it("splits like the bytes version", () => {
    const raw = "POST /x HTTP/1.1\r\nHost: a\r\n\r\nk=v";
    expect(messageFromText(raw)).toEqual(messageFromBytes(bytes(raw)));
  });
  it("replaces binary text by a note", () => {
    const m = messageFromText(`HTTP/1.1 200 OK\r\n\r\n${"\x00\x01".repeat(20)}`);
    expect(m).toMatchObject({ body: "", note: "[binary body, 40 characters]" });
  });
});
