// The demo page on the frame, the grid and the screen controller (1.8, sections 2 and 3): the room
// tiles keep their size, nothing scrolls sideways and no tile is narrower than 150 px at any width
// from 320 to 1600 for every screen choice, the choice "Screen" ("Scherm") works and is not stored.
import type { Page } from "@playwright/test";
import { openDemo } from "./demo-page.ts";
import { expect, test } from "./fixtures.ts";
import { CHOICES, settled } from "./layout-helpers.ts";

test.beforeEach(({ browserName }, info) => {
  test.skip(
    info.project.name !== "tablet" || browserName !== "chromium",
    "sets its own viewport; one project is enough",
  );
});

const WIDTHS = [320, 360, 390, 480, 599, 600, 601, 700, 820, 1023, 1024, 1025, 1200, 1440, 1600];

function tiles(page: Page) {
  return page.locator("snugboard-room-tile").evaluateAll((all) =>
    all.map((tile) => {
      const box = tile.getBoundingClientRect();
      return {
        x: box.x,
        width: box.width,
        height: box.height,
        compact: tile.hasAttribute("compact"),
      };
    }),
  );
}

async function waitForTiles(page: Page): Promise<void> {
  // The tiles live in a shadow root, so the page's own querySelectorAll does not see them.
  await expect.poll(() => page.locator("snugboard-room-tile").count()).toBeGreaterThanOrEqual(8);
  await expect
    .poll(() =>
      page
        .locator("snugboard-room-tile")
        .evaluateAll((all) => all.every((tile) => tile.shadowRoot?.querySelector(".tile") != null)),
    )
    .toBe(true);
}

for (const choice of CHOICES) {
  test(`screen=${choice}: no sideways scrolling and no tile under 150 px from 320 to 1600`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: WIDTHS[0] ?? 320, height: 800 });
    const seen = await openDemo(page, `?screen=${choice}`);
    await waitForTiles(page);
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 800 });
      await settled(page);
      const scroll = await page.evaluate(() => document.documentElement.scrollWidth);
      expect(scroll, `${choice} at ${width}: scrollWidth`).toBeLessThanOrEqual(width);
      const all = await tiles(page);
      expect(all.length).toBeGreaterThanOrEqual(8);
      for (const tile of all) {
        expect(tile.width, `${choice} at ${width}: tile width`).toBeGreaterThanOrEqual(150);
        expect(tile.x + tile.width, `${choice} at ${width}: tile right edge`).toBeLessThanOrEqual(
          width,
        );
      }
      if (width === 320) expect(new Set(all.map((tile) => Math.round(tile.x))).size).toBe(1);
    }
    expect(seen.errors).toEqual([]);
  });
}

test("the room tiles have the size and the place that were agreed", async ({ page }) => {
  // Measured on the demo before 1.8: 358 x 88 at 390, 188 x 118 in three columns at 820, and
  // 190.84 wide in three columns at 1440 (the demo house, black, English). Since decision 0023 floors
  // share a row at 1440. Since decision 0025 the navigation is at the bottom,
  // and the tiles fill the width: columns that no floor uses are left out.
  const expected = [
    { width: 390, columns: 2, tileWidth: 171, height: 88, compact: true, left: 20 },
    { width: 820, columns: 4, tileWidth: 180, height: 126, compact: false, left: 32 },
    { width: 1440, columns: 7, tileWidth: 186.29, height: 126, compact: false, left: 32 },
  ];
  for (const want of expected) {
    await page.setViewportSize({ width: want.width, height: 900 });
    await openDemo(page, "");
    await waitForTiles(page);
    const all = await tiles(page);
    expect(new Set(all.map((tile) => Math.round(tile.x))).size, `columns at ${want.width}`).toBe(
      want.columns,
    );
    for (const tile of all) {
      expect(tile.width).toBeCloseTo(want.tileWidth, 1);
      // Two rooms beside each other on a phone (decision 0049): a room with much to say has a line more.
      if (want.compact) expect(tile.height).toBeGreaterThanOrEqual(want.height);
      else expect(tile.height).toBe(want.height);
      expect(tile.compact).toBe(want.compact);
    }
    expect(Math.min(...all.map((tile) => tile.x))).toBe(want.left);
  }
});

