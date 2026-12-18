/**
 * Prepare a test Caido for the pictures: a new project whose HTTP History holds
 * four made-up requests on shop.test. Run server.mjs first, and install
 * BetterScreenshot (dist/plugin_package.zip) unless INSTALL=0.
 * Never use a Caido with client data.
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import { installPlugin, routeHost, sendThroughProxy, uninstallPlugin, useNewProject } from "./lib/caido.mjs";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const base = `http://shop.test:${process.env.SHOP_PORT ?? 9081}`;
await routeHost("shop.test", process.env.SHOP_IP ?? "127.0.0.1");
await useNewProject("Shop pentest");
if (process.env.INSTALL !== "0") {
  await uninstallPlugin("betterscreenshot");
  console.log("Installed", (await installPlugin(path.join(repo, "dist/plugin_package.zip"))).version);
}

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";
const pause = () => new Promise((r) => setTimeout(r, 1000)); // distinct times in History

await sendThroughProxy({ url: `${base}/search?q=keyboard`, headers: { "User-Agent": UA, Accept: "text/html", Cookie: "ASP.NET_SessionId=k3v9q2demo; theme=dark" } });
await pause();
await sendThroughProxy({
  method: "POST", url: `${base}/login?ReturnUrl=%2Fadmin`,
  headers: {
    "User-Agent": UA, Accept: "text/html,application/xhtml+xml", "Accept-Language": "en-CA,en;q=0.9",
    Cookie: "ASP.NET_SessionId=k3v9q2demo; __cf_bm=cfdemo; _ga=GA1.2.3; theme=dark",
    Origin: base, Referer: `${base}/login`, "Content-Type": "application/x-www-form-urlencoded",
  },
  body: `__VIEWSTATE=${encodeURIComponent(madeUpBytes(1500).toString("base64"))}&__EVENTVALIDATION=x9Kq2&user=admin%27+OR+1%3D1--&pass=hunter2`,
});
await pause();
await sendThroughProxy({
  url: `${base}/api/orders/1042`,
  headers: { "User-Agent": UA, Accept: "application/json", Authorization: "Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiI5OSJ9.demo-signature", Cookie: "ASP.NET_SessionId=k3v9q2demo" },
});
await pause();
await sendThroughProxy({
  url: `${base}/search?q=%3Cscript%3Ealert(document.domain)%3C%2Fscript%3E`,
  headers: { "User-Agent": UA, Accept: "text/html", "Accept-Language": "en-CA,en;q=0.9", Cookie: "ASP.NET_SessionId=k3v9q2demo; theme=dark; _ga=GA1.2.3", Referer: `${base}/search?q=keyboard` },
});
console.log('Ready: project "Shop pentest" with 4 requests in HTTP History');

/** The same made-up bytes at every run. */
function madeUpBytes(n) {
  let seed = 3;
  return Buffer.alloc(n, 0).map(() => {
    seed = (seed * 1103515245 + 12345) % 2 ** 31;
    return seed >> 16;
  });
}
