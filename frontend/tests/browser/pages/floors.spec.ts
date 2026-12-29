// The floors of the home share a row when they fit (decision 0023): by the width, in the order of
// Home Assistant, with tiles that are all equally wide and fill the page (decision 0025).
import type { Page } from "@playwright/test";
import { openDemo } from "../demo-page.ts";
import { expect, test } from "../fixtures.ts";

interface Box {
  readonly name: string;
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly headingTop: number;
  readonly tiles: readonly { left: number; top: number; width: number }[];
}
interface House {
  revision: number;
  floors: Map<string, unknown>;
  areas: Map<string, unknown>;
}

/** Opens the home and gives it floors with these numbers of rooms, all with rooms of our own. */
async function openFloors(
  page: Page,
  width: number,
  floors: readonly (readonly [string, number])[],
) {
  await page.setViewportSize({ width, height: 1000 });
  await openDemo(page, "?house=small");
  await expect(page.locator(".floors snugboard-room-tile").first()).toBeVisible();
  await give(page, floors);
}

async function give(page: Page, floors: readonly (readonly [string, number])[]) {
  await page.evaluate((wanted) => {
    const root = document.querySelector("snugboard-demo-root") as unknown as { home: House };
    const area = { temperatureEntityId: null, humidityEntityId: null };
    root.home = {
      ...root.home,
      revision: root.home.revision + 1,
      floors: new Map(wanted.map(([name], n) => [`f${n}`, { id: `f${n}`, name, level: n }])),
      areas: new Map(
        wanted.flatMap(([, rooms], n) =>
          Array.from({ length: rooms }, (_, r) => {
            const id = `f${n}r${r}`;
            return [id, { ...area, id, name: `Room ${id}`, floorId: `f${n}` }] as const;
          }),
        ),
      ),
    };
  }, floors);
  await expect(page.locator(".floors > section")).toHaveCount(floors.length);
  // The grid measures after the draw, and again when its own size changes.
  await page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  );
}

const boxes = (page: Page): Promise<Box[]> =>
  page.locator(".floors > section").evaluateAll((all) =>
    all.map((section) => {
      const heading = section.querySelector("h2") as HTMLElement;
      const box = heading.getBoundingClientRect();
      return {
        name: heading.textContent ?? "",
        left: Math.round(box.left),
        top: Math.round(section.getBoundingClientRect().top),
        right: Math.round(box.right),
        headingTop: Math.round(box.top),
        tiles: Array.from(section.querySelectorAll("snugboard-room-tile")).map((tile) => {
          const t = tile.getBoundingClientRect();
          return { left: Math.round(t.left), top: Math.round(t.top), width: t.width };
        }),
      };
    }),
  );
const sideways = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
const widths = (all: readonly Box[]) =>
  Array.from(new Set(all.flatMap((b) => b.tiles.map((t) => t.width.toFixed(1)))));

test.beforeEach(({ page: _page }, info) => {
  test.skip(info.project.name !== "desktop", "sets its own widths, once is enough");
});

test("small floors share a row, each under its own heading, and all tiles are equally wide", async ({
  page,
}) => {
  await openFloors(page, 1440, [
    ["Ground", 3],
    ["First", 2],
    ["Attic", 1],
    ["Outside", 2],
  ]);
  const all = await boxes(page);
  const [ground, first, attic, outside] = all as [Box, Box, Box, Box];
  // 3 + 2 + 1 fill the first row: a seventh column that no floor uses is left out.
  expect([first.top, attic.top]).toEqual([ground.top, ground.top]);
  expect(outside.top).toBeGreaterThan(ground.top);
  expect(outside.left).toBe(ground.left);
  // A floor is one block: its tiles stand under its heading and nowhere else.
  for (const { left, right, tiles } of all)
    for (const tile of tiles) {
      expect(tile.left).toBeGreaterThanOrEqual(left);
      expect(tile.left + tile.width).toBeLessThanOrEqual(right + 1);
    }
  const shared = widths(all);
  expect(shared).toHaveLength(1);
  // The first row reaches the right edge of the page: 1440 less twice 32 px.
  expect(attic.right).toBe(1408);
});

