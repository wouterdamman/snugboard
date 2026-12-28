// The hostile house in a real browser: names, states and attributes that are
// markup, script, `javascript:` addresses, huge text, right-to-left text, control
// characters and `__proto__` must show as plain text. Nothing runs, nothing is
// requested from outside, the page does not overflow and does not log errors.
//
// The page is the plain demo page (frontend/demo/main.ts). It is bundled here
// with esbuild and served through page.route, so this test does not wait for the
// demo route of the 0.4 lead. When that route exists, only `openDemo` changes.
//
// Planted failure: one test renders the same names with innerHTML on purpose and
// proves the detector turns red. It stays in the file, so the detector cannot
// quietly stop looking.
import { fileURLToPath } from "node:url";
import type { Page } from "@playwright/test";
import { build } from "esbuild";
import { createHostileHouse, MARKUP_TEXTS } from "../../demo/houses/hostile.ts";
import { expect, test } from "./fixtures.ts";

const ENTRY = fileURLToPath(new URL("../../demo/main.ts", import.meta.url));
const TARGETS = ["chrome67", "edge79", "firefox98", "safari15.4"];

let bundle = "";
test.beforeAll(async () => {
  const result = await build({
    stdin: {
      contents: `import { mountDemo } from ${JSON.stringify(ENTRY)};
mountDemo(document.getElementById("root") as HTMLElement, location.search);`,
      loader: "ts",
      resolveDir: fileURLToPath(new URL(".", import.meta.url)),
    },
    bundle: true,
    write: false,
    format: "iife",
    platform: "browser",
    target: TARGETS,
  });
  bundle = result.outputFiles[0]?.text ?? "";
  expect(bundle.length).toBeGreaterThan(1000);
});

const PAGE = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Demo</title></head>
<body><div id="root"></div><script src="/__fixture/demo.js"></script></body></html>`;

type Watch = { errors: string[]; dialogs: string[] };

function watch(page: Page): Watch {
  const seen: Watch = { errors: [], dialogs: [] };
  page.on("pageerror", (error) => seen.errors.push(`pageerror: ${error.message}`));
  page.on("console", (message) => {
    // A request blocked on purpose is not a page error; the guard reports it.
    if (message.type() === "error") seen.errors.push(`console: ${message.text()}`);
  });
  page.on("dialog", (dialog) => {
    seen.dialogs.push(`${dialog.type()}: ${dialog.message()}`);
    void dialog.dismiss();
  });
  return seen;
}

async function openDemo(page: Page, search: string): Promise<Watch> {
  const seen = watch(page);
  await page.route("**/__fixture/demo.html*", (route) =>
    route.fulfill({ contentType: "text/html", body: PAGE }),
  );
  await page.route("**/__fixture/demo.js", (route) =>
    route.fulfill({ contentType: "text/javascript", body: bundle }),
  );
  await page.goto(`/__fixture/demo.html${search}`);
  return seen;
}

/** Everything that would show that a payload ran or became markup. */
async function problems(page: Page, seen: Watch): Promise<string[]> {
  const found = await page.evaluate(() => {
    const out: string[] = [];
    const w = window as unknown as { __pwned?: unknown };
    if (w.__pwned !== undefined) out.push("window.__pwned was set");
    if (document.getElementById("injected")) out.push("an element with id injected exists");
    // The bundle's own script element is the only one allowed to have a src.
    const bad = Array.from(
      document.querySelectorAll(
        "img, svg, iframe, object, embed, a, form, input, button, [onerror], [onload], [onmouseover], [onclick], [src], [href], [srcdoc], b",
      ),
    ).filter((node) => node.tagName !== "SCRIPT");
    if (bad.length > 0) out.push(`${bad.length} element(s) built from data`);
    // The only scripts are the bundle (src) and none with text.
    for (const script of Array.from(document.scripts)) {
      if (!script.src && (script.textContent ?? "") !== "") out.push("an inline script exists");
    }
    if (document.documentElement.scrollWidth > window.innerWidth) {
      out.push(`page is wider than the window: ${document.documentElement.scrollWidth}`);
    }
    return out;
  });
  for (const dialog of seen.dialogs) found.push(`dialog: ${dialog}`);
  for (const error of seen.errors) found.push(error);
  return found;
}

async function settleLive(page: Page): Promise<void> {
  await expect(page.locator("[data-status]")).toContainText("live", { timeout: 10_000 });
}

test("the hostile house shows every payload as text and nothing runs", async ({ page }) => {
  const seen = await openDemo(page, "?house=hostile&network=normal");
  await settleLive(page);
  const house = createHostileHouse();
  await expect(page.locator("[data-entity]")).toHaveCount(house.entities.length);
  await expect(page.locator("[data-status]")).toContainText(`${house.entities.length} entities`);

  // Each markup text is the exact text of a name on the page.
  for (const text of MARKUP_TEXTS) {
    const shown = await page.evaluate(
      (wanted) =>
        Array.from(document.querySelectorAll("[data-entity] > span:first-child")).some(
          (node) => node.textContent === wanted,
        ),
      text,
    );
    expect(shown, `shown as text: ${text}`).toBe(true);
  }
  // The 100,000 character name is whole, and the state sits in its own element.
  const longest = await page.evaluate(() =>
    Math.max(
      ...Array.from(document.querySelectorAll("[data-entity] > span:first-child")).map(
        (node) => (node.textContent ?? "").length,
      ),
    ),
  );
  expect(longest).toBeGreaterThanOrEqual(100_000);
  await expect(page.locator("[data-state]").first()).toBeVisible();

  // Wait for any late handler (an image error fires after a request).
  await page.waitForTimeout(500);
  expect(await problems(page, seen)).toEqual([]);
});

for (const search of [
  "?house=hostile&network=slow",
  "?house=hostile&network=offline",
  "?house=hostile&network=dropping",
  "?house=__proto__&network=constructor",
  "?house=default",
  "?house=small",
  "?house=empty",
  "?house=huge",
]) {
  test(`the demo page stays clean for ${search}`, async ({ page }) => {
    const seen = await openDemo(page, search);
    await expect(page.locator("[data-status]")).toContainText("revision", { timeout: 10_000 });
    // Slow shows "loading" first and offline never leaves it: only the page matters here.
    await page.waitForTimeout(300);
    expect(await problems(page, seen)).toEqual([]);
  });
}

// Planted failure. The same hostile names are put into the page the wrong way, with
// innerHTML, on purpose. The detector above must turn red. If this test fails, the
// detector no longer detects, and the test above proves nothing.
test("planted failure: a card that renders a name as HTML is caught", async ({ page }) => {
  const seen = watch(page);
  const names = JSON.stringify(MARKUP_TEXTS);
  await page.route("**/__fixture/planted.html", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Planted</title></head>
<body><div id="root"></div>
<script>
  var names = ${names};
  var html = "";
  for (var i = 0; i < names.length; i++) html += "<li>" + names[i] + "</li>";
  document.getElementById("root").innerHTML = "<ul>" + html + "</ul>";
</script></body></html>`,
    }),
  );
  await page.goto("/__fixture/planted.html");
  await expect.poll(() => page.evaluate(() => "__pwned" in window)).toBe(true);
  const found = await problems(page, seen);
  expect(found.length).toBeGreaterThan(0);
  expect(found.join("\n")).toContain("window.__pwned was set");
  expect(found.join("\n")).toContain("element(s) built from data");
});
