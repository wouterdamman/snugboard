// "Words next to signs" on the tiles of Home: every word stands beside its own sign, on a line under the
// name, and nothing lies over something else. Measured, because a word that is only there can still be
// glued to the name. The house is invented here; the demo shell draws it.
import { mkdirSync } from "node:fs";
import { expect, test } from "../fixtures.ts";
import {
  around,
  type Box,
  DAMP,
  DARK,
  DOOR,
  house,
  MUSIC,
  middle,
  over,
  ROOMS,
  SMOKE,
  type Thing,
  tiles,
  USED,
} from "./tile-house.ts";

const WORDS = {
  en: ["Playing", "In use", "1 on", "Off", "Humidity 48%"],
  nl: ["Speelt", "In gebruik", "1 aan", "Uit", "Vocht 48%"],
};

test.describe("sets its own widths, once is enough", () => {
  test.beforeEach(({ page: _page }, info) => {
    test.skip(info.project.name !== "desktop");
  });

  for (const width of [390, 820, 1280])
    for (const scale of [1, 2])
      for (const language of ["en", "nl"] as const)
        test(`every word beside its sign, under the name, at ${width} px, ${scale * 100} %, ${language}`, async ({
          page,
        }) => {
          await page.setViewportSize({ width, height: 900 });
          await house(page, { words: true, scale, language });
          const all = await tiles(page);
          const [plays, used, on, off, damp] = WORDS[language];
          const wanted = Object.values(ROOMS).map((things) => [
            ...(things.includes(MUSIC) ? [plays] : []),
            ...(things.includes(USED) ? [used] : []),
            // With a warning in the corner the lamp is one of the rows.
            ...(things.includes(DOOR) || things.includes(SMOKE)
              ? [things.includes(DARK) ? off : on]
              : []),
            ...(things.includes(DAMP) ? [damp] : []),
          ]);
          expect(all.map(({ units }) => units.map(({ word }) => word))).toEqual(wanted);
          for (const { room, tile, name, temp, pill, lone, corner, lamp, units } of all) {
            expect([...lone, ...corner], `${room}: no sign without its word`).toEqual([]);
            for (const button of lamp) {
              expect(button.right - button.left, room).toBeGreaterThanOrEqual(44);
              expect(button.bottom - button.top, room).toBeGreaterThanOrEqual(44);
            }
            for (const { word, sign, lines } of units) {
              const what = `${room}, ${word}`;
              // Between its words it may go to a second line, with large text on a narrow tile.
              const most = scale === 2 && word.includes(" ") ? 2 : 1;
              expect(lines.length, `${what}: on one line`).toBeLessThanOrEqual(most);
              const text = around(lines);
              const gap = text.left - sign.right;
              expect(gap, `${what}: beside its sign`).toBeGreaterThanOrEqual(3);
              expect(gap, `${what}: beside its sign`).toBeLessThanOrEqual(10);
              expect(Math.abs(middle(text) - middle(sign)), `${what}: level`).toBeLessThanOrEqual(
                2 * scale,
              );
              // On a line below every line of the name.
              for (const line of name)
                expect(text.top, what).toBeGreaterThanOrEqual(line.bottom - 1);
            }
            // Things on the same line stand on the same baseline: they have one size of text.
            const words = units.flatMap(({ lines }) => lines);
            for (const a of words)
              for (const b of words)
                if (Math.abs(middle(a) - middle(b)) < (a.bottom - a.top) / 2)
                  expect(Math.abs(a.bottom - b.bottom), `${room}: baseline`).toBeLessThanOrEqual(1);
            for (const line of name)
              for (const other of [...temp, ...pill, ...words])
                expect(
                  other.bottom <= line.top + 1 || other.top >= line.bottom - 1,
                  `${room}: the name has its own line`,
                ).toBe(true);
            const things = [
              [...name],
              [...temp],
              [...pill],
              ...units.map(({ sign, lines }) => [sign, ...lines]),
            ];
            things.forEach((mine, index) => {
              for (const a of mine) {
                expect(a.left, `${room}: inside`).toBeGreaterThanOrEqual(tile.left);
                expect(a.right, `${room}: inside`).toBeLessThanOrEqual(tile.right);
                expect(a.bottom, `${room}: inside`).toBeLessThanOrEqual(tile.bottom);
                for (const b of ([] as Box[]).concat(...things.slice(index + 1)))
                  expect(over(a, b), `${room}: ${JSON.stringify([a, b])}`).toBe(false);
              }
            });
          }
          // Beside each other: equally high, and the name at the same place.
          const place = (one: (typeof all)[number]) =>
            Math.round((one.name[0]?.top ?? 0) - one.tile.top);
          expect(new Set(all.map(place)).size, JSON.stringify(all.map(place))).toBe(1);
          for (const a of all)
            for (const b of all)
              if (Math.abs(a.tile.top - b.tile.top) < 1)
                expect(Math.abs(a.tile.bottom - b.tile.bottom)).toBeLessThanOrEqual(1);
          const sideways = await page.evaluate(
            () => document.documentElement.scrollWidth - window.innerWidth,
          );
          expect(sideways).toBeLessThanOrEqual(0);
        });

  test("without the setting the signs stand alone and only a screen reader hears the words", async ({
    page,
  }) => {
    await house(page, { words: false, scale: 1, language: "en" });
    const all = await tiles(page);
    expect(all.flatMap(({ units }) => units)).toEqual([]);
    const reasons = (things: readonly Thing[]) =>
      things.filter((thing) => thing === MUSIC || thing === USED).length;
    expect(all.map(({ lone }) => lone.length)).toEqual(Object.values(ROOMS).map(reasons));
    await expect(
      page.getByRole("button", { name: /^Living room\s+2 on\s+In use\s+Playing/ }),
    ).toBeVisible();
  });

  test("the lamp in those rows is a button of its own, for a finger, a keyboard and a screen reader", async ({
    page,
  }) => {
    await house(page, { words: true, scale: 1, language: "en" });
    const tile = page
      .locator("snugboard-room-tile")
      .nth(Object.keys(ROOMS).indexOf("Main bedroom"));
    const lamp = tile.getByRole("button", { name: "Off, Turn on the lights in Main bedroom" });
    await expect(tile.getByRole("button")).toHaveCount(2);
    await expect(tile.getByRole("button", { name: /^Main bedroom\s+Open/ })).toBeVisible();
    await tile.locator(".main").first().focus();
    await page.keyboard.press("Tab");
    await expect(lamp).toBeFocused();
    // Beside it a tap opens the room, on it a tap does not.
    await lamp.click();
    await expect(page.locator(".page-title")).toHaveText("Home");
    const box = (await tile.boundingBox()) as { x: number; y: number; width: number };
    await page.mouse.click(box.x + box.width - 30, box.y + 70);
    await expect(page.locator(".page-title")).toHaveText("Main bedroom");
  });

  // For a person to look at: PICTURES=<folder>.
  const folder = process.env.PICTURES;
  if (folder !== undefined)
    for (const width of [390, 820, 1280])
      for (const theme of ["black", "pastel"])
        for (const [name, look] of Object.entries({
          "": { words: true, scale: 1, language: "en" },
          "-nl": { words: true, scale: 1, language: "nl" },
          "-200": { words: true, scale: 2, language: "en" },
          "-off": { words: false, scale: 1, language: "en" },
        } as const))
          test(`picture ${theme} ${width}${name}`, async ({ page }) => {
            mkdirSync(folder, { recursive: true });
            await page.setViewportSize({ width, height: 900 });
            await house(page, { ...look, theme });
            await page.screenshot({
              path: `${folder}/sign-words${name}-${theme}-${width}.png`,
              fullPage: true,
            });
          });
});
