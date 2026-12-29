// The ages on the cards (contract 1.4 to 1.7, section 2) on the demo page: they count from the time
// of the source and not from the clock of the tablet (threat T15), and they move on while the home
// is quiet, without the cards losing their focus or being drawn again for nothing.
import { expect, test } from "../fixtures.ts";

const VIEW = "/demo.html?view=cards";
const door = (page: import("@playwright/test").Page) =>
  page.locator('section[data-kind="door"] .sb-age').first();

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
