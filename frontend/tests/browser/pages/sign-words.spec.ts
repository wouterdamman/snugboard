// "Words next to signs" on the tiles of Home: every word stands beside its own sign, on a line under the
// name, and nothing lies over something else. Measured, because a word that is only there can still be
// glued to the name. The house is invented here; the demo shell draws it.
import { mkdirSync } from "node:fs";
import type { Page } from "@playwright/test";
import { openDemo } from "../demo-page.ts";
import { expect, test } from "../fixtures.ts";

type Thing = readonly [domain: string, state: string, kind?: string, unit?: string];
const USED: Thing = ["binary_sensor", "on", "occupancy"];
const MUSIC: Thing = ["media_player", "playing"];
const DAMP: Thing = ["sensor", "48", "humidity", "%"];
const WARM: Thing = ["sensor", "20.5", "temperature", "°C"];
const LAMP: Thing = ["light", "on"];
const DARK: Thing = ["light", "off"];
const DOOR: Thing = ["binary_sensor", "on", "door"];
const SMOKE: Thing = ["binary_sensor", "on", "smoke"];

const ROOMS: Readonly<Record<string, readonly Thing[]>> = {
  Study: [WARM],
  Hall: [USED],
  Kitchen: [WARM, DARK, MUSIC],
  "Living room": [WARM, LAMP, LAMP, MUSIC, USED],
  Bathroom: [WARM, DAMP, DARK],
  Bedroom: [WARM, DAMP, LAMP, MUSIC, USED],
  Garage: [WARM, DOOR, LAMP, MUSIC, USED],
  "Main bedroom": [WARM, DOOR, DARK],
  Attic: [WARM, DAMP, SMOKE, LAMP, MUSIC, USED],
  "The large playroom of the children upstairs": [WARM, DAMP, LAMP, MUSIC, USED],
  Shed: [],
};

interface Look {
  readonly words: boolean;
  readonly scale: number;
  readonly language: "en" | "nl";
  readonly theme?: string;
}

async function house(page: Page, { words, scale, language, theme = "black" }: Look) {
  await openDemo(page, `?house=empty&lang=${language}&theme=${theme}`);
  await page.evaluate(
    ([rooms, look]) => {
      const root = document.querySelector("snugboard-demo-root") as unknown as {
        home: { revision: number; settings: { look: object } };
        updateComplete: Promise<unknown>;
      };
      const names = Object.keys(rooms);
      const things = names.flatMap((name, room) =>
        (rooms[name] ?? []).map(([domain, value, kind, unit], index) => {
          const id = `${domain}.r${room}_${index}`;
          const attributes = new Map<string, unknown>();
          if (kind !== undefined) attributes.set("device_class", kind);
          if (unit !== undefined) attributes.set("unit_of_measurement", unit);
          const state = { value, availability: "available", attributes, lastChanged: Date.now() };
          const plain = { deviceId: null, hidden: false, category: null, registered: true };
          return [
            id,
            { ...plain, id, domain, name: id, areaId: `r${room}`, iconName: null, state },
          ];
        }),
      ) as [string, object][];
      const no = { temperatureEntityId: null, humidityEntityId: null };
      const next = {
        connection: "connected",
        freshness: "live",
        revision: root.home.revision + 1,
        floors: new Map([["f", { id: "f", name: "Ground floor", level: 0 }]]),
        areas: new Map(
          names.map((name, i) => [`r${i}`, { id: `r${i}`, name, floorId: "f", ...no }]),
        ),
        entities: new Map(things),
        settings: { ...root.home.settings, look: { ...root.home.settings.look, ...look } },
      };
      root.home = { ...root.home, ...next };
      return root.updateComplete;
    },
    [ROOMS, { textScale: scale, wishes: words ? "extra_labels" : "" }] as const,
  );
  await expect(page.locator("snugboard-room-tile .tile")).toHaveCount(Object.keys(ROOMS).length);
  await page.evaluate(() => document.fonts.ready);
}

