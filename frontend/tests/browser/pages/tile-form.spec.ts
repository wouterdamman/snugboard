// The form of the room tile, measured: the temperature at the top left and the pill at the top right, the
// name at the bottom left with its signs at the right, and nothing glued together or out of line. Every
// combination stands in one row, at every width that a grid can give and every size of text.
import type { Page } from "@playwright/test";
import { expect, test } from "../fixtures.ts";
import { around, type Box, house, middle, over, ROOMS, tiles } from "./tile-house.ts";

const WIDTHS = [150, 160, 177, 190, 210, 235, 260];
/** A font that is wider than ours, as on another device. */
const WIDE = "Verdana, sans-serif";

/** All rooms in one row, each so wide. On a phone the tile is the compact one. */
async function row(page: Page, width: number, font: string | null) {
  await page
    .locator("snugboard-grid")
    .filter({ has: page.locator("snugboard-room-tile") })
    .last()
    .evaluate(
      async (element, [width, font]) => {
        const grid = element as HTMLElement & { count(): void };
        const all = Array.from(grid.querySelectorAll("snugboard-room-tile")) as (HTMLElement & {
          compact: boolean;
          updateComplete: Promise<unknown>;
        })[];
        grid.count = () => undefined;
        grid.style.gridTemplateColumns = `repeat(${all.length}, ${width}px)`;
        grid.style.width = "max-content";
        if (font !== null) grid.style.setProperty("--sb-font-family", font);
        for (const tile of all) tile.compact = width < 177;
        await Promise.all(all.map((tile) => tile.updateComplete));
      },
      [width, font] as const,
    );
}

const level = (a: Box, b: Box) => a.top < b.bottom - 1 && b.top < a.bottom - 1;
const aside = (a: Box, b: Box) => Math.max(a.left - b.right, b.left - a.right);

