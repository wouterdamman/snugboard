// Fable review: tap every lamp of the huge and the default demo house once and count what happens.
import { chromium } from "@playwright/test";
const ORIGIN = process.env.ORIGIN ?? "http://127.0.0.1:4399";
const browser = await chromium.launch();
for (const house of ["default", "huge", "small"]) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.goto(`${ORIGIN}/demo.html?house=${house}`);
  await page.waitForTimeout(600);
  const result = await page.evaluate(async () => {
    const root = document.querySelector("snugboard-demo-root").shadowRoot;
    const calls = [];
    document.addEventListener("demo-call", (e) => calls.push(e.detail.entityId));
    const tiles = Array.from(root.querySelectorAll("snugboard-room-tile"));
    let withLamp = 0, failed = 0, partly = 0;
    const examples = [];
    for (const tile of tiles) {
      const lamp = tile.shadowRoot.querySelector(".lamp[aria-disabled='false']");
      if (!lamp) continue;
      withLamp += 1;
      const before = calls.length;
      const home = tile.home;
      const lights = Array.from(home.entities.values()).filter((e) => e.domain === "light" && !e.hidden && e.category === null && (e.areaId ?? home.devices.get(e.deviceId)?.areaId) === tile.areaId);
      const usable = lights.filter((e) => e.state?.availability === "available").length;
      lamp.click();
      await new Promise((r) => setTimeout(r, 60));
      const sent = calls.length - before;
      const meta = tile.shadowRoot.querySelector(".meta")?.textContent.trim();
      if (/Could not switch/.test(meta ?? "")) {
        failed += 1;
        if (sent - 1 < usable) partly += 1;
        if (examples.length < 3) examples.push(`${tile.areaId}: ${lights.length} lights, ${usable} usable, ${sent} calls sent, tile says "${meta}"`);
      }
    }
    return { rooms: tiles.length, withLamp, saysCouldNotSwitch: failed, usableLightsLeftUnswitched: partly, examples };
  });
  console.log(house, JSON.stringify(result));
  await page.close();
}
await browser.close();
