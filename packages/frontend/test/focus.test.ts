import { messageFromText } from "shared";
import { describe, expect, it } from "vitest";

import { type Options, type Piece, render } from "../src/focus";

const text = (pieces: Piece[]) =>
  pieces.map((p) => (p.marker ? `{${p.text}}` : p.text)).join("");
const on: Options = { focus: true, choices: {}, lines: 0 };
const off: Options = { focus: false, choices: {}, lines: 0 };

const REQUEST = [
  "POST /login?next=%2Fadmin HTTP/1.1",
  "Host: shop.test",
  "User-Agent: Mozilla/5.0",
  "Cookie: a=1; sess=abc; c=3",
  "Content-Type: application/x-www-form-urlencoded",
  "Accept: */*",
  "",
  `state=${"A".repeat(80)}&user=admin`,
].join("\r\n");

const RESPONSE = [
  "HTTP/1.1 302 Found",
  "Server: nginx",
  "Set-Cookie: sess=new; HttpOnly",
  "Set-Cookie: track=1",
  "Location: /admin",
  "Content-Type: text/html",
  "Content-Length: 30",
  "",
  "line 1\nline 2\nline 3\nline 4",
].join("\r\n");

describe("render without Focus", () => {
  it("shows everything as it is", () => {
    expect(text(render(messageFromText(REQUEST), "request", off).pieces)).toBe(REQUEST);
    expect(text(render(messageFromText(RESPONSE), "response", off).pieces)).toBe(RESPONSE);
  });
});

describe("render with Focus", () => {
  it("keeps the important request headers and counts the others", () => {
    const { pieces, choices } = render(messageFromText(REQUEST), "request", on);
    expect(text(pieces)).toBe(
      [
        "POST /login?next=%2Fadmin HTTP/1.1",
        "Host: shop.test",
        "Content-Type: application/x-www-form-urlencoded",
        "{[3 headers hidden]}",
        "",
        "state={[80 characters hidden]}&user=admin",
      ].join("\r\n"),
    );
    expect(choices.map((c) => [c.key, c.shown])).toEqual([
      ["request:header:host", true],
      ["request:header:user-agent", false],
      ["request:cookie:a", false],
      ["request:cookie:sess", false],
      ["request:cookie:c", false],
      ["request:header:content-type", true],
      ["request:header:accept", false],
    ]);
  });
  it("shows picked cookies and counts the others", () => {
    const options = { ...on, choices: { "request:cookie:sess": true } };
    const shown = text(render(messageFromText(REQUEST), "request", options).pieces);
    expect(shown).toContain("Cookie: sess=abc; {[2 cookies hidden]}\r\n");
    expect(shown).toContain("{[2 headers hidden]}");
  });
  it("lets the user hide an automatic header", () => {
    const options = { ...on, choices: { "request:header:host": false } };
    expect(text(render(messageFromText(REQUEST), "request", options).pieces)).not.toContain("Host:");
  });
  it("keeps the important response headers and hides cookies", () => {
    const { pieces, choices } = render(messageFromText(RESPONSE), "response", on);
    expect(text(pieces)).toBe(
      [
        "HTTP/1.1 302 Found",
        "Location: /admin",
        "Content-Type: text/html",
        "Content-Length: 30",
        "{[3 headers hidden]}",
        "",
        "line 1\nline 2\nline 3\nline 4",
      ].join("\r\n"),
    );
    expect(choices.filter((c) => c.key.includes("cookie")).map((c) => c.label)).toEqual([
      "Set-Cookie sess",
      "Set-Cookie track",
    ]);
  });
  it("does not shorten response bodies", () => {
    const long = RESPONSE.replace("line 1", "x".repeat(100));
    expect(text(render(messageFromText(long), "response", on).pieces)).toContain("x".repeat(100));
  });
  it("leaves no empty line at the end", () => {
    const raw = "HTTP/1.1 204 No Content\r\nServer: x\r\n\r\n";
    expect(text(render(messageFromText(raw), "response", on).pieces)).toBe(
      "HTTP/1.1 204 No Content\r\n{[1 header hidden]}",
    );
    expect(text(render(messageFromText(raw), "response", off).pieces)).toBe(
      "HTTP/1.1 204 No Content\r\nServer: x",
    );
  });
  it("says 1 header, not 1 headers", () => {
    const raw = "GET / HTTP/1.1\r\nHost: a\r\nX: y\r\n\r\n";
    expect(text(render(messageFromText(raw), "request", on).pieces)).toContain("{[1 header hidden]}");
  });
  it("keeps folded header lines with their header", () => {
    const raw = "GET / HTTP/1.1\r\nHost: a\r\nX-Long: one\r\n two\r\nAccept: b\r\n\r\n";
    expect(text(render(messageFromText(raw), "request", on).pieces)).toBe(
      "GET / HTTP/1.1\r\nHost: a\r\n{[2 headers hidden]}",
    );
  });
});

describe("trimming the response body", () => {
  it("keeps the first lines and counts the rest", () => {
    const { pieces } = render(messageFromText(RESPONSE), "response", { ...off, lines: 2 });
    expect(text(pieces).endsWith("line 1\nline 2\n{[2 more lines hidden]}")).toBe(true);
  });
  it("does nothing when the body is short enough", () => {
    const { pieces } = render(messageFromText(RESPONSE), "response", { ...off, lines: 4 });
    expect(text(pieces)).toBe(RESPONSE);
  });
  it("cuts a very long line too", () => {
    const raw = `HTTP/1.1 200 OK\r\n\r\n${"y".repeat(1000)}`;
    const { pieces } = render(messageFromText(raw), "response", { ...off, lines: 2 });
    expect(text(pieces)).toBe(`HTTP/1.1 200 OK\r\n\r\n${"y".repeat(400)}\r\n{[600 more characters hidden]}`);
  });
  it("never trims the request", () => {
    const { pieces } = render(messageFromText(REQUEST), "request", { ...off, lines: 1 });
    expect(text(pieces)).toBe(REQUEST);
  });
});

describe("notes", () => {
  it("shows the note before the body", () => {
    const m = { head: "HTTP/1.1 200 OK\r\n", separator: "\r\n", body: "", note: "[binary body, 9 bytes]" };
    expect(text(render(m, "response", off).pieces)).toBe("HTTP/1.1 200 OK\r\n\r\n{[binary body, 9 bytes]}");
  });
  it("says when the message was cut", () => {
    const m = { head: "HTTP/1.1 200 OK\r\n", separator: "\r\n", body: "abc", cut: true };
    expect(text(render(m, "response", off).pieces)).toBe("HTTP/1.1 200 OK\r\n\r\nabc{\r\n[cut: too long to show]}");
  });
});
