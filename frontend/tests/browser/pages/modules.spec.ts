// The modules on top of Home and their page in the gear menu (docs/contracts/3.2-modules.md), in the demo.
import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { doubleText } from "../double-text.ts";
import { expect, test } from "../fixtures.ts";

const block = (page: Page) => page.locator("snugboard-block");
const extras = (page: Page) => page.locator("snugboard-edit-modules");
const part = (page: Page, name: string) => extras(page).locator(`[data-part="${name}"]`);
const row = (page: Page, key: string) => block(page).locator(`.row[data-key="${key}"]`);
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
      await expect(block(page).locator(".hello")).toHaveText(
        lang === "nl" ? "Goedemorgen" : "Good morning",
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
        .locator(".tile .word, .tile .soft")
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
    if (size === 200) expect(new Set(lefts).size).toBe(1);
  });

test("only what opens something is a button", async ({ page }) => {
  await page.goto(address("modules"));
  const tiles = block(page).locator(".tile");
  await expect(tiles).toHaveCount(3);
  await expect(block(page).locator("button.tile")).toHaveCount(2);
  await expect(block(page).locator('div.tile[data-name="media"]')).toContainText("1 playing");
  await expect(block(page).getByRole("list", { name: "Now" }).getByRole("listitem")).toHaveCount(5);
  await expect(block(page).locator("div.row")).toContainText(["Washing machine"]);
  await expect(block(page).locator(".unknown")).toHaveText("Not known now: Dishwasher");
  // What needs attention stands above all of it.
  const strip = await page.locator(".strip").boundingBox();
  const top = await block(page).boundingBox();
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
  await page.goto(address("modules", "&network=slow"));
  await expect(block(page).locator(".hello")).toBeVisible();
  const height = () =>
    block(page)
      .locator(".greeting")
      .evaluate((el) => el.getBoundingClientRect().height);
  const before = await height();
  await expect(block(page).locator(".weather")).toHaveText("7\u00a0°C, partly cloudy");
  await expect(block(page).locator(".clock")).toHaveText(/\d/);
  expect(Math.abs((await height()) - before)).toBeLessThan(1);
});

/** A second block next to the real one, with something else in it: the page draws only its own again. */
async function copyWith(page: Page, what: "stale" | "broken"): Promise<void> {
  await page.locator("snugboard-demo-root").evaluate((root, change) => {
    type Input = { input: { home: object; source: object } };
    const real = root.shadowRoot?.querySelector("snugboard-block") as unknown as Element & Input;
    const copy = document.createElement("snugboard-block") as unknown as Element & Input;
    copy.className = "copy";
    const { input } = real;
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
  await block(page).evaluate((el) => {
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
  await expect(copy(page).locator(".row")).toHaveCount(0);
  await expect(copy(page).locator(".weather")).toHaveText("Weather not known");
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
      await expect(block(page).locator(".hello")).toHaveCount(0);
      await expect(block(page).locator(".hello")).toBeVisible();
      await page.waitForTimeout(300);
      const places = await placesOf(page);
      expect(Math.max(...places) - Math.min(...places)).toBeLessThanOrEqual(8);
    });

test("a row that comes in an empty list moves the rooms, and a press then opens none", async ({
  page,
}) => {
  await page.goto(address("modules"));
  await expect(row(page, "music2")).toBeVisible();
  // The page gives the block its data again with every change of a state, so ours is given again too.
  const say = (rows: "none" | "one") =>
    block(page).evaluate((el, which) => {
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
  await expect(block(page).locator(".row")).toHaveCount(0);
  await expect.poll(() => pressOf(page), { intervals: [20] }).toBe("none");
  await expect.poll(() => pressOf(page)).toBe("");
  const tile = page.locator('snugboard-room-tile[area-id="living-room"]');
  const before = await tile.boundingBox();
  await say("one");
  await expect(block(page).locator(".row")).toHaveCount(1);
  await expect.poll(() => pressOf(page), { intervals: [20] }).toBe("none");
  expect((await tile.boundingBox())?.y).toBeGreaterThan((before?.y ?? 0) + 40);
  await page.mouse.click((before?.x ?? 0) + 30, (before?.y ?? 0) + (before?.height ?? 0) - 10);
  await expect(page.locator(".page-title")).toHaveText("Home");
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
  await expect(block(page)).toHaveText(/\S/);
  // The rooms move up: a press does nothing for a moment, and works after that.
  expect(await pressOf(page)).toBe("none");
  expect((await block(page).boundingBox())?.height).toBeLessThan(60);
  await expect.poll(() => pressOf(page)).toBe("");
  await axe(page);
});

for (const house of ["hostile", "empty", "huge"])
  test(`the block in the house "${house}"`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("dialog", () => errors.push("a dialog"));
    await page.goto(`/demo.html?house=${house}&settings=modules&lang=en`);
    await expect(block(page).locator(".hello")).toBeVisible();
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
  await extras(page).getByRole("checkbox", { name: "Show on Home" }).check();
  await extras(page).getByRole("searchbox").fill("washer");
  await extras(page)
    .getByRole("checkbox", { name: /Washer program/ })
    .check();
  await expect(page.locator("snugboard-edit-bar")).toContainText("Washer program is in the list.");
  const mine = part(page, "row select.washer_program");
  await mine.locator(".part").click();
  await expect(mine).toContainText("Nothing is chosen yet, so it never shows.");
  await axe(page);
  await mine.getByRole("checkbox", { name: /^eco/i }).check();
  await expect(mine).not.toContainText("it never shows");
  await mine.getByRole("textbox", { name: "Its name in the list" }).fill("Washing machine");
  await page.keyboard.press("Tab");
  // The example shows it before anything is kept.
  await expect(extras(page).locator("snugboard-block .row")).toContainText("Washing machine");
  await expect(extras(page).locator("snugboard-block button.row")).toHaveCount(0);
  await axe(page);
  await done(page);
  await expect(block(page).locator(".row")).toContainText("Washing machine");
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
  await expect(robot.getByRole("checkbox", { name: "returning", exact: true })).toBeVisible();
  const type = async (state: string) => {
    await robot.getByRole("textbox", { name: /Another state/ }).fill(state);
    await robot.getByRole("button", { name: "Add this state" }).click();
  };
  // Only capitals differ: the known one is offered, and nothing is stored before the choice.
  await type("Returning");
  await expect(robot).toContainText("Home Assistant writes “returning”.");
  await expect(robot.locator('input[value="Returning"]')).toHaveCount(0);
  await axe(page);
  await robot.getByRole("button", { name: "Use “returning”" }).click();
  await expect(robot.locator('input[value="returning"]')).toBeChecked();
  await expect(robot.locator(".odd")).toHaveCount(0);
  // Not known at all: it can be used, and it says what it needs.
  await type("Dancing");
  await expect(robot.locator('input[value="Dancing"]')).toBeChecked();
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
    .getByRole("checkbox", { name: /Always show it/ })
    .check();
  await done(page);

  await page.locator(".round.gear").click();
  await page.locator("snugboard-edit-look .modules").click();
  await part(page, "now").locator(".part").first().click();
  await part(page, "row music2").locator(".part").click();
  await expect(part(page, "row music2")).toContainText("An administrator chose");
  await expect(part(page, "row music2").getByRole("checkbox")).toHaveCount(0);
  await part(page, "row heating").locator(".part").click();
  await part(page, "row heating").getByRole("checkbox", { name: "Hide it for me" }).check();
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
