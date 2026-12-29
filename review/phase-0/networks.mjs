// Fable review: what the demo shows on each network, sampled for a few seconds.
import { chromium } from "@playwright/test";
const ORIGIN = process.env.ORIGIN ?? "http://127.0.0.1:4399";
const browser = await chromium.launch();
for (const network of ["normal", "slow", "offline", "dropping"]) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const start = Date.now();
  await page.goto(`${ORIGIN}/demo.html?network=${network}`);
  const seen = [];
  let last = "";
  while (Date.now() - start < (network === "dropping" ? 14000 : 5000)) {
    const now = await page.evaluate(() => {
      const root = document.querySelector("snugboard-demo-root")?.shadowRoot;
      const tile = root?.querySelector("snugboard-room-tile");
      const sr = tile?.shadowRoot;
      return JSON.stringify({
        connection: tile?.home?.connection ?? null,
        freshness: tile?.home?.freshness ?? null,
        tiles: root?.querySelectorAll("snugboard-room-tile").length ?? 0,
        pill: sr?.querySelector(".state-pill")?.textContent.trim() ?? null,
        meta: sr?.querySelector(".meta")?.textContent.trim() ?? null,
        lampDisabled: sr?.querySelector(".lamp")?.getAttribute("aria-disabled") ?? null,
        status: root?.querySelector("[role=status], .banner, .connection")?.textContent?.trim().slice(0, 60) ?? null,
        busy: sr?.querySelector("[aria-busy]")?.getAttribute("aria-busy") ?? null,
      });
    });
    if (now !== last) {
      seen.push(`${((Date.now() - start) / 1000).toFixed(1)}s ${now}`);
      last = now;
    }
    await page.waitForTimeout(100);
  }
  console.log(`== ${network}`);
  for (const line of seen.slice(0, 12)) console.log("  " + line);
  if (errors.length) console.log("  errors:", errors);
  await page.close();
}
await browser.close();
