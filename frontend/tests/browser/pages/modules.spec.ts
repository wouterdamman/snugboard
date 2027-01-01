// The modules on top of Home and their page in the gear menu (docs/contracts/3.2-modules.md), in the demo.
import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { doubleText } from "../double-text.ts";
import { expect, test } from "../fixtures.ts";

const block = (page: Page) => page.locator("snugboard-block");
/** The one above the rooms. The date and the clock are another one. */
const main = (page: Page) => page.locator("snugboard-arrange .main snugboard-block");
const title = (page: Page) => page.locator(".page-title");
const extras = (page: Page) => page.locator("snugboard-edit-modules");
const part = (page: Page, name: string) => extras(page).locator(`[data-part="${name}"]`);
const row = (page: Page, key: string) => block(page).locator(`[data-key="${key}"]`);
const rows = (page: Page) => block(page).locator("[data-key]");
const axe = async (page: Page) =>
  expect((await new AxeBuilder({ page }).analyze()).violations.map(({ id }) => id)).toEqual([]);
const address = (settings: string, more = "") =>
  `/demo.html?house=default&settings=${settings}&lang=en${more}`;

async function openExtras(page: Page, settings = "none", more = ""): Promise<void> {
  await page.goto(address(settings, more));
  await page.locator(".round.gear").click();
  await page.locator("snugboard-edit-look .modules").click();
  await expect(extras(page).locator(".example")).toBeVisible();
}
const done = async (page: Page) => {
  await page.locator("snugboard-edit-bar .main").click();
  await expect(page.locator("snugboard-edit-bar")).toHaveCount(0);
};

test("without a module there is no block and no file for it", async ({ page }) => {
  const scripts: string[] = [];
  page.on("response", async (response) => {
    if (response.url().endsWith(".js")) scripts.push(await response.text().catch(() => ""));
  });
  await page.goto(address("none"));
  await expect(page.locator("snugboard-room-tile").first()).toBeVisible();
  await page.waitForLoadState("networkidle");
  await expect(block(page)).toHaveCount(0);
  expect(scripts.length).toBeGreaterThan(3);
  expect(scripts.some((text) => text.includes('define("snugboard-block"'))).toBe(false);
});

for (const [width, theme, lang] of [
  [390, "black", "nl"],
  [820, "pastel", "en"],
  [1280, "black", "en"],
] as const)
  for (const size of [100, 200])
    test(`the block at ${width} px, ${theme}, ${size} % text`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`/demo.html?house=default&settings=modules&lang=${lang}&theme=${theme}`);
      await expect(title(page)).toHaveText(
        lang === "nl" ? "Thuis: Goedemorgen" : "Home: Good morning",
      );
      if (size === 200) await doubleText(page, "snugboard-demo-root");
      await expect(block(page).locator(".clock")).toHaveText(/^\d\d:\d\d$/);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        ),
      ).toBeLessThanOrEqual(0);
      await axe(page);
    });

for (const [width, size] of [
  [320, 100],
  [360, 100],
  [390, 100],
  [320, 200],
  [390, 200],
] as const)
  test(`no word of a tile breaks at ${width} px, ${size} % text`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/demo.html?house=default&settings=modules&lang=nl");
    await expect(block(page).locator(".tile")).toHaveCount(3);
    if (size === 200) await doubleText(page, "snugboard-demo-root");
    const broken = () =>
      block(page)
        .locator(".tile .word, .tile .says")
        .evaluateAll((all) =>
          all.flatMap((element) => {
            const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
            const found: string[] = [];
            for (let node = walker.nextNode(); node; node = walker.nextNode())
              for (const { 0: word, index } of (node.textContent ?? "").matchAll(/\S+/g)) {
                const range = document.createRange();
                range.setStart(node, index);
                range.setEnd(node, index + word.length);
                if (range.getClientRects().length > 1) found.push(word);
              }
            return found;
          }),
        );
    await expect.poll(broken).toEqual([]);
    const lefts = await block(page)
      .locator(".tile")
      .evaluateAll((all) => all.map((tile) => tile.getBoundingClientRect().left));
    // All next to each other, and with very large text in fewer columns.
    expect(new Set(lefts).size).toBe(size === 100 ? 3 : 2);
  });

