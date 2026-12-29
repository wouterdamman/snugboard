// Fable review: open the Snugboard panel inside the frontend of a throwaway Home Assistant.
// node review/phase-0/panel-in-ha.mjs <base url>   with {"owner": {...tokens}, "guest": {...}} on stdin.
// Exit 3 means: no browser on this machine. Uses the Chrome that is already installed.
import { readFileSync } from "node:fs";
import { chromium } from "@playwright/test";

const base = process.argv[2];
const users = JSON.parse(readFileSync(0, "utf8"));
let browser;
try {
  browser = await chromium.launch({ channel: "chrome" });
} catch (first) {
  try {
    browser = await chromium.launch();
  } catch {
    console.error(String(first).slice(0, 400));
    process.exit(3);
  }
}
const report = {};
for (const [who, tokens] of Object.entries(users)) {
  for (const size of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
    const context = await browser.newContext({ viewport: size });
    await context.addInitScript(
      ([t, origin]) => {
        localStorage.setItem(
          "hassTokens",
          JSON.stringify({
            access_token: t.access_token,
            refresh_token: t.refresh_token,
            token_type: "Bearer",
            expires_in: 1800,
            hassUrl: origin,
            clientId: `${origin}/`,
            expires: Date.now() + 1500000,
          }),
        );
      },
      [tokens, base],
    );
    const page = await context.newPage();
    const outside = new Set();
    const errors = [];
    const failed = [];
    page.on("request", (request) => {
      const url = request.url();
      if (!url.startsWith(base) && !url.startsWith("data:") && !url.startsWith("blob:") && !url.startsWith(base.replace("http", "ws"))) outside.add(url.slice(0, 120));
    });
    page.on("pageerror", (error) => errors.push(`${error.message} ${error.stack ?? ""}`.slice(0, 300)));
    page.on("console", (message) => {
      if (message.type() === "error") errors.push(`console: ${message.text()} ${message.location().url}`.slice(0, 300));
    });
    page.on("response", (response) => {
      if (response.status() >= 400) failed.push(`${response.status()} ${response.url().replace(base, "").slice(0, 80)}`);
    });
    await page.goto(`${base}/snugboard`);
    let panelFound = true;
    try {
      await page.locator("snugboard-panel").first().waitFor({ state: "attached", timeout: 45000 });
    } catch {
      panelFound = false;
    }
    await page.waitForTimeout(1500);
    const seen = panelFound
      ? await page.locator("snugboard-panel").first().evaluate((el) => ({
          text: (el.shadowRoot?.textContent ?? el.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 200),
          heading: el.shadowRoot?.querySelector("h1")?.textContent?.trim() ?? null,
          hasHass: Boolean(el.hass),
          narrow: el.narrow,
          isAdmin: el.hass?.user?.is_admin ?? null,
          width: Math.round(el.getBoundingClientRect().width),
          height: Math.round(el.getBoundingClientRect().height),
        }))
      : null;
    const sidebar = await page.evaluate(() => {
      const find = (root, depth) => {
        if (depth > 12) return null;
        for (const el of root.querySelectorAll("*")) {
          if (el.tagName === "HA-SIDEBAR") return el;
          if (el.shadowRoot) {
            const inner = find(el.shadowRoot, depth + 1);
            if (inner) return inner;
          }
        }
        return null;
      };
      const bar = find(document, 0);
      return bar ? (bar.shadowRoot?.textContent ?? "").includes("Snugboard") : null;
    });
    const key = size.width > 600 ? who : `${who}Phone`;
    report[key] = {
      panelFound,
      url: page.url().replace(base, ""),
      title: await page.title(),
      seen,
      sidebarNamesSnugboard: sidebar,
      outside: [...outside],
      panelErrors: errors.filter((line) => /snugboard/i.test(line)),
      otherErrors: errors.filter((line) => !/snugboard/i.test(line)).slice(0, 5),
      failedRequests: failed.slice(0, 8),
    };
    await context.close();
  }
}
await browser.close();
console.log(JSON.stringify(report));
