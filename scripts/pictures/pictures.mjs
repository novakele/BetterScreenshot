/**
 * Retake BetterScreenshot's README pictures into docs/images/.
 *
 *   node pictures.mjs              every picture, after prepare.mjs
 *   node pictures.mjs take focus   only these steps
 *
 * Steps: menu window take focus parts examples. Each starts from the default settings.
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
/** Right-click a History row → Plugins → BetterScreenshot → Take a screenshot; `rec` moves the mouse visibly. */
async function openShot(name, rec = false) {
  const r = row(name);
  if (rec) await move(p, r);
  await r.click({ button: "right" }); await p.waitForTimeout(500);
  for (const item of ["Plugins", "BetterScreenshot"]) {
    const m = p.getByRole("menuitem", { name: item }).first();
    if (rec) await move(p, m); else await m.hover();
    await p.waitForTimeout(300);
  }
  const take = p.getByRole("menuitem", { name: "Take a screenshot" }).first();
  if (rec) await click(p, take); else await take.click();
  await p.waitForTimeout(1800);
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
  await t("show-both").click(); await t("layout-stacked").click();
  await press("match", true); await press("focus", true); await press("pretty-request", true); await press("pretty-response", true);
  await t("lines").fill("30"); await t("lines").press("Enter");
  await imageOpen(true);
  for (const id of ["numbers", "colours", "shot-frame"]) await press(id, true);
  await t("columns").fill("120"); await t("columns").press("Enter"); await t("shot-dark").click();
  await imageOpen(false);
  await t("parts-button").click(); await t("reset").click(); await t("parts-back").click();
  await close();
}

const steps = {
  /** menu.png, example.png. */
  async menu() {
    await row("/login?ReturnUrl").click(); await p.waitForTimeout(600);
    await row("/login?ReturnUrl").click({ button: "right" }); await p.waitForTimeout(500);
    for (const item of ["Plugins", "BetterScreenshot", "Take a screenshot"]) { await p.getByRole("menuitem", { name: item }).first().hover(); await p.waitForTimeout(400); }
    await p.screenshot({ path: out("menu.png") });
    await p.getByRole("menuitem", { name: "Take a screenshot" }).first().click(); await p.waitForTimeout(2000);
    await savePreview(out("example.png")); await close();
  },

  /** window.png: every control, numbered as in the README table. */
  async window() {
    await p.setViewportSize({ width: 1280, height: 900 });
    await openShot("/login?ReturnUrl"); await imageOpen(true); await p.waitForTimeout(800);
    const marks = [["show", 1], ["layout", 2], ["match", 3], ["pretty-request", 4], ["pretty-response", ""], ["lines", 5], ["focus", 6], ["parts-button", 7],
      ["columns", 8], ["numbers", 9], ["colours", 10], ["shot", 11], ["shot-frame", 12], ["shot-copy", 13], ["shot-save", 14]];
    for (const [id, n] of marks) await mark(p, t(id), String(n), "right");
    await p.mouse.move(640, 895); await p.screenshot({ path: out("window.png") }); await unmark(p);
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
    await openShot("/api/orders/1042"); await imageOpen(true); await t("shot-light").click(); await p.waitForTimeout(1200);
    await savePreview(out("example-light.png")); await t("shot-dark").click(); await imageOpen(false); await close();
  },
};

const wanted = process.argv.slice(2);
for (const name of wanted) if (!(name in steps)) throw new Error(`No step ${name}. Steps: ${Object.keys(steps).join(" ")}`);
try {
  for (const [name, step] of Object.entries(steps)) {
    if (wanted.length && !wanted.includes(name)) continue;
    console.log(`- ${name}`);
    await defaults();
    await step();
  }
} finally {
  await context.close();
}