test.describe("sets its own widths, once is enough", () => {
  test.beforeEach(({ page: _page }, info) => {
    test.skip(info.project.name !== "desktop");
  });

  for (const scale of [0.85, 1, 1.2, 1.5, 2])
    for (const words of [false, true])
      for (const font of [null, WIDE])
        test(`${scale * 100} %${words ? ", with words" : ""}${font ? ", wide font" : ""}`, async ({
          page,
        }) => {
          await page.setViewportSize({ width: 1280, height: 900 });
          for (const language of ["en", "nl"] as const) {
            await house(page, { words, scale, language });
            for (const width of WIDTHS) {
              // There the temperature alone is wider than the tile, so only the rest is measured.
              const tooWide = scale === 2 && font !== null && width < 160;
              await row(page, width, font);
              const all = await tiles(page);
              expect(all.length).toBe(Object.keys(ROOMS).length);
              const edge = width < 177 ? 13 : 17;
              for (const one of all) {
                const { room, tile, name, temp, pill, lone, corner, damp, units, press } = one;
                const what = `${room}, ${language}, ${width} px`;
                expect(tile.right - tile.left, what).toBeCloseTo(width, 0);
                // The temperature at the left, the pill at the right, always.
                for (const { left } of temp) expect(left - tile.left, what).toBeLessThan(edge + 3);
                for (const its of pill) {
                  expect(Math.abs(tile.right - its.right - edge), what).toBeLessThanOrEqual(1);
                  for (const text of temp) {
                    if (level(text, its)) {
                      expect(aside(text, its), what).toBeGreaterThanOrEqual(7.5);
                      expect(Math.abs(middle(text) - middle(its)), what).toBeLessThanOrEqual(
                        3 * Math.max(1, scale),
                      );
                    } else {
                      // Under it only when there is no room, or for the whole row with large text.
                      const need = text.right - text.left + 8 + its.right - its.left;
                      if (scale <= 1) expect(need, what).toBeGreaterThan(width - 2 * edge - 1);
                    }
                  }
                }
                const last = name[name.length - 1] as Box;
                expect(last.left - tile.left, what).toBeLessThan(edge + 3);
                // Signs stand apart from the name, and at the right when they are beside it.
                const signs = [...lone, ...corner];
                for (const sign of [...signs, ...pill, ...damp])
                  for (const text of [...name, ...temp])
                    if (level(sign, text))
                      expect(aside(sign, text), `${what}: apart`).toBeGreaterThanOrEqual(7);
                for (const its of pill)
                  for (const text of name) expect(text.top - its.bottom, what).toBeGreaterThan(6);
                if (signs.length > 0 && damp.length === 0 && level(around(signs), last))
                  expect(tile.right - around(signs).right, what).toBeLessThanOrEqual(edge + 1);
                // The humidity closes the row, or has the line under the name.
                if (damp.length > 0 && !level(around(damp), last))
                  expect(around(damp).top, what).toBeGreaterThanOrEqual(last.bottom - 2);
                // Nothing lies over something else, and nothing leaves the tile.
                const things = [
                  name,
                  temp,
                  pill,
                  ...signs.map((sign) => [sign]),
                  damp,
                  ...units.map(({ sign, lines }) => [sign, ...lines]),
                ];
                things.forEach((mine, index) => {
                  if (tooWide && mine === temp) return;
                  for (const a of mine) {
                    expect(a.left, what).toBeGreaterThanOrEqual(tile.left + edge - 1.5);
                    // At the largest size a wide font may come nearer to the edge.
                    expect(a.right, what).toBeLessThanOrEqual(
                      tile.right - (scale === 2 ? 6 : edge - 1.5),
                    );
                    expect(a.bottom, what).toBeLessThanOrEqual(tile.bottom - 6);
                    for (const b of ([] as Box[]).concat(...things.slice(index + 1)))
                      expect(over(a, b), `${what}: ${JSON.stringify([a, b])}`).toBe(false);
                  }
                });
                for (const button of press) {
                  expect(button.right - button.left, what).toBeGreaterThanOrEqual(43.9);
                  expect(button.bottom - button.top, what).toBeGreaterThanOrEqual(43.9);
                }
              }
              // One row: equally high, and the names at one height.
              const spread = (values: number[]) => Math.max(...values) - Math.min(...values);
              const where = `${language}, ${width} px`;
              expect(spread(all.map(({ tile }) => tile.bottom)), where).toBeLessThanOrEqual(1);
              // Signs and a humidity in large text can need two lines under the name.
              const crowded = ({ lone, corner, damp, name }: (typeof all)[number]) =>
                scale > 1 &&
                lone.length + corner.length > 1 &&
                damp.length > 0 &&
                !level(around(damp), around([...lone, ...corner])) &&
                !level(around([...lone, ...corner]), name[name.length - 1] as Box);
              const at = all
                .filter((one) => !crowded(one))
                .map(({ name }) =>
                  words ? (name[0]?.top ?? 0) : (name[name.length - 1]?.bottom ?? 0),
                );
              expect(at.length, where).toBeGreaterThanOrEqual(all.length - 3);
              expect(spread(at), `${where}: ${JSON.stringify(at)}`).toBeLessThanOrEqual(1);
            }
          }
        });
});

test("two rooms beside each other on a phone keep the pill next to the temperature", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "phone");
  for (const width of [360, 375, 390, 430])
    for (const scale of [0.85, 1])
      for (const language of ["en", "nl"] as const) {
        await page.setViewportSize({ width, height: 800 });
        await house(page, { words: false, scale, language });
        const all = await tiles(page);
        const what = `${width} px, ${scale}, ${language}`;
        expect(new Set(all.map(({ tile }) => Math.round(tile.left))).size, what).toBe(2);
        // With the fonts of phones all of them fit, at 360 px too: measured with Roboto and the font of Apple.
        // A device with a wider font can have less room than the two need: only then the pill goes lower.
        const wide = (boxes: readonly Box[]) => around(boxes).right - around(boxes).left;
        for (const { room, tile, temp, pill } of all.filter(({ room }) => room !== ""))
          if (temp.length > 0 && pill.length > 0)
            expect(
              level(temp[0] as Box, pill[0] as Box) ||
                wide(temp) + wide(pill) + 8 > tile.right - tile.left - 2 * 13,
              `${room}, ${what}`,
            ).toBe(true);
      }
});