test("only what opens something is a button", async ({ page }) => {
  await page.goto(address("modules"));
  const tiles = block(page).locator(".tile");
  await expect(tiles).toHaveCount(3);
  await expect(block(page).locator("button.tile")).toHaveCount(2);
  await expect(block(page).locator('div.tile[data-name="media"]')).toContainText("Playing");
  await expect(block(page).getByRole("list", { name: "Now" }).getByRole("listitem")).toHaveCount(5);
  await expect(block(page).locator("div.card, div.row")).toContainText(["Washing machine"]);
  await expect(block(page).locator(".unknown")).toHaveText("Not known now: Dishwasher");
  // What needs attention stands above all of it.
  const strip = await page.locator(".strip").boundingBox();
  const top = await main(page).boundingBox();
  expect(strip && top && strip.y + strip.height <= top.y).toBe(true);

  // The history comes from Home itself, with the keyboard, and the focus comes back.
  await row(page, "warm").focus();
  await page.keyboard.press("Enter");
  const dialog = page.locator("snugboard-history-dialog dialog");
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(row(page, "warm")).toBeFocused();

  await block(page).getByRole("button", { name: "Climate" }).click();
  await expect(page.locator(".page-title")).toHaveText("Climate");
});

test("nothing below moves when the clock and the weather are there", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(address("modules", "&network=slow"));
  const line = block(page).locator(".line");
  await expect(line).toBeVisible();
  const height = () => line.evaluate((el) => el.getBoundingClientRect().height);
  const before = await height();
  await expect(line.locator(".moment")).toHaveText(
    "Tuesday 29 December \u00b7 7\u00b0 partly cloudy",
  );
  await expect(block(page).locator(".clock")).toHaveText(/\d/);
  expect(Math.abs((await height()) - before)).toBeLessThan(1);
});

const box = async (page: Page, selector: string) => {
  const found = await page.locator(selector).first().boundingBox();
  if (found === null) throw new Error(`nothing at ${selector}`);
  return { ...found, right: found.x + found.width, bottom: found.y + found.height };
};

test("on a wide screen the clock and Now stand at the left and the tiles and rooms at the right", async ({
  page,
}) => {
  for (const width of [900, 1024, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto(address("modules"));
    await expect(row(page, "music2")).toBeVisible();
    const [strip, clock, now, tiles, floors] = [
      await box(page, ".strip"),
      await box(page, ".clock"),
      await box(page, ".rows"),
      await box(page, ".tiles"),
      await box(page, ".floors"),
    ];
    expect(strip.bottom).toBeLessThan(clock.y);
    expect(clock.bottom).toBeLessThan(now.y);
    expect(now.right).toBeLessThan(tiles.x);
    expect(tiles.x).toBe(floors.x);
    expect(tiles.bottom).toBeLessThanOrEqual(floors.y);
  }
  // One pixel less, or larger text, and it is one column.
  await page.setViewportSize({ width: 860, height: 800 });
  await expect(block(page).locator(".pairs")).toBeVisible();
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(block(page).locator(".rows")).toBeVisible();
  await doubleText(page, "snugboard-demo-root");
  await expect
    .poll(async () => (await box(page, ".floors")).x - (await box(page, ".rows")).x)
    .toBeLessThan(2);
});

/** What somebody chose, in the place of the settings of the demo. */
const choose = (page: Page, modules: object, look: object = {}, menu = false) =>
  page.locator("snugboard-demo-root").evaluate(
    (root, [layer, more, withMenu]) => {
      type Home = { settings: { look: object } };
      const shell = root as unknown as { home: Home; openMenu: unknown; requestUpdate(): void };
      const { home } = shell;
      if (withMenu) shell.openMenu = () => undefined;
      const settings = {
        ...home.settings,
        modules: [layer],
        look: { ...home.settings.look, ...more },
      };
      shell.home = { ...home, settings } as Home;
      shell.requestUpdate();
    },
    [modules, look, menu] as const,
  );
const NOW = { on: true, lamps: true };
const TILES = { on: true };

test("without a clock or without Now there is one column, and no empty place", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  for (const modules of [
    { greeting: TILES },
    { greeting: TILES, summary: TILES },
    { now: NOW, summary: TILES },
    { greeting: TILES, now: { on: true } },
    { summary: TILES },
  ]) {
    await page.goto(address("modules"));
    await expect(row(page, "music2")).toBeVisible();
    await choose(page, modules);
    await expect.poll(async () => (await box(page, ".floors")).x).toBe(32);
    await expect(block(page).locator(".left")).toHaveCount(0);
    await expect(title(page)).toHaveText("greeting" in modules ? "Home: Good morning" : "Home");
  }
  // Nothing goes on: its column stands there and says so, or the rooms would jump.
  const nothing = { greeting: TILES, now: { on: true, rows: { a: { entity: "light.none" } } } };
  await choose(page, nothing);
  await expect(block(page).locator(".left")).toBeVisible();
  // The two columns do not fit with large text: one column from the start, or the rooms would jump later.
  await choose(page, nothing, { textScale: 1.5 });
  await expect(block(page).locator(".left")).toHaveCount(0);
});

