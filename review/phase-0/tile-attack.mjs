// Fable review: runs tile-attack-entry.ts in Chromium. node review/phase-0/tile-attack.mjs [out.json]
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";
import { build } from "esbuild";

const ORIGIN = process.env.ORIGIN ?? "http://127.0.0.1:4399";
const bundle = (
  await build({
    entryPoints: [fileURLToPath(new URL("./tile-attack-entry.ts", import.meta.url))],
    bundle: true,
    write: false,
    format: "esm",
    logLevel: "silent",
  })
).outputFiles[0].text;
const browser = await chromium.launch();
const out = {};
async function open(query = "") {
  const page = await browser.newPage({ viewport: { width: 900, height: 900 } });
  await page.route(`${ORIGIN}/__attack.html*`, (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>attack</title></head><body style="margin:0"><script type="module">${bundle.replace(/<\/script/g, "<\\/script")}</script></body></html>`,
    }),
  );
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(`${ORIGIN}/__attack.html${query}`);
  await page.waitForFunction(() => window.__t?.snapshot().freshness === "live", null, { timeout: 15000 });
  await page.waitForTimeout(200);
  return { page, errors };
}
const tap = (page, id) =>
  page.evaluate(async (area) => {
    const before = window.__t.calls.length;
    window.__t.tile(area).shadowRoot.querySelector(".lamp").click();
    await new Promise((r) => setTimeout(r, 400));
    return {
      calls: window.__t.calls.slice(before),
      results: window.__t.results.slice(-10),
      meta: window.__t.tile(area).shadowRoot.querySelector(".meta")?.textContent.trim(),
      pill: window.__t.tile(area).shadowRoot.querySelector(".state-pill")?.textContent.trim(),
    };
  }, id);

{
  const { page, errors } = await open();
  // 1. One unavailable light in front of two that work.
  out.mixed = await tap(page, "mixed");
  out.mixed.states = await page.evaluate(() => ["light.m_a", "light.m_b", "light.m_c"].map((id) => `${id}=${window.__t.state(id)}`));
  // 2. A light whose attributes list a lock, in front of a normal light.
  out.lockish = await tap(page, "lockish");
  out.lockish.states = await page.evaluate(() => ["light.l_d", "light.l_e", "lock.front"].map((id) => `${id}=${window.__t.state(id)}`));
  // 3. What the tiles show for hostile numbers and names.
  out.shown = await page.evaluate(() => {
    const row = (id) => {
      const sr = window.__t.tile(id).shadowRoot;
      const box = sr.querySelector(".tile").getBoundingClientRect();
      const part = (sel) => {
        const el = sr.querySelector(sel);
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return { text: el.textContent.trim().slice(0, 40), length: el.textContent.trim().length, inside: r.right <= box.right + 1 && r.left >= box.left - 1 && r.bottom <= box.bottom + 1, w: Math.round(r.width) };
      };
      const pill = sr.querySelector(".state-pill");
      // Order of the letters of the state word on screen: left to right means not reversed.
      let pillOrder = null;
      const node = Array.from(pill.childNodes).find((n) => n.nodeType === 3 && n.textContent.trim().length > 1);
      if (node) {
        const range = document.createRange();
        const text = node.textContent;
        const first = text.search(/\S/);
        range.setStart(node, first); range.setEnd(node, first + 1);
        const a = range.getBoundingClientRect().left;
        range.setStart(node, text.trimEnd().length - 1); range.setEnd(node, text.trimEnd().length);
        const b = range.getBoundingClientRect().left;
        pillOrder = a < b ? "left-to-right" : "REVERSED";
      }
      const main = sr.querySelector(".main");
      return { id, tile: `${Math.round(box.width)}x${Math.round(box.height)}`, temp: part(".temp"), meta: part(".meta"), name: part(".name"), pill: part(".state-pill"), pillOrder, accessibleText: main.innerText.replace(/\s+/g, " ").slice(0, 80) };
    };
    return ["rlo", "bigtemp", "emptytemp", "hextemp", "exptemp", "long", "spoof"].map(row);
  });
  await page.screenshot({ path: process.env.SHOT ?? "/dev/null", fullPage: false }).catch(() => undefined);
  // 4. Connected again, but the data is still old: does the lamp act on old data?
  await page.evaluate(() => { window.__t.drop(); window.__t.hold(); window.__t.restore(); });
  await page.waitForTimeout(200);
  out.stale = { snapshot: await page.evaluate(() => window.__t.snapshot()) };
  out.stale.lampDisabled = await page.evaluate(() => window.__t.tile("stale").shadowRoot.querySelector(".lamp")?.getAttribute("aria-disabled"));
  out.stale.metaShown = await page.evaluate(() => window.__t.tile("stale").shadowRoot.querySelector(".meta")?.textContent.trim());
  out.stale.tap = await tap(page, "stale");
  out.stale.stateAfter = await page.evaluate(() => window.__t.state("light.s_a"));
  await page.evaluate(() => window.__t.release());
  // 5. Forty lights in one room: how many calls, and how long until the tile says so.
  await page.waitForTimeout(300);
  out.many = await page.evaluate(async () => {
    const before = window.__t.calls.length;
    const start = performance.now();
    window.__t.tile("many").shadowRoot.querySelector(".lamp").click();
    await new Promise((r) => setTimeout(r, 600));
    return { calls: window.__t.calls.length - before, ms: Math.round(performance.now() - start) };
  });
  out.errors = errors;
  await page.close();
}
{
  // 6. The slow network: forty lights one after the other, and a second tap while the first runs.
  const { page } = await open("?network=slow");
  out.slowMany = await page.evaluate(async () => {
    const tile = window.__t.tile("many");
    const start = performance.now();
    tile.shadowRoot.querySelector(".lamp").click();
    await new Promise((r) => setTimeout(r, 4000));
    const after4s = { calls: window.__t.calls.length, on: Array.from({ length: 40 }, (_, i) => window.__t.state(`light.many_${i}`)).filter((v) => v === "on").length, pill: tile.shadowRoot.querySelector(".state-pill").textContent.trim() };
    return { after4s, note: "40 lights at 1.5 s each, one after the other, is 60 s" };
  });
  out.slowDouble = await page.evaluate(async () => {
    const tile = window.__t.tile("mixed");
    const before = window.__t.calls.length;
    const lamp = tile.shadowRoot.querySelector(".lamp");
    lamp.click();
    await new Promise((r) => setTimeout(r, 300));
    const busy = lamp.getAttribute("aria-busy");
    const disabled = lamp.getAttribute("aria-disabled");
    lamp.click();
    await new Promise((r) => setTimeout(r, 300));
    return { callsAfterTwoTaps: window.__t.calls.slice(before), ariaBusyAfterFirstTap: busy, ariaDisabledAfterFirstTap: disabled };
  });
  await page.close();
}
await browser.close();
const text = JSON.stringify(out, null, 1);
if (process.argv[2]) writeFileSync(process.argv[2], text);
console.log(text);