test("the screen type, not the window, sets the arrangement: a desktop on a phone fits", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openDemo(page, "?screen=desktop");
  await waitForTiles(page);
  const all = await tiles(page);
  expect(all.every((tile) => !tile.compact)).toBe(true);
  expect(all.every((tile) => tile.height >= 126)).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await openDemo(page, "?screen=phone");
  await waitForTiles(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await settled(page);
  expect((await tiles(page)).every((tile) => tile.compact)).toBe(true);
});

test("the choice Screen is in both languages, changes the address and is not stored", async ({
  page,
}) => {
  await page.setViewportSize({ width: 820, height: 900 });
  await openDemo(page, "?lang=nl");
  await waitForTiles(page);
  await expect(page.getByLabel("Scherm")).toBeVisible();
  expect(await page.getByLabel("Scherm").locator("option").allTextContents()).toEqual([
    "Automatisch",
    "Telefoon",
    "Tablet",
    "Desktop",
  ]);
  await openDemo(page, "");
  await waitForTiles(page);
  const select = page.getByLabel("Screen");
  expect(await select.locator("option").allTextContents()).toEqual([
    "Automatic",
    "Phone",
    "Tablet",
    "Desktop",
  ]);
  expect(await select.inputValue()).toBe("auto");
  await select.selectOption("phone");
  await expect.poll(() => page.evaluate(() => location.search)).toContain("screen=phone");
  await waitForTiles(page);
  expect((await tiles(page)).every((tile) => tile.compact)).toBe(true);
  await expect(page.getByLabel("Screen")).toHaveValue("phone");
  const stored = await page.evaluate(() => ({
    local: localStorage.length,
    session: sessionStorage.length,
  }));
  expect(stored).toEqual({ local: 0, session: 0 });
  // An unknown word in the address is auto.
  await openDemo(page, "?screen=__proto__");
  await waitForTiles(page);
  await expect(page.getByLabel("Screen")).toHaveValue("auto");
});

test("the demo has one main and one banner, and the tiles are a list", async ({ page }) => {
  await page.setViewportSize({ width: 820, height: 900 });
  await openDemo(page, "");
  await waitForTiles(page);
  const tree = await page.locator("#root").ariaSnapshot();
  expect(tree.match(/- main\b/g)?.length, tree).toBe(1);
  expect(tree.match(/- banner\b/g)?.length, tree).toBe(1);
  expect(tree.match(/- navigation "Pages"/g)?.length, tree).toBe(1);
  expect(tree.match(/- heading .*\[level=1\]/g)?.length, tree).toBe(1);
  expect(tree.match(/- list\b/g)?.length, tree).toBeGreaterThanOrEqual(4);
  expect(tree.match(/- listitem\b/g)?.length, tree).toBeGreaterThanOrEqual(8);
});

test("the demo does not flip around a border", async ({ page }) => {
  await page.setViewportSize({ width: 610, height: 900 });
  await openDemo(page, "");
  await waitForTiles(page);
  const typeOf = () =>
    page.evaluate(() => {
      const root = document.querySelector("snugboard-demo-root");
      return root?.shadowRoot?.querySelector("snugboard-frame")?.getAttribute("screen");
    });
  expect(await typeOf()).toBe("tablet");
  for (let i = 0; i < 12; i += 1) {
    await page.setViewportSize({ width: i % 2 === 0 ? 594 : 606, height: 900 });
    await settled(page);
    expect(await typeOf()).toBe("tablet");
  }
  await page.setViewportSize({ width: 560, height: 900 });
  await page.waitForFunction(
    () =>
      document
        .querySelector("snugboard-demo-root")
        ?.shadowRoot?.querySelector("snugboard-frame")
        ?.getAttribute("screen") === "phone",
  );
});

test("at 200 % zoom the page fits, shown by pictures at 320 and at 640 with a zoom of 2", async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 320, height: 700 });
  const seen = await openDemo(page, "?lang=nl");
  await waitForTiles(page);
  await page.screenshot({ path: info.outputPath("demo-320.png"), fullPage: true });
  // Browser zoom of 200 % on a 640 px window is a 320 px page with everything twice as big.
  await page.setViewportSize({ width: 640, height: 1400 });
  await page.evaluate(() => {
    document.documentElement.style.zoom = "2";
  });
  await settled(page);
  await page.screenshot({ path: info.outputPath("demo-zoom-200.png"), fullPage: true });
  const widths = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    inner: window.innerWidth,
  }));
  expect(widths.scroll).toBeLessThanOrEqual(widths.inner);
  for (const tile of await tiles(page)) expect(tile.width * 2).toBeGreaterThanOrEqual(2 * 150);
  expect(seen.errors).toEqual([]);
});
