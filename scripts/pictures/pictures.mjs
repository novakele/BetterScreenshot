/**
 * Retake Exhibit's README pictures into docs/images/.
 *
 *   node pictures.mjs              every picture, after prepare.mjs
 *   node pictures.mjs take focus   only these steps
 *
 * Steps: menu window take focus parts examples annotate automate profiles pretty
 * records secrets astyped. Each starts from the default settings.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  click,
  mark,
  move,
  openCaido,
  recorder,
  unmark,
} from "caido-pictures";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const out = (name) => path.join(repo, "docs/images", name);
const SIZE = { width: 1280, height: 720 };
const { context, page: p, go, testid: t } = await openCaido({ viewport: SIZE });

const row = (text) => p.getByText(new RegExp(`^${text.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")}`)).filter({ visible: true }).first();
const press = async (id, value) => { await t(`${id}-${value}`).click(); await p.waitForTimeout(250); };
const imageOpen = async (open) => {
  if ((await t("image-section").getAttribute("aria-expanded") === "true") !== open) await t("image-section").click();
  await p.waitForTimeout(300);
};
const close = async () => { await p.keyboard.press("Escape"); await p.waitForTimeout(400); };
/** Delete every saved profile, so each picture starts the same. */
const clearProfiles = async () => {
  while ((await t("profile-select").locator("option").count()) > 1) {
    await t("profile-select").selectOption({ index: 1 });
    await p.waitForTimeout(150);
    await t("profile-delete").click();
    await p.waitForTimeout(150);
  }
};
/** Right-click a History row → Plugins → Exhibit → Take a screenshot; `rec` moves the mouse visibly. */
async function openShot(name, rec = false) {
  const r = row(name);
  if (rec) await move(p, r);
  await r.click({ button: "right" }); await p.waitForTimeout(500);
  for (const item of ["Plugins", "Exhibit"]) {
    const m = p.getByRole("menuitem", { name: item }).first();
    if (rec) await move(p, m); else await m.hover();
    await p.waitForTimeout(300);
  }
  const take = p.getByRole("menuitem", { name: "Take a screenshot" }).first();
  if (rec) await click(p, take); else await take.click();
  await p.waitForTimeout(1800);
}
/** Open the Automate results window from a History row's Exhibit menu. */
async function openAutomate() {
  await go("/http-history"); await p.waitForTimeout(800);
  await row("/account/login").click({ button: "right" }); await p.waitForTimeout(500);
  for (const item of ["Plugins", "Exhibit"]) { await p.getByRole("menuitem", { name: item }).first().hover(); await p.waitForTimeout(300); }
  await p.getByRole("menuitem", { name: "Screenshot Automate results" }).first().click(); await p.waitForTimeout(2200);
}
/** Save the preview image itself, as Save would. */
async function savePreview(file) {
  const src = await t("shot-preview").getAttribute("src");
  fs.writeFileSync(file, Buffer.from(src.split(",")[1], "base64"));
}
const dialogCrop = async () => {
  const b = await p.getByRole("dialog").first().boundingBox();
  const x = Math.max(0, Math.round(b.x) - 10);
  return { x, y: 0, w: Math.min(SIZE.width - x, Math.round(b.width) + 20) & ~1, h: SIZE.height };
};
const scrollTop = () => p.evaluate(() => {
  for (const e of document.querySelectorAll("[role=dialog] *"))
    if (e.scrollHeight > e.clientHeight + 5 && getComputedStyle(e).overflowY !== "visible") e.scrollTop = 0;
});
const toPreview = async () => { await t("shot-preview").evaluate((e) => e.scrollIntoView({ block: "start", behavior: "smooth" })); await p.waitForTimeout(700); };

/** The settings a new user has. */
async function defaults() {
  await go("/http-history"); await p.waitForTimeout(800);
  await openShot("/login?ReturnUrl");
  await clearProfiles();
  await t("show-both").click(); await t("layout-stacked").click();
  await press("match", true); await press("focus", true); await press("pretty-request", true); await press("pretty-response", true);
  await t("lines").fill("30"); await t("lines").press("Enter");
  await imageOpen(true);
  for (const id of ["numbers", "colours", "shot-frame"]) await press(id, true);
  await t("columns").fill("120"); await t("columns").press("Enter"); await t("shot-dark").click();
  await imageOpen(false);
  await t("parts-button").click(); await press("size", false); await press("time", false); await t("reset").click(); await t("parts-back").click();
  await close();
}

