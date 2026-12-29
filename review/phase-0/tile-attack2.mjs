// Fable recheck: the repaired lamp button (lamps.ts, room-tile.ts) under bad conditions.
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";
import { build } from "esbuild";

const ORIGIN = process.env.ORIGIN ?? "http://127.0.0.1:4399";
const bundle = (await build({ entryPoints: [fileURLToPath(new URL("./tile-attack-entry.ts", import.meta.url))], bundle: true, write: false, format: "esm", logLevel: "silent" })).outputFiles[0].text;
const browser = await chromium.launch();
const out = {};
async function open(query = "") {
  const page = await browser.newPage({ viewport: { width: 900, height: 1000 } });
  await page.route(`${ORIGIN}/__attack.html*`, (route) => route.fulfill({ contentType: "text/html", body: `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>attack</title></head><body style="margin:0"><script type="module">${bundle.replace(/<\/script/g, "<\\/script")}</script></body></html>` }));
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push(`console: ${m.text()}`); });
  await page.goto(`${ORIGIN}/__attack.html${query}`);
  await page.waitForFunction(() => window.__t?.snapshot().freshness === "live", null, { timeout: 15000 });
  await page.waitForTimeout(200);
  await page.evaluate(() => {
    window.__look = (id) => {
      const tile = window.__t.tile(id);
      const sr = tile.shadowRoot;
      const lamp = sr.querySelector(".lamp");
      return { meta: sr.querySelector(".meta")?.textContent.trim() ?? null, pill: sr.querySelector(".state-pill")?.textContent.trim() ?? null, status: sr.querySelector("[role=status]")?.textContent.trim() ?? null, busy: lamp?.getAttribute("aria-busy") ?? null, disabled: lamp?.getAttribute("aria-disabled") ?? null, label: lamp?.getAttribute("aria-label") ?? null, calls: window.__t.calls.length };
    };
    window.__tap = (id) => window.__t.tile(id).shadowRoot.querySelector(".lamp").click();
    window.__wait = (ms) => new Promise((r) => setTimeout(r, ms));
  });
  return { page, errors };
}

