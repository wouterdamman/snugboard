// Opens the Snugboard panel in headless Google Chrome and waits for the text
// "Snugboard panel ok" inside the shadow DOM of the snugboard-panel element.
//
// Input (one JSON argument): { url, tokens, screenshot, expectText, timeoutMs }
//   tokens is the JSON string stored in localStorage "hassTokens".
// Output (one JSON line on stdout): { found, text, url, pageErrors, consoleErrors }

import { chromium } from "playwright-core";

const args = JSON.parse(process.argv[2]);

const browser = await chromium.launch({ channel: "chrome", headless: true });
const result = {
  found: false,
  text: "",
  url: "",
  pageErrors: [],
  consoleErrors: [],
};

try {
  const context = await browser.newContext({ viewport: { width: 1200, height: 800 } });
  const page = await context.newPage();
  page.on("pageerror", (err) => result.pageErrors.push(String(err.message || err)));
  page.on("console", (msg) => {
    if (msg.type() === "error") result.consoleErrors.push(msg.text());
  });

  // Seed the token only when none is stored yet, so a later load keeps the
  // tokens the frontend refreshed itself.
  await page.addInitScript((tokens) => {
    if (!window.localStorage.getItem("hassTokens")) {
      window.localStorage.setItem("hassTokens", tokens);
    }
  }, args.tokens);

  await page.goto(args.url, { waitUntil: "load", timeout: 120000 });

  const deadline = Date.now() + args.timeoutMs;
  while (Date.now() < deadline) {
    const probe = await page.evaluate((tag) => {
      // Depth-first search that also enters open shadow roots.
      const find = (root) => {
        for (const el of root.querySelectorAll("*")) {
          if (el.tagName.toLowerCase() === tag) return el;
          if (el.shadowRoot) {
            const hit = find(el.shadowRoot);
            if (hit) return hit;
          }
        }
        return null;
      };
      const panel = find(document);
      return {
        found: Boolean(panel),
        text: panel && panel.shadowRoot ? panel.shadowRoot.textContent.replace(/\s+/g, " ").trim() : "",
      };
    }, "snugboard-panel");
    result.found = probe.found;
    result.text = probe.text;
    if (probe.text.includes(args.expectText)) {
      break;
    }
    await page.waitForTimeout(1000);
  }

  result.url = page.url();
  if (args.screenshot) {
    await page.screenshot({ path: args.screenshot, fullPage: false });
  }
} finally {
  await browser.close();
}

console.log(JSON.stringify(result));
