// Fable recheck: which Dutch words are cut off in the tile, per tile width.
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";
import { build } from "esbuild";
const ORIGIN = process.env.ORIGIN ?? "http://127.0.0.1:4399";
const bundle = (await build({ entryPoints: [fileURLToPath(new URL("./tile-attack-entry.ts", import.meta.url))], bundle: true, write: false, format: "esm", logLevel: "silent" })).outputFiles[0].text;
const browser = await chromium.launch();
for (const lang of ["nl", "en"]) for (const w of [150, 171, 200, 230, 260, 300]) {
  const page = await browser.newPage({ viewport: { width: 1100, height: 1200 } });
  await page.route(`${ORIGIN}/__attack.html*`, (route) => route.fulfill({ contentType: "text/html", body: `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>a</title></head><body style="margin:0"><script type="module">${bundle.replace(/<\/script/g, "<\\/script")}</script></body></html>` }));
  await page.goto(`${ORIGIN}/__attack.html?lang=${lang}&w=${w}`);
  await page.waitForFunction(() => window.__t?.snapshot().freshness === "live");
  await page.evaluate(async () => { window.__t.tile("dead").shadowRoot.querySelector(".lamp").click(); window.__t.tile("lockish").shadowRoot.querySelector(".lamp").click(); await new Promise((r) => setTimeout(r, 400)); });
  const cut = await page.evaluate(() => {
    const out = [];
    for (const id of ["smoke", "dead", "lockish", "mixed", "numbers"]) {
      const sr = window.__t.tile(id).shadowRoot;
      for (const sel of [".state-pill", ".meta", ".temp"]) {
        const el = sr.querySelector(sel);
        if (!el) continue;
        const inner = [el, ...el.querySelectorAll("*")].find((n) => n.scrollWidth > n.clientWidth + 1 && getComputedStyle(n).overflow !== "visible");
        if (inner) out.push(`${sel} "${el.textContent.trim()}" (${inner.clientWidth} of ${inner.scrollWidth} px)`);
      }
    }
    return out;
  });
  console.log(lang, `tile ${w}px:`, cut.length ? cut.join("; ") : "nothing cut");
  if (lang === "nl" && w === 171) await page.screenshot({ path: process.env.SHOT ?? "/dev/null", clip: { x: 0, y: 0, width: 600, height: 700 } }).catch(() => undefined);
  await page.close();
}
await browser.close();