{
  // A. Slow home: how long until the tile shows that the tap was seen.
  const { page, errors } = await open("?network=slow");
  out.feedback = await page.evaluate(async () => {
    const tile = window.__t.tile("mixed");
    const lamp = tile.shadowRoot.querySelector(".lamp");
    const start = performance.now();
    lamp.click();
    let shown = null;
    while (performance.now() - start < 3000) {
      await new Promise((r) => requestAnimationFrame(r));
      const look = window.__look("mixed");
      if (look.busy === "true" || look.meta === "Switching") { shown = Math.round(performance.now() - start); break; }
    }
    const first = window.__look("mixed");
    window.__tap("mixed"); window.__tap("mixed");
    lamp.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    await window.__wait(2500);
    return { visibleAfterMs: shown, first, callsForThreeTaps: window.__t.calls.filter((c) => c.startsWith("light.m_")), after: window.__look("mixed") };
  });
  // B. The connection drops while forty lights are being switched.
  out.dropHalfway = await page.evaluate(async () => {
    const before = window.__t.calls.length;
    window.__tap("many");
    await window.__wait(800);
    const sentBeforeDrop = window.__t.calls.length - before;
    window.__t.drop();
    await window.__wait(2500);
    const during = window.__look("many");
    const sentAfterDrop = window.__t.calls.length - before - sentBeforeDrop;
    window.__t.restore();
    await window.__wait(4000);
    const on = Array.from({ length: 40 }, (_, i) => window.__t.state(`light.many_${i}`)).filter((v) => v === "on").length;
    return { sentBeforeDrop, sentAfterDrop, during, afterReconnect: window.__look("many"), lightsOn: on };
  });
  out.errorsA = errors;
  await page.close();
}
{
  // C. Calls that never answer.
  const { page, errors } = await open();
  out.neverAnswers = await page.evaluate(async () => {
    window.__t.behaviour.set("*", "hang");
    const start = performance.now();
    window.__tap("many");
    const samples = [];
    for (const at of [1000, 10500, 20500]) {
      await window.__wait(at - (performance.now() - start));
      samples.push({ atMs: at, ...window.__look("many") });
    }
    window.__t.behaviour.clear();
    return { samples, note: "40 lights, 5 at a time, 10 s each without an answer: busy for 80 s" };
  });
  out.errorsC = errors;
  await page.close();
}
{
  const { page, errors } = await open("?network=slow");
  // D. The tile gets another room while the first room is still being switched.
  out.otherRoom = await page.evaluate(async () => {
    const tile = window.__t.tile("many");
    const before = window.__t.calls.length;
    window.__tap("many");
    await window.__wait(500);
    const sentAtSwitch = window.__t.calls.length - before;
    tile.areaId = "numbers";
    await tile.updateComplete;
    const rightAfter = window.__look("many");
    window.__tap("many");
    await window.__wait(4000);
    const callsForNewRoom = window.__t.calls.filter((c) => c.startsWith("light.n_a")).length;
    const stillSentForOldRoom = window.__t.calls.filter((c) => c.startsWith("light.many_")).length - sentAtSwitch;
    await window.__wait(12000);
    return { sentAtSwitch, rightAfter, callsForNewRoom, stillSentForOldRoomAfterTheSwitch: stillSentForOldRoom, oldRoomLightsOnAtTheEnd: Array.from({ length: 40 }, (_, i) => window.__t.state(`light.many_${i}`)).filter((v) => v === "on").length, end: window.__look("many") };
  });
  // E. The tile is removed while busy, and put back.
  out.removed = await page.evaluate(async () => {
    const tile = window.__t.tile("mixed");
    const parent = tile.parentNode;
    const next = tile.nextSibling;
    window.__tap("mixed");
    await window.__wait(200);
    tile.remove();
    await window.__wait(3000);
    parent.insertBefore(tile, next);
    await tile.updateComplete;
    return { backInThePage: window.__look("mixed"), states: ["light.m_a", "light.m_b", "light.m_c"].map((id) => window.__t.state(id)) };
  });
  // F. home becomes undefined while busy.
  out.homeGone = await page.evaluate(async () => {
    const before = window.__t.calls.length;
    const keep = window.__t.latest();
    // turn mixed off again first
    await window.__wait(300);
    window.__tap("lockish");
    await window.__wait(100);
    window.__t.setHome(undefined, "lockish");
    await window.__wait(2500);
    const without = window.__look("lockish");
    window.__t.setHome(window.__t.latest() ?? keep, "lockish");
    await window.__wait(300);
    return { without, back: window.__look("lockish"), calls: window.__t.calls.slice(before) };
  });
  out.errorsD = errors;
  await page.close();
}
{
  const { page, errors } = await open();
  // G. A source that misbehaves: throws, rejects with nothing, returns no promise.
  out.badSource = {};
  for (const how of ["throw", "reject-nothing", "not-a-promise"]) {
    out.badSource[how] = await page.evaluate(async (mode) => {
      window.__t.behaviour.set("*", mode);
      window.__tap("lockish");
      await window.__wait(500);
      const look = window.__look("lockish");
      window.__t.behaviour.clear();
      return look;
    }, how);
  }
  // H. One bulb that is always unavailable: what does the tile say, and for how long.
  out.deadBulb = await page.evaluate(async () => {
    const first = window.__look("dead");
    window.__tap("dead");
    await window.__wait(400);
    const afterOn = window.__look("dead");
    await window.__wait(6000);
    const sixSecondsLater = window.__look("dead");
    window.__tap("dead");
    await window.__wait(400);
    const afterOff = window.__look("dead");
    return { first, afterOn, sixSecondsLater, afterOff, states: ["light.d_a", "light.d_b"].map((id) => window.__t.state(id)) };
  });
  out.errorsG = errors;
  await page.close();
}
await browser.close();
const text = JSON.stringify(out, null, 1);
if (process.argv[2]) writeFileSync(process.argv[2], text);
console.log(JSON.stringify(out));
