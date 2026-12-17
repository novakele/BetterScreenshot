import { messageFromText } from "shared";
import { describe, expect, it } from "vitest";

import { type Options, type Piece, render, toRows } from "../src/focus";
import { highlight, spansOf } from "../src/highlight";

/** Each coloured part as `role:text`. */
const roles = (text: string, part: "request" | "response") =>
  spansOf(text, part).map((s) => `${s.role}:${text.slice(s.from, s.to)}`);

describe("spansOf", () => {
  it("colours the request line, query, headers and cookies like Caido", () => {
    const text = "GET /a?q=1&x=y HTTP/1.1\r\nHost: shop.test\r\nCookie: s=abc; t=1\r\n\r\n";
    expect(roles(text, "request")).toEqual([
      "constant:GET", "meta:?", "name:q", "meta:=", "boolean:1", "meta:&", "name:x", "meta:=", "boolean:y", "version:HTTP/1.1",
      "header-name:Host", "meta::",
      "header-name:Cookie", "meta::", "attribute:s", "meta:=", "cookie-value:abc", "meta:;", "attribute:t", "meta:=", "cookie-value:1",
    ]);
  });
  it("colours the status line and Set-Cookie", () => {
    const text = "HTTP/1.1 302 Found\r\nSet-Cookie: s=abc; Path=/; HttpOnly\r\n\r\n";
    expect(roles(text, "response")).toEqual([
      "version:HTTP/1.1", "string:302", "constant:Found",
      "header-name:Set-Cookie", "meta::", "attribute:s", "meta:=", "cookie-value:abc",
      "meta:;", "name:Path", "meta:;", "name:HttpOnly",
    ]);
  });
  it("colours JSON", () => {
    const text = 'HTTP/1.1 200 OK\r\nContent-Type: application/json\r\n\r\n{"a": "x", "n": -1.5e3, "ok": true, "z": null, "l": [1]}';
    expect(roles(text, "response").slice(5)).toEqual([
      "punctuation:{", "property:\"a\"", "meta::", "string:\"x\"", "punctuation:,",
      "property:\"n\"", "meta::", "number:-1.5e3", "punctuation:,",
      "property:\"ok\"", "meta::", "boolean:true", "punctuation:,",
      "property:\"z\"", "meta::", "constant:null", "punctuation:,",
      "property:\"l\"", "meta::", "punctuation:[", "number:1", "punctuation:]", "punctuation:}",
    ]);
  });
  it("colours HTML tags, attributes and comments", () => {
    const text = 'HTTP/1.1 200 OK\r\nContent-Type: text/html\r\n\r\n<!-- c --><a href="/x" hidden>t</a>';
    expect(roles(text, "response").slice(5)).toEqual([
      "comment:<!-- c -->", "punctuation:<", "constant:a", "attribute:href", "meta:=", 'string:"/x"', "attribute:hidden", "punctuation:>",
      "punctuation:</", "constant:a", "punctuation:>",
    ]);
  });
  it("colours form bodies, and leaves unknown bodies alone", () => {
    const form = "POST / HTTP/1.1\r\nContent-Type: application/x-www-form-urlencoded\r\n\r\na=1&b=2";
    expect(roles(form, "request").slice(-7)).toEqual(["name:a", "meta:=", "boolean:1", "meta:&", "name:b", "meta:=", "boolean:2"]);
    const plain = "HTTP/1.1 200 OK\r\nContent-Type: text/plain\r\n\r\n{\"a\": 1}";
    expect(roles(plain, "response").slice(5)).toEqual([]);
  });
  it("survives broken bodies", () => {
    const cut = 'HTTP/1.1 200 OK\r\nContent-Type: application/json\r\n\r\n{"a": "unterminated\n<div class="x';
    expect(() => roles(cut, "response")).not.toThrow();
    const html = "HTTP/1.1 200 OK\r\nContent-Type: text/html\r\n\r\n<div class=\"x\n<!-- open";
    expect(roles(html, "response").at(-1)).toBe("comment:<!-- open");
  });
});

describe("highlight", () => {
  const on: Options = { focus: true, choices: {}, lines: 0 };
  const show = (pieces: Piece[]) =>
    pieces.map((p) => (p.marker ? `{${p.text}}` : p.role ? `<${p.role}>${p.text}` : p.text)).join("|");

  it("keeps the text and the markers as they are", () => {
    const raw = 'HTTP/1.1 200 OK\r\nServer: x\r\nContent-Type: application/json\r\n\r\n{"password": "hunter2", "user": "admin"}';
    const { pieces } = render(messageFromText(raw), "response", on);
    const coloured = highlight(pieces, "response");
    expect(coloured.map((p) => p.text).join("")).toBe(pieces.map((p) => p.text).join(""));
    expect(show(coloured)).toContain('<property>"password"|<meta>:| |<string>"|{[redacted]}|<string>"');
    expect(show(coloured)).toContain("{[1 header hidden]}");
  });
  it("keeps line numbers", () => {
    const raw = "GET / HTTP/1.1\r\nHost: a\r\nX: 1\r\nAccept: b\r\n\r\n";
    const { pieces } = render(messageFromText(raw), "request", on);
    expect(toRows(highlight(pieces, "request")).map((r) => r.number ?? "-")).toEqual(
      toRows(pieces).map((r) => r.number ?? "-"),
    );
  });
});
