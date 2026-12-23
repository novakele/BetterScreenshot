/**
 * Prepare a test Caido for the pictures: a new project whose HTTP History holds
 * four made-up requests on shop.test. Run server.mjs first, and install
 * Exhibit (dist/plugin_package.zip) unless INSTALL=0.
 * Never use a Caido with client data.
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createReplaySession, graphql, installPlugin, rawRequest, routeHost, sendThroughProxy, uninstallPlugin, useNewProject } from "caido-pictures";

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
await pause();
// A JSON response holding a long array, for the Records and Pretty pictures.
await sendThroughProxy({
  url: `${base}/api/orders`,
  headers: { "User-Agent": UA, Accept: "application/json", Authorization: "Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiI5OSJ9.demo-signature", Cookie: "ASP.NET_SessionId=k3v9q2demo" },
});
await pause();
await seedSpray();
await seedTaggedReplay().catch((e) => console.log("tagged Replay seed skipped:", e.message));
console.log('Ready: project "Shop pentest" with requests, an Automate spray, and a tagged Replay session');

/**
 * A Replay session, sent once so it has a response. The as-typed picture then
 * edits its request in the editor (adds a Tagvertor-style tag) so what is on
 * screen differs from what was sent — the only case where Exhibit shows the
 * "Request: Sent / As typed" switch. The editor draft can't be set over GraphQL
 * (it needs an editorState blob), so the edit happens in the picture step.
 */
async function seedTaggedReplay() {
  const host = "shop.test", port = Number(process.env.SHOP_PORT ?? 9081);
  const sent = rawRequest(["GET /search?q=keyboard HTTP/1.1", `Host: ${host}:${port}`, `User-Agent: ${UA}`, "Accept: text/html"]);
  const id = await createReplaySession("Search (tagged)", sent, { host, port });
  await graphql(`mutation($id:ID!){startReplayTask(sessionId:$id){task{replayEntry{id}}}}`, { id });
  await new Promise((r) => setTimeout(r, 1500)); // let the response come back
}

/**
 * An Automate password spray on /account/login: 24 passwords, one of them
 * ("Georgia#2019", the server's SPRAY_HIT) returns 200, the rest 401. Sends a
 * base request, then drives Caido's Automate GraphQL to run the list over the
 * password field.
 */
async function seedSpray() {
  const hit = "Georgia#2019"; // keep in step with SPRAY_HIT in server.mjs
  const list = [
    "Autumn2025!", "Password1!", "Welcome2026", "Spring2026!", "Summer2025!",
    "Company123", "Winter2025!", "Letmein2026", "Changeme1!", "P@ssw0rd",
    "Admin2026!", "Qwerty123!", "Football1!", "Baseball22", "Dragon2026",
    "Sunshine1!", "Michael123", "Georgia#2018", "Monday2026!", "Trustno1!",
    hit, "Hockey2026!", "Liverpool1", "Master2026", // hit is position 21
  ];
  await sendThroughProxy({
    method: "POST", url: `${base}/account/login`,
    headers: { "User-Agent": UA, "Content-Type": "application/x-www-form-urlencoded", Accept: "text/html" },
    body: `user=d.obrien&pass=${hit}`,
  });
  await pause();
  const rl = await graphql(`query{requestsByOffset(limit:50,offset:0){edges{node{id path}}}}`);
  const req = rl.requestsByOffset.edges.map((e) => e.node).find((n) => n.path.startsWith("/account/login"));
  if (!req) throw new Error("spray base request not in history");
  const cs = await graphql(`mutation($i:CreateAutomateSessionInput!){createAutomateSession(input:$i){session{id raw connection{host port isTLS}}}}`, { i: { requestSource: { id: req.id } } });
  const s = cs.createAutomateSession.session;
  const raw = Buffer.from(s.raw, "base64").toString("latin1");
  const start = raw.indexOf(hit);
  if (start < 0) throw new Error("password not found in raw");
  const settings = {
    closeConnection: false, concurrency: { delay: 0, workers: 4 }, extractors: [],
    payloads: [{ options: { simpleList: { list } }, preprocessors: [] }],
    placeholders: [{ start, end: start + hit.length }],
    redirect: { max: 0, strategy: "NEVER" }, retryOnFailure: { backoff: 0, maximumRetries: 0 },
    strategy: "ALL", updateContentLength: true,
  };
  await graphql(`mutation($id:ID!,$in:UpdateAutomateSessionInput!){updateAutomateSession(id:$id,input:$in){session{id}}}`, { id: s.id, in: { connection: { host: s.connection.host, port: s.connection.port, isTLS: s.connection.isTLS }, raw: s.raw, settings } });
  const st = await graphql(`mutation($id:ID!){startAutomateTask(automateSessionId:$id){automateTask{entry{id}}}}`, { id: s.id });
  const entryId = st.startAutomateTask.automateTask.entry.id;
  for (let i = 0; i < 40; i++) {
    const c = await graphql(`query($id:ID!){automateEntry(id:$id){requests{count{value}}}}`, { id: entryId });
    if (c.automateEntry.requests.count.value >= list.length) break;
    await new Promise((r) => setTimeout(r, 400));
  }
}

/** The same made-up bytes at every run. */
function madeUpBytes(n) {
  let seed = 3;
  return Buffer.alloc(n, 0).map(() => {
    seed = (seed * 1103515245 + 12345) % 2 ** 31;
    return seed >> 16;
  });
}