/** Every line of text and every sign that somebody sees, per tile, in whole parts of a pixel. */
const tiles = (page: Page) =>
  page.locator("snugboard-room-tile").evaluateAll((all) =>
    all.map((tile) => {
      const root = tile.shadowRoot as ShadowRoot;
      const box = (rect: DOMRect) => ({
        left: rect.left,
        right: rect.right,
        top: rect.top,
        bottom: rect.bottom,
      });
      const seen = (element: Element) =>
        getComputedStyle(element).visibility !== "hidden" && element.closest(".ghost") === null;
      const lines = (element: Element | null) => {
        if (element === null || !seen(element)) return [];
        const found: ReturnType<typeof box>[] = [];
        const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
        while (walker.nextNode()) {
          if (walker.currentNode.textContent?.trim() === "") continue;
          const range = document.createRange();
          range.selectNode(walker.currentNode);
          for (const rect of Array.from(range.getClientRects()))
            if (rect.width > 1 && rect.height > 1) found.push(box(rect));
        }
        return found;
      };
      const signs = (query: string) =>
        Array.from(root.querySelectorAll(query))
          .filter((sign) => seen(sign) && sign.getBoundingClientRect().width > 1)
          .map((sign) => box(sign.getBoundingClientRect()));
      return {
        room: root.querySelector(".name")?.textContent?.trim() ?? "",
        tile: box((root.querySelector(".tile") as Element).getBoundingClientRect()),
        name: lines(root.querySelector(".name")),
        temp: lines(root.querySelector(".first .temp")),
        pill: signs(".top .state-pill"),
        lone: signs(".top .signs > .sb-icon, .top .signs > .dot"),
        corner: signs(".corner .sb-icon"),
        // The button of the lamp lies over its sign and word, in a layer that repeats the rows.
        lamp: Array.from(root.querySelectorAll(".over .unit > .lamp")).map((lamp) => ({
          button: box(lamp.getBoundingClientRect()),
          copy: box((lamp.parentElement as Element).getBoundingClientRect()),
        })),
        units: Array.from(root.querySelectorAll(".main:not(.over) .unit")).map((unit) => ({
          word: unit.textContent?.trim() ?? "",
          all: box(unit.getBoundingClientRect()),
          sign: box((unit.firstElementChild as Element).getBoundingClientRect()),
          lines: lines(unit),
        })),
      };
    }),
  );

type Box = Awaited<ReturnType<typeof tiles>>[number]["tile"];
const over = (a: Box, b: Box) =>
  a.left < b.right - 0.5 &&
  b.left < a.right - 0.5 &&
  a.top < b.bottom - 0.5 &&
  b.top < a.bottom - 0.5;
/** The box around all of them. */
const around = (all: readonly Box[]): Box => ({
  left: Math.min(...all.map(({ left }) => left)),
  right: Math.max(...all.map(({ right }) => right)),
  top: Math.min(...all.map(({ top }) => top)),
  bottom: Math.max(...all.map(({ bottom }) => bottom)),
});
const middle = ({ top, bottom }: Box) => (top + bottom) / 2;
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
            for (const { button, copy } of lamp) {
              const its = units.find(({ word }) => word === on || word === off)?.all as Box;
              for (const side of ["left", "right", "top", "bottom"] as const)
                expect(Math.abs(copy[side] - its[side]), `${room}: ${side}`).toBeLessThanOrEqual(1);
              expect(button.right - button.left, room).toBeGreaterThanOrEqual(44);
              expect(button.bottom - button.top, room).toBeGreaterThanOrEqual(44);
              expect(button.left, room).toBeLessThanOrEqual(its.left);
              expect(button.right, room).toBeGreaterThanOrEqual(its.right);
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
          // Beside each other: equally high, and the name at the same place. Only a warning that needs a
          // line of its own puts it lower.
          const place = (one: (typeof all)[number]) =>
            Math.round((one.name[0]?.top ?? 0) - one.tile.top);
          const lineOfItsOwn = ({ temp, pill }: (typeof all)[number]) =>
            temp.some((a) => pill.some((b) => b.top >= a.bottom - 1));
          const plain = all.filter((one) => !lineOfItsOwn(one));
          expect(plain.length).toBeGreaterThan(1);
          expect(new Set(plain.map(place)).size, JSON.stringify(plain.map(place))).toBe(1);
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
    // The rows are there twice, and a screen reader finds them once.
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
