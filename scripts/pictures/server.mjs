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

function answer(path) {
  const url = new URL(path, "http://shop.test");
  if (url.pathname === "/search") {
    const q = url.searchParams.get("q") ?? "";
    const body = `<!DOCTYPE html>\n<html lang="en">\n<head>\n  <meta charset="utf-8">\n  <title>Search - Shop</title>\n  <link rel="stylesheet" href="/static/site.css">\n</head>\n<body>\n  <!-- results -->\n  <form action="/search" method="get">\n    <input type="search" name="q" value="">\n  </form>\n  <h1>No results for ${q}</h1>\n  <p class="hint">Check the spelling, or try another word.</p>\n</body>\n</html>\n`;
    return response("200 OK", ["Content-Type: text/html; charset=utf-8", "X-Frame-Options: DENY", "Cache-Control: no-store", "Server: nginx"], body);
  }
  if (url.pathname.startsWith("/api/orders/")) {
    const body = JSON.stringify({
      id: 1042, customer: { id: 77, name: "Alex Martin", email: "alex.martin@shop.test" },
      items: [{ sku: "KB-104", qty: 1, price: 89.99 }], total: 89.99, paid: true, coupon: null, status: "shipped",
    }, null, 2);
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
    socket.end(answer(head.split(" ")[1]));
  });
  socket.on("error", () => {});
}).listen(port, host, () => console.log(`Test server on http://${host}:${port}`));