for (const width of [320, 360, 390])
  for (const menu of [false, true])
    test(`the title does not break and the line is on the first screen, ${width} px, menu ${menu}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 844 });
      await page.goto("/demo.html?house=default&settings=modules&lang=nl");
      await expect(title(page)).toHaveText("Thuis: Goedemorgen");
      // Wider than the fonts of Android and of an iPhone.
      await page
        .locator("snugboard-demo-root")
        .evaluate((root) => (root as HTMLElement).style.setProperty("--sb-font-family", "Arial"));
      const layer = { greeting: { on: true, weather: ["weather.home"] }, summary: TILES, now: NOW };
      for (const textScale of [0.85, 1, 1.15, 1.5, 2]) {
        await choose(page, layer, { textScale }, menu);
        await expect(page.locator(".round.menu")).toHaveCount(menu ? 1 : 0);
        await page.evaluate(() => new Promise((done) => requestAnimationFrame(done)));
        const lines = await title(page).evaluate((el) => {
          const range = document.createRange();
          range.selectNodeContents(el);
          const tops = Array.from(range.getClientRects())
            .filter(({ width }) => width > 2)
            .map(({ top }) => Math.round(top));
          return { lines: new Set(tops).size, wide: el.scrollWidth - el.clientWidth };
        });
        expect(lines, `text ${textScale}`).toEqual({ lines: 1, wide: 0 });
        // The demo has a bar above the page. Without it the line stands this far from the top.
        const top = await box(page, ".top");
        const strip = await box(page, ".strip");
        const nav = await box(page, ".nav-items");
        expect(strip.bottom - top.y + 16, `text ${textScale}`).toBeLessThan(844 - nav.height);
      }
    });

test("an alarm stands straight under the title, above the date and the clock", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/demo.html?house=huge&settings=modules&lang=en");
  await expect(page.locator('.strip[data-state="alarm"]')).toBeVisible();
  await expect(block(page).locator(".clock")).toBeVisible();
  const [top, strip, line] = [
    await box(page, ".top"),
    await box(page, ".strip"),
    await box(page, ".line"),
  ];
  expect(strip.y - top.bottom).toBeLessThan(20);
  expect(strip.bottom).toBeLessThan(line.y);
  await page.goto(address("modules"));
  await expect(block(page).locator(".clock")).toBeVisible();
  expect((await box(page, ".line")).bottom).toBeLessThan((await box(page, ".strip")).y);
});

test("two rooms beside each other on a phone, and one when a word does not fit", async ({
  page,
}) => {
  const lefts = () =>
    page
      .locator("snugboard-room-tile")
      .evaluateAll((all) => new Set(all.map((tile) => tile.getBoundingClientRect().left)).size);
  for (const [width, house, columns] of [
    [390, "default", 2],
    [360, "default", 2],
    [320, "default", 1],
    [390, "hostile", 1],
  ] as const) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto(`/demo.html?house=${house}&lang=en`);
    await expect(page.locator(".floors snugboard-room-tile").first()).toBeVisible();
    expect(await lefts()).toBe(columns);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/demo.html?house=default&lang=en");
  await expect(page.locator(".floors")).toBeVisible();
  await doubleText(page, "snugboard-demo-root");
  await expect.poll(lefts).toBe(1);
});

test("a person chooses the sign of a row", async ({ page }) => {
  const drawn = (key: string) => row(page, key).locator(".sign path").getAttribute("d");
  await page.goto(address("modules"));
  await expect(row(page, "music2")).toBeVisible();
  const note = await drawn("music2");
  await openExtras(page, "modules");
  await page.locator("snugboard-edit-bar .switch").click();
  await part(page, "now").locator(".part").first().click();
  await part(page, "row music2").locator(".part").click();
  await expect(part(page, "row music2").getByRole("radio", { name: "By itself" })).toBeChecked();
  await part(page, "row music2").getByRole("radio", { name: "Television" }).check();
  await done(page);
  expect(await drawn("music2")).not.toBe(note);
});

/** A second block next to the real one, with something else in it: the page draws only its own again. */
async function copyWith(page: Page, what: "stale" | "broken"): Promise<void> {
  await page.locator("snugboard-demo-root").evaluate((root, change) => {
    type Input = { input: { home: object; source: object } };
    const around = root.shadowRoot?.querySelector("snugboard-arrange");
    const real = around?.shadowRoot?.querySelector(".main snugboard-block") as unknown as Element &
      Input;
    const copy = document.createElement("snugboard-block") as unknown as Element & Input;
    copy.className = "copy";
    const input = { ...real.input, parts: ["line", "summary", "now"] };
    copy.input =
      change === "stale"
        ? { ...input, home: { ...input.home, connection: "reconnecting", freshness: "stale" } }
        : {
            ...input,
            source: {
              serverNow: () => {
                throw new Error("broken on purpose");
              },
            },
          };
    real.after(copy);
  }, what);
}
const copy = (page: Page) => page.locator("snugboard-block.copy");

test("when the block gets another height the rooms take no press for a moment", async ({
  page,
}) => {
  await page.goto(address("modules"));
  await expect(row(page, "music2")).toBeVisible();
  const press = () =>
    page.locator(".floors").evaluate((el) => (el as HTMLElement).style.pointerEvents);
  await expect.poll(press).toBe("");
  await main(page).evaluate((el) => {
    (el as HTMLElement).style.height = `${el.clientHeight + 50}px`;
  });
  await expect.poll(press, { intervals: [20] }).toBe("none");
  await expect.poll(press).toBe("");
});

test("on old data nothing is said to go on", async ({ page }) => {
  await page.goto(address("modules"));
  await expect(row(page, "music2")).toBeVisible();
  await copyWith(page, "stale");
  await expect(copy(page)).toContainText("Old data: what is going on is not known.");
  await expect(copy(page).locator("[data-key]")).toHaveCount(0);
  await expect(copy(page).locator(".moment")).toContainText("Weather not known");
  await expect(copy(page).locator('[data-name="media"]')).toContainText("Old data");
});

test("a part that fails says so, and the others go on", async ({ page }) => {
  await page.goto(address("modules"));
  await expect(row(page, "music2")).toBeVisible();
  await copyWith(page, "broken");
  await expect(copy(page).locator(".failed")).toHaveText("This part cannot be shown.");
  await expect(copy(page).locator(".tile")).toHaveCount(3);
});

/** The address of the file of the block, from a first visit. */
async function fileOf(page: Page): Promise<string> {
  let file = "";
  page.on("response", async (response) => {
    if (!response.url().endsWith(".js")) return;
    const text = await response.text().catch(() => "");
    if (text.includes('define("snugboard-block"')) file = response.url();
  });
  await page.goto(address("modules"));
  await expect.poll(() => file).not.toBe("");
  return file;
}
/** Every place where the first room stood since the page opened, in px from the top of the page. */
const watchRooms = (page: Page) =>
  page.addInitScript(() => {
    const places: number[] = [];
    (window as never as { places: number[] }).places = places;
    const look = () => {
      const tile = document
        .querySelector("snugboard-demo-root")
        ?.shadowRoot?.querySelector(".floors snugboard-room-tile");
      if (tile) places.push(tile.getBoundingClientRect().top + window.scrollY);
      requestAnimationFrame(look);
    };
    look();
  });
const placesOf = (page: Page) =>
  page.evaluate(() => (window as never as { places: number[] }).places);
const pressOf = (page: Page) =>
  page.locator(".floors").evaluate((el) => (el as HTMLElement).style.pointerEvents);

for (const width of [390, 820, 1280])
  for (const lang of ["en", "nl"])
    test(`the rooms stay where they are when the block arrives late, ${width} px, ${lang}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      const file = await fileOf(page);
      await page.route(file, async (route) => {
        await new Promise((resolve) => setTimeout(resolve, 700));
        await route.continue();
      });
      await watchRooms(page);
      await page.goto(`/demo.html?house=default&settings=modules&lang=${lang}`);
      await expect(page.locator("snugboard-room-tile").first()).toBeVisible();
      await expect(title(page)).toContainText(lang === "nl" ? "Goedemorgen" : "Good morning");
      await expect(block(page).locator(".clock")).toHaveCount(0);
      await expect(block(page).locator(".clock")).toBeVisible();
      await page.waitForTimeout(300);
      const places = await placesOf(page);
      expect(Math.max(...places) - Math.min(...places)).toBeLessThanOrEqual(8);
    });

