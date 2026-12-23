/**
 * Test server for the pictures: fixed, made-up responses on shop.test.
 * One request per connection, answered exactly as written below.
 *
 *   HOST=127.0.0.1 PORT=9081 node server.mjs
 */
import net from "node:net";

const host = process.env.HOST ?? "127.0.0.1";
const port = Number(process.env.PORT ?? 9081);

const response = (status, headers, body = "") =>
  [`HTTP/1.1 ${status}`, ...headers, `Content-Length: ${Buffer.byteLength(body)}`].join("\r\n") + "\r\n\r\n" + body;

// The one password a spray "finds". Keep in step with the list in prepare.mjs.
const SPRAY_HIT = "Georgia#2019";

function answer(path, body = "") {
  const url = new URL(path, "http://shop.test");
  // A password-spray target: 200 for the one correct password, 401 otherwise.
  if (url.pathname === "/account/login") {
    const pass = new URLSearchParams(body).get("pass") ?? "";
    if (pass === SPRAY_HIT)
      return response("200 OK", [
        "Server: nginx/1.25", "Content-Type: text/html; charset=utf-8",
        "Set-Cookie: session=eyJ1Ijoid2lsc29uIn0-demo; path=/; HttpOnly",
        "Cache-Control: no-store",
      ], `<!DOCTYPE html>\n<title>Dashboard</title>\n<h1>Welcome back, d.obrien</h1>\n<p>You have 3 pending approvals.</p>\n`);
    return response("401 Unauthorized", [
      "Server: nginx/1.25", "Content-Type: text/html; charset=utf-8",
      "WWW-Authenticate: FormsAuth", "Cache-Control: no-store",
    ], `<!DOCTYPE html>\n<title>Sign in</title>\n<p class="error">Invalid username or password.</p>\n`);
  }
  if (url.pathname === "/search") {
    const q = url.searchParams.get("q") ?? "";
    const body = `<!DOCTYPE html>\n<html lang="en">\n<head>\n  <meta charset="utf-8">\n  <title>Search - Shop</title>\n  <link rel="stylesheet" href="/static/site.css">\n</head>\n<body>\n  <!-- results -->\n  <form action="/search" method="get">\n    <input type="search" name="q" value="">\n  </form>\n  <h1>No results for ${q}</h1>\n  <p class="hint">Check the spelling, or try another word.</p>\n</body>\n</html>\n`;
    return response("200 OK", ["Content-Type: text/html; charset=utf-8", "X-Frame-Options: DENY", "Cache-Control: no-store", "Server: nginx"], body);
  }
  // A long JSON array on one line: for Pretty (reformat) and Records (slice).
  if (url.pathname === "/api/orders") {
    const names = ["Alex Martin", "Riley Chen", "Jordan Lee", "Sam Patel", "Casey Kim", "Dana Flores", "Morgan Ali", "Jamie Novak", "Taylor Reed", "Quinn Diaz"];
    const statuses = ["shipped", "pending", "shipped", "refunded", "shipped", "cancelled"];
    const orders = Array.from({ length: 30 }, (_, i) => ({
      id: 1042 + i,
      customer: { id: 70 + i, name: names[i % names.length], email: `${names[i % names.length].toLowerCase().replace(" ", ".")}@shop.test` },
      total: Number((29.99 + i * 7.5).toFixed(2)),
      status: statuses[i % statuses.length],
    }));
    const body = JSON.stringify({ data: { orders, totalCount: orders.length } });
    return response("200 OK", ["Content-Type: application/json", "Server: nginx", "X-Request-Id: 9c2a-f731"], body);
  }
  if (url.pathname.startsWith("/api/orders/")) {
    // Minified on purpose, so Pretty has something to reformat.
    const body = JSON.stringify({
      id: 1042, customer: { id: 77, name: "Alex Martin", email: "alex.martin@shop.test" },
      items: [{ sku: "KB-104", qty: 1, price: 89.99 }], total: 89.99, paid: true, coupon: null, status: "shipped",
    });
    return response("200 OK", ["Content-Type: application/json", "Server: nginx", "X-Request-Id: 7f3a-91c2"], body);
  }
  if (url.pathname === "/login")
    return response("302 Found", [
      "Server: nginx/1.25", "Date: Wed, 17 Dec 2026 22:00:00 GMT",
      "Set-Cookie: ASP.NET_SessionId=eyJhbGciOi-demo-token; path=/; HttpOnly", "Set-Cookie: __cf_bm=abc123; path=/",
      "Location: /admin", "Cache-Control: no-cache", "X-Frame-Options: DENY", "Content-Type: text/html; charset=utf-8",
    ]);
  return response("200 OK", ["Content-Type: text/plain"], "ok");
}

net.createServer((socket) => {
  let data = Buffer.alloc(0);
  socket.on("data", (chunk) => {
    data = Buffer.concat([data, chunk]);
    const end = data.indexOf("\r\n\r\n");
    if (end < 0) return;
    const head = data.subarray(0, end).toString();
    const length = Number(/content-length: *(\d+)/i.exec(head)?.[1] ?? 0);
    if (data.length - end - 4 < length) return;
    const body = data.subarray(end + 4, end + 4 + length).toString();
    socket.end(answer(head.split(" ")[1], body));
  });
  socket.on("error", () => {});
}).listen(port, host, () => console.log(`Test server on http://${host}:${port}`));
