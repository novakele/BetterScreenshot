import { messageFromText } from "shared";
import { describe, expect, it } from "vitest";

import { isSecret, type Options, type Piece, render, toRows } from "../src/focus";

const text = (pieces: Piece[]) =>
  pieces.map((p) => (p.marker && p.text !== "" ? `{${p.text}}` : p.text)).join("");
const on: Options = { focus: true, choices: {}, lines: 0 };
const off: Options = { focus: false, choices: {}, lines: 0 };

const REQUEST = [
  "POST /login?next=%2Fadmin HTTP/1.1",
  "Host: shop.test",
  "User-Agent: Mozilla/5.0",
  "Cookie: a=1; pref=abc; c=3",
  "Content-Type: application/x-www-form-urlencoded",
  "Accept: */*",
  "",
  `state=${"A".repeat(80)}&user=admin`,
].join("\r\n");

const RESPONSE = [
  "HTTP/1.1 302 Found",
  "Server: nginx",
  "Set-Cookie: pref=new; HttpOnly",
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
    expect(choices.map((c) => [c.key, c.mode])).toEqual([
      ["request:header:host", "show"],
      ["request:header:user-agent", "hide"],
      ["request:cookie:a", "hide"],
      ["request:cookie:pref", "hide"],
      ["request:cookie:c", "hide"],
      ["request:header:content-type", "show"],
      ["request:header:accept", "hide"],
      ["param:next", "show"],
      ["param:state", "shorten"],
      ["param:user", "show"],
    ]);
  });
  it("shows picked cookies and counts the others", () => {
    const options = { ...on, choices: { "request:cookie:pref": "show" as const } };
    const shown = text(render(messageFromText(REQUEST), "request", options).pieces);
    expect(shown).toContain("Cookie: pref=abc; {[2 cookies hidden]}\r\n");
    expect(shown).toContain("{[2 headers hidden]}");
  });
  it("lets the user hide an automatic header", () => {
    const options = { ...on, choices: { "request:header:host": "hide" as const } };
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
      "pref",
      "track",
    ]);
  });
  it("shortens long values in response bodies too", () => {
    const long = RESPONSE.replace("line 1", "x".repeat(100));
    expect(text(render(messageFromText(long), "response", on).pieces)).toContain("{[100 characters hidden]}");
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
    expect(text(pieces)).toBe(`HTTP/1.1 200 OK\r\n\r\n${"y".repeat(400)}\n{[600 more characters hidden]}`);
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
    expect(text(render(m, "response", off).pieces)).toBe("HTTP/1.1 200 OK\r\n\r\nabc\r\n{[cut: too long to show]}");
  });
});

describe("parts", () => {
  const VS = "A".repeat(80);
  const FORM = `POST /p?id=7 HTTP/1.1\r\nHost: a\r\nContent-Type: application/x-www-form-urlencoded\r\n\r\n__VIEWSTATE=${VS}&a=1&b=2&user=admin`;
  const run = (choices: Options["choices"], raw = FORM, part: "request" | "response" = "request") =>
    text(render(messageFromText(raw), part, { ...on, choices }).pieces);

  it("shortens, hides or shows a parameter by name", () => {
    expect(run({ "param:a": "shorten" })).toContain("a={[1 character hidden]}&b=2");
    expect(run({ "param:a": "hide" })).toContain("{[80 characters hidden]}&{[1 parameter hidden]}&b=2&user=admin");
    expect(run({ "param:__viewstate": "show" })).toContain(`__VIEWSTATE=${VS}&a=1`);
  });
  it("counts hidden neighbours once", () => {
    expect(run({ "param:a": "hide", "param:b": "hide" })).toContain("&{[2 parameters hidden]}&user=admin");
  });
  it("applies to the query", () => {
    expect(run({ "param:id": "shorten" })).toContain("POST /p?id={[1 character hidden]} HTTP/1.1");
  });
  it("finds the parameter in a response that quotes the request", () => {
    const echo = `HTTP/1.1 200 OK\r\nContent-Type: application/json\r\n\r\n{"body": "__VIEWSTATE=${VS.slice(0, 10)}&user=admin"}`;
    expect(run({ "param:__viewstate": "shorten" }, echo, "response")).toContain('"body": "__VIEWSTATE={[10 characters hidden]}&user=admin"');
  });
  it("shortens and hides JSON keys, strings and objects", () => {
    const json = 'HTTP/1.1 200 OK\r\nContent-Type: application/json\r\n\r\n{\n  "token": "abcdef",\n  "user": {"id": 1, "roles": ["a", "b"]},\n  "ok": true\n}';
    expect(run({ "param:token": "shorten" }, json, "response")).toContain('"token": "{[6 characters hidden]}",');
    expect(run({ "param:user": "shorten" }, json, "response")).toContain(`"user": {[${'{"id": 1, "roles": ["a", "b"]}'.length} characters hidden]},`);
    expect(run({ "param:user": "hide" }, json, "response")).toContain('"token": "{[redacted]}",\n  {[1 parameter hidden]}\n  "ok": true');
  });
  it("lists JSON keys and form fields with their automatic choice", () => {
    const json = `HTTP/1.1 200 OK\r\nContent-Type: application/json\r\n\r\n{"short": "x", "long": "${"y".repeat(70)}"}`;
    const { choices } = render(messageFromText(json), "response", on);
    expect(choices.filter((c) => c.kind === "param").map((c) => [c.label, c.automatic])).toEqual([
      ["short", "show"],
      ["long", "shorten"],
    ]);
  });
  it("shortens a header or a cookie value", () => {
    expect(run({ "request:header:content-type": "shorten" })).toContain("Content-Type: {[33 characters hidden]}");
    const raw = "GET / HTTP/1.1\r\nHost: a\r\nCookie: s=secret; t=1\r\n\r\n";
    expect(run({ "request:cookie:s": "shorten" }, raw)).toContain("Cookie: s={[6 characters hidden]}; {[1 cookie hidden]}");
  });
  it("ignores choices without Focus", () => {
    const shown = text(render(messageFromText(FORM), "request", { ...off, choices: { "param:a": "hide" } }).pieces);
    expect(shown).toBe(FORM);
  });
});

