// The ages on the cards (contract 1.4 to 1.7, section 2) on the demo page: they count from the time
// of the source and not from the clock of the tablet (threat T15), and they move on while the home
// is quiet, without the cards losing their focus or being drawn again for nothing.
import type { Page } from "@playwright/test";
import { expect, test } from "../fixtures.ts";

const VIEW = "/demo.html?view=cards";
const door = (page: Page) => page.locator('section[data-kind="door"] .sb-age').first();

test("the same ages on a tablet that is far ahead and one that is far behind", async ({
  browser,
  baseURL,
}) => {
  const texts: string[] = [];
  for (const time of ["2020-02-02T10:00:00Z", "2031-07-07T22:00:00Z"]) {
    const context = await browser.newContext(baseURL === undefined ? {} : { baseURL });
    const page = await context.newPage();
    await page.clock.install({ time: new Date(time) });
    await page.goto(VIEW);
    await expect(door(page)).toBeVisible();
    texts.push((await door(page).innerText()).trim());
    await context.close();
  }
  expect(texts[0]).toMatch(/^Last changed /);
  expect(texts[0]).toBe(texts[1]);
});

test("an age moves on while the home is quiet, and the focus stays where it was", async ({
  page,
}) => {
  await page.clock.install({ time: new Date("2026-12-29T09:00:00Z") });
  await page.goto(VIEW);
  await expect(door(page)).toBeVisible();
  const before = (await door(page).innerText()).trim();
  // The focus is on a control of another card.
  const control = page.locator('section[data-kind="switch"] button').first();
  await control.focus();
  const element = await control.elementHandle();
  expect(element).not.toBeNull();
  await page.clock.runFor(10 * 60_000);
  await expect.poll(async () => (await door(page).innerText()).trim()).not.toBe(before);
  expect(
    await element?.evaluate((node) => node.isConnected),
    "the same control is still there",
  ).toBe(true);
  expect(
    await element?.evaluate(
      (node) =>
        node.getRootNode() instanceof ShadowRoot &&
        (node.getRootNode() as ShadowRoot).activeElement === node,
    ),
  ).toBe(true);
});

test("the ages stand still while the page is hidden and move at once when it is shown", async ({
  page,
}) => {
  await page.clock.install({ time: new Date("2026-12-29T09:00:00Z") });
  await page.goto(VIEW);
  await expect(door(page)).toBeVisible();
  const before = (await door(page).innerText()).trim();
  const visibility = (state: "hidden" | "visible") =>
    page.evaluate((value) => {
      Object.defineProperty(document, "visibilityState", { configurable: true, get: () => value });
      document.dispatchEvent(new Event("visibilitychange"));
    }, state);
  await visibility("hidden");
  await page.clock.runFor(30 * 60_000);
  expect((await door(page).innerText()).trim(), "no timer while hidden").toBe(before);
  await visibility("visible");
  await expect.poll(async () => (await door(page).innerText()).trim()).not.toBe(before);
});