test("a row that comes in an empty list moves the rooms, and a press then opens none", async ({
  page,
}) => {
  // In two columns Now moves nothing.
  await page.setViewportSize({ width: 820, height: 900 });
  await page.goto(address("modules"));
  await expect(row(page, "music2")).toBeVisible();
  // The page gives the block its data again with every change of a state, so ours is given again too.
  const say = (rows: "none" | "one") =>
    main(page).evaluate((el, which) => {
      const it = el as unknown as { input: { home: { settings: object } }; ours?: unknown };
      const proto = Object.getPrototypeOf(el) as object;
      const { set } = Object.getOwnPropertyDescriptor(proto, "input") as PropertyDescriptor;
      const { home } = it.input;
      const lamps = { on: true, lamps: which === "one" };
      const settings = { ...home.settings, modules: [{ now: lamps }] };
      const input = { ...it.input, home: { ...home, settings } };
      Reflect.deleteProperty(el, "input");
      set?.call(el, input);
      Object.defineProperty(el, "input", { configurable: true, get: () => input, set: () => {} });
    }, rows);
  await say("none");
  await expect(rows(page)).toHaveCount(0);
  await expect.poll(() => pressOf(page), { intervals: [20] }).toBe("none");
  await expect.poll(() => pressOf(page)).toBe("");
  const tile = page.locator('snugboard-room-tile[area-id="living-room"]');
  const before = await tile.boundingBox();
  await say("one");
  await expect(rows(page)).toHaveCount(1);
  await expect.poll(() => pressOf(page), { intervals: [20] }).toBe("none");
  expect((await tile.boundingBox())?.y).toBeGreaterThan((before?.y ?? 0) + 40);
  await page.mouse.click((before?.x ?? 0) + 30, (before?.y ?? 0) + (before?.height ?? 0) - 10);
  await expect(title(page)).toHaveText("Home: Good morning");
  await expect.poll(() => pressOf(page)).toBe("");
});