describe("line numbers", () => {
  const numbers = (raw: string, options: Options, part: "request" | "response" = "request") =>
    toRows(render(messageFromText(raw), part, options).pieces).map(
      (r) => `${r.number ?? "-"} ${r.pieces.map((p) => (p.marker ? `{${p.text}}` : p.text)).join("")}`,
    );
  it("numbers every line as in the original", () => {
    expect(numbers("GET / HTTP/1.1\r\nHost: a\r\n\r\nbody", off)).toEqual([
      "1 GET / HTTP/1.1",
      "2 Host: a",
      "3 ",
      "4 body",
    ]);
  });
  it("jumps over hidden headers, and leaves markers unnumbered", () => {
    expect(numbers(REQUEST, on)).toEqual([
      "1 POST /login?next=%2Fadmin HTTP/1.1",
      "2 Host: shop.test",
      "5 Content-Type: application/x-www-form-urlencoded",
      "- {[3 headers hidden]}",
      "7 ",
      "8 state={[80 characters hidden]}&user=admin",
    ]);
  });
  it("jumps over hidden JSON lines", () => {
    const json = 'HTTP/1.1 200 OK\r\n\r\n{\n  "a": {\n    "b": 1\n  },\n  "c": 2\n}';
    expect(numbers(json, { ...on, choices: { "param:a": "hide" } }, "response").slice(2)).toEqual([
      "3 {",
      "4   {[1 parameter hidden]}",
      "7   \"c\": 2",
      "8 }",
    ]);
  });
  it("leaves the trimmed tail unnumbered", () => {
    const rows = numbers(RESPONSE, { ...off, lines: 2 }, "response");
    expect(rows.slice(-3)).toEqual(["9 line 1", "10 line 2", "- {[2 more lines hidden]}"]);
  });
});

