// A press on the word of a warning opens the room, wherever it lands on that word. The lamp sign of the same
// tile has a button of 44 px: it must never reach into the word, or a press on "Alarm" switches the lamps.
// Real presses, on the real Home: nothing here asks the page what lies where.
import { expect, test } from "../fixtures.ts";
import { DAMP, DARK, DOOR, house, LAMP, SMOKE, tiles, WARM } from "./tile-house.ts";

const HOUSE = {
  Kitchen: [WARM, SMOKE, LAMP, LAMP],
  // The humidity has a line of its own on a phone, and then the lamp sign stands nearest to the word.
  Garage: [WARM, DOOR, LAMP, DAMP],
  Utility: [DOOR, DARK],
  // So that a tile stands under each of them.
  Hall: [WARM, LAMP],
  Study: [WARM, LAMP],
  Attic: [WARM, LAMP],
};

test.describe("sets its own widths, once is enough", () => {
  test.beforeEach(({ page: _page }, info) => {
    test.skip(info.project.name !== "desktop");
  });

  for (const width of [390, 412, 430, 820])
    for (const words of [false, true])
      test(`every press on a warning opens the room, at ${width} px${words ? ", with words" : ""}`, async ({
        page,
      }) => {
        test.setTimeout(120_000);
        await page.setViewportSize({ width, height: 900 });
        let presses = 0;
        for (const scale of [0.85, 1, 1.2, 1.5, 2]) {
          await house(page, { words, scale, language: "en" }, HOUSE);
          // What a press did: the room that it opens, or the calls that it sends.
          await page.evaluate(() => {
            const did: string[] = [];
            Object.assign(window, { did });
            document.addEventListener(
              "snugboard-navigate",
              (event) => {
                event.stopPropagation();
                did.push(`open ${(event as CustomEvent<{ areaId: string }>).detail.areaId}`);
              },
              true,
            );
            document.addEventListener("demo-call", () => did.push("call"), true);
          });
          const did = () =>
            page.evaluate(() => (window as unknown as { did: string[] }).did.splice(0));
          // The page takes no press just after tiles changed places.
          await expect
            .poll(() =>
              page
                .locator("snugboard-demo-root")
                .evaluate((root) => (root as HTMLElement).style.pointerEvents),
            )
            .toBe("");
          for (const [index, room] of ["Kitchen", "Garage", "Utility"].entries()) {
            await page
              .locator("snugboard-room-tile")
              .nth(index)
              .evaluate((tile) => tile.scrollIntoView({ block: "center", behavior: "instant" }));
            const one = (await tiles(page))[index];
            const pill = one?.pill[0];
            const lamp = one?.lamp[0];
            if (pill === undefined || lamp === undefined) throw new Error(`${room} has no warning`);
            const what = `${room}, ${scale * 100} %`;
            const [wide, high] = [pill.right - pill.left, pill.bottom - pill.top];
            // Every other pixel from the top to the lowest one, at five places next to each other.
            const rows = Math.ceil(high / 2);
            for (let down = 0; down <= rows; down += 1)
              for (const across of [0.04, 0.3, 0.5, 0.7, 0.96])
                await page.mouse.click(
                  pill.left + wide * across,
                  pill.top + 0.5 + ((high - 1) * down) / rows,
                );
            // The last press can still be on its way.
            const all: string[] = [];
            await expect
              .poll(async () => all.push(...(await did())), what)
              .toBeGreaterThanOrEqual((rows + 1) * 5);
            expect(new Set(all), what).toEqual(new Set([`open r${index}`]));
            expect(all.length, what).toBe((rows + 1) * 5);
            presses += all.length;
            // The lamp kept its size, and answers from its top to its bottom.
            expect(lamp.right - lamp.left, what).toBeGreaterThanOrEqual(43.9);
            expect(lamp.bottom - lamp.top, what).toBeGreaterThanOrEqual(43.9);
            for (const end of ["top", "bottom"] as const) {
              // Measured again: after a call the tile says how it went, and its signs can move for that.
              const now = (await tiles(page))[index]?.lamp[0] ?? lamp;
              await page.mouse.click(
                (now.left + now.right) / 2,
                now[end] + (end === "top" ? 1 : -1),
              );
              await expect
                .poll(async () => (await did()).includes("call"), `${what}, ${end}`)
                .toBe(true);
              await expect(
                page.locator("snugboard-room-tile").nth(index).locator("button.lamp"),
              ).toHaveAttribute("aria-busy", "false");
            }
          }
        }
        console.log(`${width} px${words ? ", with words" : ""}: ${presses} presses`);
      });
});