test("when the file does not come Home says so, has its rooms and no hole", async ({ page }) => {
  const file = await fileOf(page);
  await page.route(file, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 500));
    await route.abort();
  });
  await page.goto(address("modules"));
  await expect(page.locator("snugboard-room-tile").first()).toBeVisible();
  await expect(page.locator(".strip")).toBeVisible();
  // The rooms move up: a press does nothing for a moment, and works after that.
  await expect.poll(() => pressOf(page), { intervals: [20] }).toBe("none");
  await expect(main(page)).toHaveText(/\S/);
  await expect(main(page).locator(".wait")).toHaveCount(0);
  expect((await main(page).boundingBox())?.height).toBeLessThan(60);
  await expect.poll(() => pressOf(page)).toBe("");
  await axe(page);
});

test("without the file that puts them in their places Home has its title and its rooms", async ({
  page,
}) => {
  let file = "";
  page.on("response", async (response) => {
    if (!response.url().endsWith(".js")) return;
    const text = await response.text().catch(() => "");
    if (text.includes('define("snugboard-arrange"')) file = response.url();
  });
  await page.goto(address("modules"));
  await expect.poll(() => file).not.toBe("");
  await page.route(file, (route) => route.abort());
  await page.goto(address("modules"));
  await expect(page.locator(".floors snugboard-room-tile").first()).toBeVisible();
  await expect(title(page)).toHaveText("Home");
  await expect(page.locator(".strip")).toBeVisible();
  await expect(page.locator(".no-rooms")).toBeVisible();
});

for (const house of ["hostile", "empty", "huge"])
  test(`the block in the house "${house}"`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("dialog", () => errors.push("a dialog"));
    await page.goto(`/demo.html?house=${house}&settings=modules&lang=en`);
    await expect(block(page).locator(".clock")).toBeVisible();
    await expect(block(page).locator(".failed")).toHaveCount(0);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      ),
    ).toBeLessThanOrEqual(0);
    expect(errors).toEqual([]);
  });