describe("redact", () => {
  const raw = [
    "POST /api/login?api_key=k123&page=2 HTTP/1.1",
    "Host: shop.test",
    "Authorization: Bearer eyJhbGciOiJIUzI1NiJ9.e30.sig",
    "Cookie: theme=dark; ASP.NET_SessionId=abc123",
    "Content-Type: application/json",
    "",
    '{"user": "admin", "password": "hunter2", "token_type": "bearer"}',
  ].join("\r\n");
  const set = "HTTP/1.1 200 OK\r\nSet-Cookie: sess=s3cr3t; Path=/; HttpOnly\r\nContent-Type: text/plain\r\n\r\nok";
  const shown = (r: string, options: Options, part: "request" | "response" = "request") =>
    text(render(messageFromText(r), part, options).pieces);

  it("guesses which names hold secrets", () => {
    const yes = ["password", "passwd", "access_token", "apiKey", "X-API-Key", "ASP.NET_SessionId", "PHPSESSID", "X-Auth-Token", "client_secret", "__RequestVerificationToken", "jwt", "sessionid"];
    const no = ["user", "token_type", "author", "page", "__VIEWSTATE", "expires_in", "keyboard", "Content-Type", "session_name"];
    expect(yes.filter((n) => !isSecret(n))).toEqual([]);
    expect(no.filter((n) => isSecret(n))).toEqual([]);
  });
  it("redacts secrets by default, keeping names and the auth scheme", () => {
    const out = shown(raw, on);
    expect(out).toContain("?api_key={[redacted]}&page=2 HTTP/1.1");
    expect(out).toContain("Authorization: Bearer {[redacted]}");
    expect(out).toContain("Cookie: ASP.NET_SessionId={[redacted]}; {[1 cookie hidden]}");
    expect(out).toContain('"password": "{[redacted]}", "token_type": "bearer"');
  });
  it("redacts even with Focus off, and hides nothing else", () => {
    const out = shown(raw, off);
    expect(out).toContain("Authorization: Bearer {[redacted]}");
    expect(out).toContain("Cookie: theme=dark; ASP.NET_SessionId={[redacted]}");
    expect(out).toContain('"password": "{[redacted]}"');
    expect(out).toContain('"user": "admin"');
  });
  it("shows a secret when the user asks", () => {
    const out = shown(raw, { ...off, choices: { "request:header:authorization": "show", "param:password": "show" } });
    expect(out).toContain("Authorization: Bearer eyJhbGciOiJIUzI1NiJ9.e30.sig");
    expect(out).toContain('"password": "hunter2"');
  });
  it("redacts anything the user picks, without its length", () => {
    expect(shown(raw, { ...on, choices: { "param:user": "redact" } })).toContain('"user": "{[redacted]}"');
    expect(shown(raw, { ...on, choices: { "request:header:host": "redact" } })).toContain("Host: {[redacted]}");
  });
  it("keeps the separator after a redacted value in quoted text", () => {
    const echo = 'HTTP/1.1 200 OK\r\nContent-Type: application/json\r\n\r\n{"Cookie": "ASP.NET_SessionId=abc123; theme=dark"}';
    expect(shown(echo, on, "response")).toContain('"Cookie": "ASP.NET_SessionId={[redacted]}; theme=dark"');
  });
  it("keeps Set-Cookie attributes", () => {
    expect(shown(set, on, "response")).toContain("Set-Cookie: sess={[redacted]}; Path=/; HttpOnly");
  });
  it("lists secrets as automatically redacted", () => {
    const { choices } = render(messageFromText(raw), "request", on);
    expect(choices.filter((c) => c.automatic === "redact").map((c) => c.key)).toEqual([
      "request:header:authorization",
      "request:cookie:asp.net_sessionid",
      "param:api_key",
      "param:password",
    ]);
  });
});

describe("pretty", () => {
  const API = [
    "POST /graphql HTTP/1.1",
    "Host: shop.test",
    "Content-Type: application/json",
    "",
    '{"query":"query { me { email } }","password":"hunter2","id":12345678901234567890}',
  ].join("\r\n");
  const HTML = [
    "HTTP/1.1 200 OK",
    "Content-Type: text/html",
    "",
    "<ul><li>a</li><li>b</li></ul>",
  ].join("\r\n");

  it("formats the body, says so, and keeps redacting", () => {
    const shown = text(render(messageFromText(API), "request", { ...on, pretty: true }).pieces);
    expect(shown).toContain("{[body formatted]}\r\n{\n");
    expect(shown).toContain('  "password": "{[redacted]}",');
    expect(shown).toContain('  "id": 12345678901234567890');
    expect(shown).toContain('  "query": "query {\n    me {\n      email\n    }\n  }",');
  });

  it("is off unless asked for, part by part", () => {
    const raw = text(render(messageFromText(HTML), "response", off).pieces);
    expect(raw).toBe(HTML);
    const pretty = text(render(messageFromText(HTML), "response", { ...off, pretty: true }).pieces);
    expect(pretty).toBe(
      "HTTP/1.1 200 OK\r\nContent-Type: text/html\r\n\r\n{[body formatted]}\r\n<ul>\n  <li>a</li>\n  <li>b</li>\n</ul>",
    );
  });

  it("numbers the formatted lines, not the note", () => {
    const rows = toRows(render(messageFromText(HTML), "response", { ...off, pretty: true }).pieces);
    expect(rows.map((r) => r.number)).toEqual([1, 2, 3, undefined, 4, 5, 6, 7]);
  });

  it("trims the formatted lines", () => {
    const shown = text(
      render(messageFromText(HTML), "response", { ...off, lines: 2, pretty: true }).pieces,
    );
    expect(shown).toContain("<ul>\n  <li>a</li>");
    expect(shown).not.toContain("<li>b</li>");
  });

  it("says when JSON cannot be formatted and shows it as it is", () => {
    const broken = API.replace(/\}$/, "");
    const shown = text(render(messageFromText(broken), "request", { ...off, pretty: true }).pieces);
    expect(shown).toContain("{[not formatted: invalid JSON]}\r\n");
    expect(shown).toContain('"id":12345678901234567890');
  });

  it("leaves a form body alone", () => {
    expect(text(render(messageFromText(REQUEST), "request", { ...off, pretty: true }).pieces)).toBe(REQUEST);
  });
});

describe("ASP.NET sign-in cookies", () => {
  it("are secrets", () => {
    for (const name of [".ASPXAUTH", ".AspNetCore.Identity.Application", ".AspNetCore.Cookies", ".AspNetCore.Antiforgery.Xy7"])
      expect(isSecret(name), name).toBe(true);
    expect(isSecret(".AspNetCore.Culture")).toBe(false);
  });
});
