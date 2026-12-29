// The first file for an old browser (threat T36, src/start.ts). Home Assistant loads it as a classic
// script, makes the element right after that and gives it `hass` before the panel itself is here.
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";

const PANEL = "**/snugboard-panel.js*";
const alert = (page: Page) => page.locator("[role=alert][data-snugboard]");

async function open(
  page: Page,
  options: { without?: string; lang?: string; path?: string; before?: () => void } = {},
) {
  await page.route("**/start-test.html", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<!doctype html><html lang="${options.lang ?? "en"}"><head><title>t</title><link rel="icon" href="data:," /></head><body></body></html>`,
    }),
  );
  await page.goto("/start-test.html");
  const { before, ...plain } = options;
  if (before) await page.evaluate(before);
  await page.evaluate(async ({ without, path }) => {
    history.replaceState(null, "", path ?? "/snugboard");
    if (without) Object.defineProperty(window, without, { value: undefined, configurable: true });
    const script = document.createElement("script");
    script.src = "/snugboard-start.js?v=0123456789ab";
    await new Promise((resolve) => {
      script.onload = resolve;
      document.head.append(script);
    });
    const panel = document.createElement("snugboard-panel");
    Object.assign(panel, { narrow: true, route: { prefix: "/snugboard", path: "/lamps" } });
    document.body.append(panel);
  }, plain);
}

test("loads the panel, which takes over what the element was given before", async ({ page }) => {
  const asked: string[] = [];
  page.on("request", (request) => asked.push(request.url()));
  await open(page);
  await expect(page.locator("snugboard-panel h1")).toHaveText("Lamps");
  await expect(page.getByRole("button", { name: "Menu of Home Assistant" })).toBeVisible();
  await expect(alert(page)).toHaveCount(0);
  expect(asked.some((url) => url.endsWith("/snugboard-panel.js?v=0123456789ab"))).toBe(true);
});

test("a browser that is too old gets a readable message, and no panel", async ({ page }) => {
  let asked = false;
  await page.route(PANEL, (route) => {
    asked = true;
    return route.abort();
  });
  await open(page, { without: "BigInt" });
  await expect(alert(page)).toContainText("too old for Snugboard");
  await expect(page.getByRole("button")).toHaveCount(0);
  expect(asked).toBe(false);
  await page.evaluate(() => {
    history.replaceState(null, "", "/lovelace");
    window.dispatchEvent(new Event("location-changed"));
  });
  await expect(alert(page)).toBeHidden();
});

test("a panel that does not arrive is said, in Dutch too", async ({ page }) => {
  await page.route(PANEL, (route) => route.fulfill({ status: 404, body: "" }));
  await open(page, { lang: "nl" });
  await expect(alert(page)).toContainText("kon niet worden geladen");
});

for (const [what, body] of [
  ["empty", ""],
  ["another script", "export const x = 1;"],
  ["cut off", "const x = {"],
  ["a script that throws", "throw new Error('test');"],
] as const)
  test(`a panel that arrives but is ${what} is said`, async ({ page }) => {
    await page.route(PANEL, (route) => route.fulfill({ contentType: "text/javascript", body }));
    await open(page);
    await expect(alert(page)).toContainText("could not be loaded");
    await expect(alert(page)).toHaveCount(1);
  });

test("a panel that never answers is said, and a late one takes the message away", async ({
  page,
}) => {
  let release: () => void = () => undefined;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(PANEL, async (route) => {
    await held;
    await route.fallback();
  });
  await page.clock.install();
  await open(page);
  await page.clock.runFor(14_000);
  await expect(alert(page)).toHaveCount(0);
  await page.clock.runFor(2_000);
  await expect(alert(page)).toContainText("could not be loaded");
  release();
  await expect(page.locator("snugboard-panel h1")).toHaveText("Lamps");
  await expect(alert(page)).toHaveCount(0);
});

test("an element that is called currentScript cannot choose the panel", async ({ page }) => {
  const asked: string[] = [];
  page.on("request", (request) => asked.push(request.url()));
  await open(page, {
    before: () => {
      const image = document.createElement("img");
      image.setAttribute("name", "currentScript");
      image.src = "/x/snugboard-start.js";
      document.body.append(image);
    },
  });
  await expect(alert(page)).toContainText("could not be loaded");
  expect(asked.filter((url) => url.includes("snugboard-panel"))).toEqual([]);
});