test("a person turns Now on, chooses something and says when it shows", async ({ page }) => {
  await openExtras(page);
  await expect(page.locator(".page-title")).toHaveText("Extras");
  await expect(extras(page)).toContainText("Nothing to show yet.");
  await part(page, "now").locator(".part").first().click();
  await extras(page).getByRole("switch", { name: "Show on Home" }).check();
  await extras(page).getByRole("searchbox").fill("washer");
  await extras(page)
    .getByRole("switch", { name: /Washer program/ })
    .check();
  await expect(page.locator("snugboard-edit-bar")).toContainText("Washer program is in the list.");
  const mine = part(page, "row select.washer_program");
  await mine.locator(".part").click();
  await expect(mine).toContainText("Nothing is chosen yet, so it never shows.");
  await axe(page);
  await mine.getByRole("switch", { name: /^eco/i }).check();
  await expect(mine).not.toContainText("it never shows");
  await mine.getByRole("textbox", { name: "Its name in the list" }).fill("Washing machine");
  await page.keyboard.press("Tab");
  // The example shows it before anything is kept.
  await expect(extras(page).locator("snugboard-block [data-key]")).toContainText("Washing machine");
  await expect(extras(page).locator("snugboard-block button[data-key]")).toHaveCount(0);
  await axe(page);
  await done(page);
  await expect(rows(page)).toContainText("Washing machine");
  await expect(page.locator(".round.gear")).toBeFocused();
});

test("Extras shows a state as it is, and says when a typed one will not match", async ({
  page,
}) => {
  await openExtras(page, "modules");
  await page.locator("snugboard-edit-bar .switch").click();
  await part(page, "now").locator(".part").first().click();
  const robot = part(page, "row robot");
  await robot.locator(".part").click();
  await robot.getByRole("radio", { name: "While its state is one of these" }).check();
  await expect(robot.getByRole("switch", { name: "returning", exact: true })).toBeVisible();
  const type = async (state: string) => {
    await robot.getByRole("textbox", { name: /Another state/ }).fill(state);
    await robot.getByRole("button", { name: "Add this state" }).click();
  };
  // Only capitals differ: the known one is offered, and nothing is stored before the choice.
  await type("Returning");
  await expect(robot).toContainText("Home Assistant writes “returning”.");
  await expect(robot.getByRole("switch", { name: "Returning", exact: true })).toHaveCount(0);
  await axe(page);
  await robot.getByRole("button", { name: "Use “returning”" }).click();
  await expect(robot.getByRole("switch", { name: "returning", exact: true })).toBeChecked();
  await expect(robot.locator(".odd")).toHaveCount(0);
  // Not known at all: it can be used, and it says what it needs.
  await type("Dancing");
  await expect(robot.getByRole("switch", { name: "Dancing", exact: true })).toBeChecked();
  await expect(robot.locator(".odd")).toContainText(
    "“Dancing” only counts when Home Assistant writes it exactly like that. Now it says “",
  );
  await axe(page);
});

test("a person hides a row of the house, and cannot hide one that always shows", async ({
  page,
}) => {
  await openExtras(page, "modules");
  await page.locator("snugboard-edit-bar .switch").click();
  await part(page, "now").locator(".part").first().click();
  await part(page, "row music2").locator(".part").click();
  await part(page, "row music2")
    .getByRole("switch", { name: /Always show it/ })
    .check();
  await done(page);

  await page.locator(".round.gear").click();
  await page.locator("snugboard-edit-look .modules").click();
  await part(page, "now").locator(".part").first().click();
  await part(page, "row music2").locator(".part").click();
  await expect(part(page, "row music2")).toContainText("An administrator chose");
  await expect(part(page, "row music2").getByRole("switch")).toHaveCount(0);
  await part(page, "row heating").locator(".part").click();
  await part(page, "row heating").getByRole("switch", { name: "Hide it for me" }).check();
  await done(page);
  await expect(row(page, "music2")).toBeVisible();
  await expect(row(page, "heating")).toHaveCount(0);
});

test("the page Extras on a phone in Dutch", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openExtras(page, "modules", "&theme=pastel");
  await page.goto("/demo.html?house=default&settings=modules&lang=nl&theme=pastel");
  await page.locator(".round.gear").click();
  await page.locator("snugboard-edit-look .modules").click();
  await expect(page.locator(".page-title")).toHaveText("Extra's");
  for (const name of ["greeting", "summary", "now"])
    await part(page, name).locator(".part").first().click();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ),
  ).toBeLessThanOrEqual(0);
  await axe(page);
});
