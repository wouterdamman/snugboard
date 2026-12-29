// The grid and the tiles that ask for two columns (decision 0017, contract 1.4 to 1.7 "the span"):
// the grid measures its own columns, so a one-column grid never gets a second column, whatever
// the window is; a hole is accepted and the order on the screen is the order of the DOM; and a
// browser without ResizeObserver still gets it right.
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { openLayout, settled } from "./layout-helpers.ts";

test.beforeEach(({ browserName }, info) => {
  test.skip(
    info.project.name !== "desktop" || browserName !== "chromium",
    "sets its own viewport; one project is enough",
  );
});

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** The boxes of the list items of the grid, in DOM order, and the grid itself. */
async function boxes(page: Page) {
  return page.evaluate(() => {
    const grid = document
      .querySelector("layout-test-host")
      ?.shadowRoot?.querySelector("snugboard-frame snugboard-grid") as HTMLElement | null;
    if (grid === null || grid === undefined) throw new Error("no grid");
    const rect = (e: Element) => {
      const r = e.getBoundingClientRect();
      return { x: r.x, y: r.y, width: r.width, height: r.height };
    };
    return {
      grid: rect(grid),
      columns: grid.getAttribute("data-columns"),
      items: Array.from(grid.children).map(rect),
      scrollsSideways:
        document.documentElement.scrollWidth > document.documentElement.clientWidth ||
        grid.scrollWidth > grid.clientWidth,
    };
  });
}

const close = (a: number, b: number) => Math.abs(a - b) <= 1.5;

for (const window of [1440, 390]) {
  test(`a grid of one column never gives a tile a second column (window ${window} px)`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: window, height: 900 });
    await openLayout(page, "?tiles=4&span=0,1&box=300");
    const b = await boxes(page);
    expect(b.columns).toBeNull();
    for (const item of b.items) expect(close(item.width, b.grid.width)).toBe(true);
    expect(b.scrollsSideways).toBe(false);
  });
}

test("a one-column grid beside a side navigation does not scroll sideways", async ({ page }) => {
  await page.setViewportSize({ width: 820, height: 900 });
  await openLayout(page, "?nav=1&tiles=4&span=0,1&box=250");
  const b = await boxes(page);
  expect(b.columns).toBeNull();
  for (const item of b.items) expect(close(item.width, b.grid.width)).toBe(true);
  expect(b.scrollsSideways).toBe(false);
});

test("two columns: a tile that asks for two takes the whole row", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openLayout(page, "?tiles=4&span=0&box=400");
  const b = await boxes(page);
  expect(b.columns).toBe("2");
  const [first, second, third] = b.items as [Box, Box, Box];
  expect(close(first.width, b.grid.width)).toBe(true);
  expect(second.y).toBeGreaterThan(first.y);
  expect(close(second.width, third.width)).toBe(true);
  expect(close(second.width * 2 + 12, b.grid.width)).toBe(true);
});

test("many columns: a tile that asks for two is two columns and a gap wide", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openLayout(page, "?tiles=6&span=1&box=900");
  const b = await boxes(page);
  expect(Number(b.columns)).toBeGreaterThanOrEqual(4);
  const [first, second] = b.items as [Box, Box];
  expect(close(second.width, first.width * 2 + 12)).toBe(true);
});

test("there is no dense packing: a tile never moves ahead of an earlier one", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  // Three columns: the second two-column tile does not fit beside the first and starts a row.
  await openLayout(page, "?tiles=4&span=0,1&box=600");
  const b = await boxes(page);
  expect(b.columns).toBe("3");
  const [, second, third] = b.items as [Box, Box, Box];
  expect(third.y).toBeGreaterThanOrEqual(second.y);
  // The hole stays: the third tile is not pulled up beside the first one.
  expect(third.x).toBeGreaterThan(second.x - 1);
});

test("every frame that is painted with the grid already has its span", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  // Every frame sees what the frame before it painted. A frame that was painted with a laid out
  // grid (the first tile has a width) but without the span would be a jump.
  await page.addInitScript(() => {
    const seen: { columns: string | null; tile: number; grid: number }[] = [];
    (window as unknown as { __frames: unknown }).__frames = seen;
    const tick = () => {
      const grid = document
        .querySelector("layout-test-host")
        ?.shadowRoot?.querySelector("snugboard-frame snugboard-grid");
      const first = grid?.firstElementChild?.getBoundingClientRect();
      if (grid && first)
        seen.push({
          columns: grid.getAttribute("data-columns"),
          tile: first.width,
          grid: grid.getBoundingClientRect().width,
        });
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await openLayout(page, "?tiles=4&span=0&box=400");
  await settled(page);
  const frames = await page.evaluate(
    () =>
      (window as unknown as { __frames: { columns: string | null; tile: number; grid: number }[] })
        .__frames,
  );
  const painted = frames.filter((frame) => frame.tile > 0);
  expect(painted.length).toBeGreaterThan(0);
  for (const frame of painted) {
    expect(frame.columns).toBe("2");
    expect(Math.abs(frame.tile - frame.grid)).toBeLessThanOrEqual(1.5);
  }
});

for (const observer of [true, false]) {
  test(`${observer ? "with" : "without"} ResizeObserver the grid measures at the start and follows every resize`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    if (!observer) {
      await page.addInitScript(() => {
        (window as unknown as { ResizeObserver: unknown }).ResizeObserver = undefined;
      });
    }
    await openLayout(page, "?tiles=4&span=0");
    expect((await boxes(page)).columns).not.toBeNull();
    // Down to one column, with a tile that asks for two: it must not keep a second column alive.
    await page.setViewportSize({ width: 300, height: 900 });
    await settled(page);
    const narrow = await boxes(page);
    expect(narrow.columns).toBeNull();
    for (const item of narrow.items) expect(close(item.width, narrow.grid.width)).toBe(true);
    await page.setViewportSize({ width: 1000, height: 900 });
    await settled(page);
    expect((await boxes(page)).columns).not.toBeNull();
  });
}