test("a floor with many rooms has rows of its own, also between small ones", async ({ page }) => {
  await openFloors(page, 1440, [
    ["Ground", 1],
    ["First", 15],
    ["Attic", 1],
    ["Outside", 1],
  ]);
  const [ground, first, attic, outside] = (await boxes(page)) as [Box, Box, Box, Box];
  expect(first.top).toBeGreaterThan(ground.top);
  expect(new Set(first.tiles.map((t) => t.top)).size).toBe(3);
  expect(attic.top).toBeGreaterThan(first.tiles[14]?.top ?? 0);
  expect(outside.top).toBe(attic.top);
  // A floor never asks for more columns than there are: that would add narrow ones at the side.
  expect(widths([ground, first, attic, outside])).toHaveLength(1);
  expect(first.right).toBe(1408);
});

test("the width decides, also when it changes and when a floor gets a room", async ({ page }) => {
  await openFloors(page, 1440, [
    ["Ground", 2],
    ["First", 2],
    ["Attic", 2],
  ]);
  const rows = async () => new Set((await boxes(page)).map((b) => b.top)).size;
  expect(await rows()).toBe(1);
  for (const [width, expected] of [
    [900, 2],
    [390, 3],
    [1440, 1],
  ] as const) {
    await page.setViewportSize({ width, height: 1000 });
    await expect.poll(rows, `${width}`).toBe(expected);
    expect(await sideways(page)).toBeLessThanOrEqual(0);
  }
  await give(page, [
    ["Ground", 3],
    ["First", 3],
    ["Attic", 2],
  ]);
  await expect.poll(rows).toBe(2);
  expect(widths(await boxes(page))).toHaveLength(1);
});

test("the Tab key goes through the floors in their order", async ({ page }) => {
  await openFloors(page, 1440, [
    ["Ground", 2],
    ["First", 2],
    ["Outside", 1],
  ]);
  const seen: string[] = [];
  await page.locator(".page-title").focus();
  for (let i = 0; i < 14; i += 1) {
    await page.keyboard.press("Tab");
    const id = await page.evaluate(() => {
      const active = document.querySelector("snugboard-demo-root")?.shadowRoot?.activeElement;
      return active?.getAttribute("area-id") ?? null;
    });
    if (id !== null && !seen.includes(id)) seen.push(id);
  }
  expect(seen).toEqual(["f0r0", "f0r1", "f1r0", "f1r1", "f2r0"]);
});

test("long names, one floor and double text never scroll sideways, and the tiles stay in line", async ({
  page,
}) => {
  const long = "The floor under the roof with the workshop and the guest rooms";
  const endless = "Verdieping".repeat(12);
  await openFloors(page, 1440, [
    [long, 1],
    [endless, 1],
    ["Attic", 2],
  ]);
  const [first, second, attic] = (await boxes(page)) as [Box, Box, Box];
  expect(second.tiles[0]?.top).toBe(first.tiles[0]?.top);
  expect(attic.tiles[0]?.top).toBe(first.tiles[0]?.top);
  // A short heading stands at its tiles too, not at the top of the long one next to it.
  expect(attic.headingTop).toBeGreaterThan(second.headingTop);
  for (const double of [false, true]) {
    if (double)
      await page.locator("snugboard-demo-root").evaluate((root) => {
        const style = getComputedStyle(root);
        for (const name of ["label", "body", "meta", "row-title"]) {
          const token = `--sb-font-size-${name}`;
          const size = Number.parseFloat(style.getPropertyValue(token));
          if (!(size > 0)) throw new Error(`no ${token}`);
          (root as HTMLElement).style.setProperty(token, `${size * 2}px`);
        }
      });
    for (const width of [320, 390, 820, 1440, 1920]) {
      await page.setViewportSize({ width, height: 1000 });
      await expect.poll(() => sideways(page), `${width} ${double}`).toBeLessThanOrEqual(0);
      const cut = await page
        .locator(".floors h2")
        .evaluateAll((all) => all.filter((h) => h.scrollWidth > h.clientWidth + 1).length);
      expect(cut, `${width} ${double}`).toBe(0);
    }
  }
  await give(page, [[long, 1]]);
  expect(await sideways(page)).toBeLessThanOrEqual(0);
});

test("a home without rooms has no empty floors", async ({ page }) => {
  await openDemo(page, "?house=empty");
  await expect(page.locator(".no-rooms").first()).toBeVisible();
  await expect(page.locator(".floors > section")).toHaveCount(0);
});