const steps = {
  /** menu.png, example.png. */
  async menu() {
    await row("/login?ReturnUrl").click(); await p.waitForTimeout(600);
    await row("/login?ReturnUrl").click({ button: "right" }); await p.waitForTimeout(500);
    for (const item of ["Plugins", "Exhibit", "Take a screenshot"]) { await p.getByRole("menuitem", { name: item }).first().hover(); await p.waitForTimeout(400); }
    await p.screenshot({ path: out("menu.png") });
    await p.getByRole("menuitem", { name: "Take a screenshot" }).first().click(); await p.waitForTimeout(2000);
    await savePreview(out("example.png")); await close();
  },

  /** window.png: every control, numbered as in the README table. */
  async window() {
    await p.setViewportSize({ width: 1280, height: 1320 });
    await openShot("/login?ReturnUrl"); await imageOpen(true); await p.waitForTimeout(800);
    // Seed a profile so the dropdown (control 1) shows: it is hidden when there are none.
    await t("profile-new").click(); await t("profile-name").fill("Report"); await t("profile-save").click(); await p.waitForTimeout(300);
    const marks = [["profile-select", 1], ["show", 2], ["layout", 3], ["match", 4],
      ["pretty-request", 5], ["pretty-response", ""], ["lines", 6], ["focus", 7], ["parts-button", 8],
      ["columns", 9], ["numbers", 10], ["colours", 11], ["shot", 12], ["shot-frame", 13],
      ["annotate", 14], ["shot-copy", 15], ["shot-save", 16]];
    for (const [id, n] of marks) await mark(p, t(id), String(n), "right");
    await p.mouse.move(640, 1315); await p.screenshot({ path: out("window.png") }); await unmark(p);
    await imageOpen(false); await close(); await p.setViewportSize(SIZE);
  },

  /** take.gif: from the right-click to Copy and Save. */
  async take() {
    const r = recorder(p, out("take.gif")); await r.start();
    await r.caption("1. Right-click a request in HTTP History, Search or Replay"); await p.waitForTimeout(900);
    await openShot("/login?ReturnUrl", true);
    await r.caption("2. The image is ready: secrets redacted, noise hidden"); await move(p, t("shot-preview")); await toPreview(); await p.waitForTimeout(2200);
    await scrollTop(); await p.waitForTimeout(400);
    await r.caption("3. Copy it into your report, or Save a PNG"); await move(p, t("shot-copy")); await p.waitForTimeout(700); await move(p, t("shot-save")); await p.waitForTimeout(1500);
    await r.caption(""); await p.waitForTimeout(300); await r.stop({ width: 900 }); await close();
  },

  /** focus.gif: the same request without and with Focus. */
  async focus() {
    await openShot("/login?ReturnUrl"); await press("focus", false); await p.waitForTimeout(800);
    const r = recorder(p, out("focus.gif")); await r.start();
    await r.caption("Without Focus: every header, every cookie, and a long ViewState"); await toPreview(); await p.waitForTimeout(2200);
    await scrollTop(); await p.waitForTimeout(300);
    await r.caption("Focus keeps what a finding needs"); await click(p, t("focus-true")); await p.waitForTimeout(600); await toPreview(); await p.waitForTimeout(1200);
    await r.caption("Grey notes say what was left out, and line numbers jump over it"); await p.waitForTimeout(3200);
    await r.caption(""); await p.waitForTimeout(300); await r.stop({ width: 820, crop: await dialogCrop() }); await scrollTop(); await close();
  },

  /** parts.gif: redact one value, hide another. */
  async parts() {
    await openShot("/api/orders/1042");
    const r = recorder(p, out("parts.gif")); await r.start();
    await r.caption("Parts lists every header, cookie, parameter and JSON key"); await click(p, t("parts-button")); await p.waitForTimeout(1500);
    await move(p, t("parts-filter")); await t("parts-filter").fill("email"); await p.evaluate(() => document.activeElement?.blur()); await p.waitForTimeout(400);
    await r.caption("Redact a value: the name stays, the value and its length are gone");
    await click(p, t("part-param:email").getByTestId("mode-redact")); await toPreview(); await p.waitForTimeout(2600);
    await scrollTop(); await p.waitForTimeout(300);
    await t("parts-filter").fill(""); await move(p, t("parts-filter")); await t("parts-filter").fill("items"); await p.evaluate(() => document.activeElement?.blur()); await p.waitForTimeout(400);
    await r.caption("Hide what does not matter: a grey note says it was there");
    await click(p, t("part-param:items").getByTestId("mode-hide")); await toPreview(); await p.waitForTimeout(2600);
    await scrollTop(); await p.waitForTimeout(300);
    await t("reset").click(); await t("parts-back").click(); await r.caption(""); await p.waitForTimeout(300);
    await r.stop({ width: 720, crop: await dialogCrop() }); await close();
  },

  /** example-side.png, example-light.png: images straight from the preview. */
  async examples() {
    await openShot("/search?q=%3C"); await t("layout-side").click(); await p.waitForTimeout(1200);
    await savePreview(out("example-side.png")); await t("layout-stacked").click(); await close();
    await openShot("/api/orders/1042");
    await t("parts-button").click(); await press("size", true); await press("time", true); await t("parts-back").click();
    await imageOpen(true); await t("shot-light").click(); await p.waitForTimeout(1200);
    await savePreview(out("example-light.png")); await t("shot-dark").click(); await imageOpen(false); await close();
  },

  /** annotate.gif: box a value and caption it, then drop a standalone label. */
  async annotate() {
    await openShot("/login?ReturnUrl"); await press("annotate", true); await p.waitForTimeout(300);
    await toPreview(); await p.waitForTimeout(400);
    const b = await t("shot-preview").boundingBox();
    const at = (fx, fy) => [b.x + b.width * fx, b.y + b.height * fy];
    const slow = async (x0, y0, x1, y1, grab = 300) => {
      await p.mouse.move(x0, y0); await p.waitForTimeout(grab); await p.mouse.down();
      for (let i = 1; i <= 10; i++) { await p.mouse.move(x0 + (x1 - x0) * i / 10, y0 + (y1 - y0) * i / 10); await p.waitForTimeout(45); }
      await p.mouse.up(); await p.waitForTimeout(900);
    };
    const drop = async (x, y) => { await p.mouse.move(x, y); await p.waitForTimeout(250); await p.mouse.down(); await p.mouse.up(); await p.waitForTimeout(700); };
    const type = async (s) => { await t("ann-label").fill(s); await p.evaluate(() => document.activeElement?.blur()); await p.waitForTimeout(300); };
    const r = recorder(p, out("annotate.gif")); await r.start();
    await r.caption("Turn on Annotate and, with the Box tool, drag to box your evidence"); await p.waitForTimeout(700);
    const [x1, y1] = at(0.08, 0.44), [x2, y2] = at(0.64, 0.56);
    await slow(x1, y1, x2, y2);
    await r.caption("Caption the box in the Label field — what it marks");
    await type("Reflected payload"); await toPreview(); await p.waitForTimeout(1900);
    await scrollTop(); await p.waitForTimeout(300);
    await r.caption("Switch to the Text tool and click to drop a standalone label");
    await t("annotate-tool-text").click(); await p.waitForTimeout(300);
    const [lx, ly] = at(0.3, 0.76); await drop(lx, ly);
    await type("No auth required"); await toPreview(); await p.waitForTimeout(1600);
    await r.caption("Drag it anywhere; Copy and Save bake it all into the image");
    await slow(lx, ly, ...at(0.56, 0.82));
    await p.waitForTimeout(1600);
    await r.caption(""); await p.waitForTimeout(300);
    await r.stop({ width: 820, crop: await dialogCrop() }); await scrollTop(); await close();
  },

  /** automate.png: a password spray, framed on the one row that worked. */
  async automate() {
    await openAutomate();
    await t("automate-from").fill("18"); await t("automate-from").press("Enter"); await p.waitForTimeout(300);
    await t("automate-to").fill("23"); await t("automate-to").press("Enter"); await p.waitForTimeout(700);
    await imageOpen(true);
    for (const id of ["colours", "shot-frame"]) await press(id, true);
    await t("shot-dark").click(); await imageOpen(false); await p.waitForTimeout(600);
    await savePreview(out("automate.png")); await close();
  },

  /** profiles.png: the Profiles control with two saved presets. */
  async profiles() {
    await openShot("/api/orders/1042"); await imageOpen(false); await p.waitForTimeout(300);
    await t("profile-new").click(); await t("profile-name").fill("Report (light)"); await t("profile-save").click(); await p.waitForTimeout(300);
    await imageOpen(true); await t("shot-light").click(); await imageOpen(false);
    await t("profile-new").click(); await t("profile-name").fill("Dark, full detail"); await t("profile-save").click(); await p.waitForTimeout(300);
    await t("profile-select").selectOption({ label: "Report (light)" }); await p.waitForTimeout(400);
    const sec = await t("profile-select").evaluateHandle((e) => e.closest("section"));
    const box = await sec.asElement().boundingBox();
    const pad = 12;
    await p.screenshot({ path: out("profiles.png"), clip: { x: Math.max(0, Math.round(box.x - pad)), y: Math.max(0, Math.round(box.y - pad)), width: (Math.round(box.width + 2 * pad)) & ~1, height: Math.round(box.height + 2 * pad) } });
    await close();
  },

  /** pretty.gif: a minified JSON response, before and after Pretty. */
  async pretty() {
    await openShot("/api/orders/1042"); await press("show", "response"); await p.waitForTimeout(500);
    const r = recorder(p, out("pretty.gif")); await r.start();
    await r.caption("Servers often send JSON on one long line"); await press("pretty-response", false); await toPreview(); await p.waitForTimeout(2200);
    await scrollTop(); await p.waitForTimeout(300);
    await r.caption("Pretty lays it out, one value per line"); await click(p, t("pretty-response-true")); await toPreview(); await p.waitForTimeout(2400);
    await r.caption(""); await p.waitForTimeout(300);
    await r.stop({ width: 760, crop: await dialogCrop() }); await scrollTop(); await close();
  },

  /** records.gif: slice a long JSON array, Preview then List. */
  async records() {
    await openShot("/api/orders"); await press("show", "response"); await p.waitForTimeout(600);
    const r = recorder(p, out("records.gif")); await r.start();
    await r.caption("Open Parts: Exhibit lists every JSON array in the response"); await click(p, t("parts-button")); await p.waitForTimeout(1200);
    await r.caption("Turn an array on to slice it"); await click(p, t("records-on-0-true")); await toPreview(); await p.waitForTimeout(1600);
    await scrollTop(); await p.waitForTimeout(300);
    await r.caption("Preview: click a record to drop it, a marker to bring it back");
    await t("records-view-0-preview").click(); await p.waitForTimeout(400);
    await click(p, t("records-rec-0-2")); await p.waitForTimeout(500);
    await click(p, t("records-rec-0-3")); await toPreview(); await p.waitForTimeout(1800);
    await scrollTop(); await p.waitForTimeout(300);
    await r.caption("List: tick the records to keep, or All / First 5 / Last 5");
    await t("records-view-0-list").click(); await p.waitForTimeout(400);
    await click(p, t("records-first-0")); await toPreview(); await p.waitForTimeout(2000);
    await r.caption(""); await p.waitForTimeout(300);
    await r.stop({ width: 820, crop: await dialogCrop() }); await scrollTop(); await close();
  },

  /** secrets.png: automatic redaction, shown with Focus off. */
  async secrets() {
    await openShot("/api/orders/1042"); await press("show", "request"); await press("focus", false); await p.waitForTimeout(800);
    await savePreview(out("secrets.png")); await close();
  },

  /** astyped.png: the Replay "Sent / As typed" switch, showing an unconverted tag. */
  async astyped() {
    await go("/replay"); await p.waitForTimeout(1200);
    await p.getByText("Search (tagged)").first().click(); await p.waitForTimeout(1400);
    // Add a Tagvertor-style tag in the editor, so what is on screen differs from
    // what was sent — the divergence that reveals the Sent / As typed switch.
    const editor = p.locator(".cm-content").first();
    await editor.click(); await p.waitForTimeout(300);
    await p.keyboard.press("Control+Home"); await p.keyboard.press("End");
    await p.keyboard.press("Enter");
    await p.keyboard.insertText("X-Nonce: <@base64>api:s3cr3t</@base64>");
    await p.evaluate(() => document.activeElement?.blur());
    await p.waitForTimeout(500);
    await editor.click({ button: "right" }); await p.waitForTimeout(500);
    for (const item of ["Plugins", "Exhibit"]) { await p.getByRole("menuitem", { name: item }).first().hover(); await p.waitForTimeout(300); }
    await p.getByRole("menuitem", { name: "Take a screenshot" }).first().click(); await p.waitForTimeout(2200);
    await t("request-source-true").click();
    await press("focus", false); // else Focus hides the X-Nonce header and its tag
    await p.waitForTimeout(600);
    await savePreview(out("astyped.png")); await close();
  },
};

const wanted = process.argv.slice(2);
for (const name of wanted) if (!(name in steps)) throw new Error(`No step ${name}. Steps: ${Object.keys(steps).join(" ")}`);
try {
  for (const [name, step] of Object.entries(steps)) {
    if (wanted.length && !wanted.includes(name)) continue;
    console.log(`- ${name}`);
    if (name !== "automate") await defaults();
    await step();
  }
} finally {
  await context.close();
}
