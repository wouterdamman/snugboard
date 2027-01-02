// The controls (docs/contracts/3.3a-controls.md) in the demo: on the page of a room, in the row on Home, and
// where somebody chooses them.
import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { doubleText } from "../double-text.ts";
import { expect, test } from "../fixtures.ts";

const ROOM = "/demo.html?house=default&settings=controls&room=living-room";
const HOME = "/demo.html?house=default&settings=controls";
const control = (page: Page, name: string) =>
  page.locator("snugboard-control-card").filter({ hasText: name });
const dialog = (page: Page) => page.locator("snugboard-deliberate-dialog dialog");
const axe = async (page: Page) =>
  expect((await new AxeBuilder({ page }).analyze()).violations.map(({ id }) => id)).toEqual([]);
/** Nothing wider than the page, and nothing that a person presses lower than 44 px or over its neighbour. */
async function fits(page: Page): Promise<void> {
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ),
  ).toBeLessThanOrEqual(0);
  const wrong = await page.locator("snugboard-control-card").evaluateAll((cards) =>
    cards.flatMap((card) => {
      const line = card.shadowRoot?.querySelector(".line");
      const box = card.getBoundingClientRect();
      const parts = Array.from(
        card.shadowRoot?.querySelectorAll(".side button, .box, .open, select") ?? [],
      );
      return parts
        .map((element) => element.getBoundingClientRect())
        .filter(
          (it, index, all) =>
            it.height < 43.5 ||
            it.width < 43.5 ||
            it.right > box.right + 0.5 ||
            it.left < box.left - 0.5 ||
            all.some(
              (other, place) =>
                place > index && Math.abs(other.top - it.top) < 20 && other.left < it.right - 0.5,
            ),
        )
        .map(() => line?.textContent?.trim().slice(0, 30));
    }),
  );
  expect(wrong).toEqual([]);
}

// Everything that Home folds on a small screen is open (contract 3.2, section 7).
test.beforeEach(({ page }) =>
  page.addInitScript(() => localStorage.setItem("snugboard.folds", '{"now":true,"controls":true}')),
);

for (const [width, theme, lang] of [
  [390, "black", "nl"],
  [820, "pastel", "en"],
  [1280, "pastel", "nl"],
] as const)
  for (const size of [100, 200])
    test(`controls at ${width} px, ${theme}, ${size} % text`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      for (const [address, count] of [
        [HOME, 5],
        [ROOM, 11],
      ] as const) {
        await page.goto(`${address}&theme=${theme}&lang=${lang}`);
        await expect(page.locator("snugboard-control-card")).toHaveCount(count);
        if (size === 200) await doubleText(page, "snugboard-demo-root");
        await expect(control(page, "House mode").locator(".open")).toBeVisible();
        await fits(page);
        await axe(page);
      }
    });

/** What people see first: every row equally high, air around each control, and one edge at the right. */
for (const [width, address] of [
  [390, HOME],
  [1280, HOME],
  [390, ROOM],
  [1280, ROOM],
] as const)
  test(`the rows are even at ${width} px${address === ROOM ? " in a room" : ""}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`${address}&lang=nl`);
    await expect(page.locator("snugboard-control-card")).toHaveCount(address === ROOM ? 11 : 5);
    await expect(control(page, "House mode").locator(".open")).toBeVisible();
    // As wide as the font of a phone. The one of a test machine is much wider than any.
    await page
      .locator("snugboard-demo-root")
      .evaluate((root) => (root as HTMLElement).style.setProperty("--sb-font-family", "Arial"));
    const rows = await page.locator("snugboard-control-card").evaluateAll((cards) =>
      cards.map((card) => {
        const row = card.getBoundingClientRect();
        const inside = card.shadowRoot;
        const at = (
          inside?.querySelector("snugboard-choice")?.shadowRoot?.querySelector(".field") ??
          inside?.querySelector(".tool > :last-child")
        )?.getBoundingClientRect();
        return {
          name: inside?.querySelector(".name")?.textContent?.trim(),
          silent: inside?.querySelector(".row")?.getAttribute("data-notice") === "silent",
          height: Math.round(row.height),
          right: Math.round(row.right - (at?.right ?? 0)),
          air: Math.min((at?.top ?? 0) - row.top, row.bottom - (at?.bottom ?? 0)),
        };
      }),
    );
    for (const { name, silent, height, right, air } of rows) {
      // Only the sentence about what it does not report can make a row a little higher.
      if (silent) expect(height, name).toBeLessThanOrEqual(64);
      // In the narrow column of a wide Home a number stands under a name that does not fit beside it.
      else if (width === 1280 && address === HOME && name === "Evening temperature")
        expect(height, name).toBe(96);
      else expect([60, 61], name).toContain(height);
      expect(right, name).toBe(16);
      expect(air, name).toBeGreaterThanOrEqual(7.5);
    }
  });

test("a switch has its word for a screen reader, and for the eye when somebody wants words", async ({
  page,
}) => {
  await page.goto(`${ROOM}&lang=en`);
  const toggle = control(page, "Guests are staying").getByRole("switch");
  await expect(toggle).toHaveAccessibleName("Off, switch Guests are staying on or off");
  await expect(toggle).not.toContainText("Off");
});

test("a script asks first, and then says what it does and nothing more", async ({ page }) => {
  await page.goto(`${ROOM}&lang=en`);
  const script = control(page, "Water the garden");
  const run = script.getByRole("button", { name: "Start: Water the garden" });
  await run.focus();
  await page.keyboard.press("Enter");
  await expect(dialog(page)).toBeVisible();
  await expect(dialog(page)).toContainText("Water the garden");
  await page.keyboard.press("Escape");
  await expect(dialog(page)).toBeHidden();
  await expect(run).toBeFocused();
  await expect(script).not.toContainText("Sent");
  await run.click();
  await dialog(page).locator("button").last().click();
  await expect(script).toContainText(/Sent|Running/);
});

test("a scene that an administrator put on the list works at once, and is never on", async ({
  page,
}) => {
  await page.goto(`${ROOM}&lang=en`);
  const scene = control(page, "Film night");
  await scene.getByRole("button").click();
  await expect(dialog(page)).toBeHidden();
  await expect(scene).toContainText("Sent. Home Assistant took it.");
  await expect(scene).not.toContainText(/\bOn\b|19:30|2026/);
  // A button that was never used can be pressed.
  const button = control(page, "The filter was cleaned");
  await button.getByRole("button").click();
  await expect(button).toContainText("Sent. Home Assistant took it.");
});

test("a number stays within its limits, and a typed one that does not fit is not sent", async ({
  page,
}) => {
  await page.goto(`${ROOM}&lang=nl`);
  const number = control(page, "Evening temperature");
  const box = number.getByRole("textbox");
  await expect(box).toHaveValue("19,5 °C");
  // In the box it is a number alone, with the unit in its name.
  await box.focus();
  await expect(box).toHaveValue("19,5");
  await box.fill("40");
  await box.press("Enter");
  await expect(number).toContainText("15");
  await expect(number).toContainText("23");
  await expect(box).toHaveValue("19,5");
  await box.fill("21,5");
  await box.press("Enter");
  await expect(box).toHaveValue("21,5");
  await number.getByRole("button").last().click();
  await expect(box).toHaveValue("22 °C");
  await expect(number.locator("[data-wanted]")).toHaveCount(0);
  // A step that is next to nothing has no buttons.
  await expect(control(page, "Most power").getByRole("button")).toHaveCount(0);
});

test("a choice with few options unfolds its own rows", async ({ page }) => {
  await page.goto(`${ROOM}&lang=en`);
  const mode = control(page, "House mode");
  const field = mode.locator(".open");
  await expect(field).toHaveAccessibleName("House mode: At home");
  await expect(field).toHaveAttribute("aria-expanded", "false");
  await field.click();
  await expect(field).toHaveAttribute("aria-expanded", "true");
  await expect(mode.getByRole("radio")).toHaveCount(4);
  await expect(mode.getByRole("radio", { name: "At home", exact: true })).toBeFocused();
  await axe(page);
  // A finger chooses and the rows go away.
  await mode.getByRole("radio", { name: "Holiday" }).click();
  await expect(mode.getByRole("radio")).toHaveCount(0);
  await expect(field).toBeFocused();
  await expect(field).toHaveText("Holiday");
  await expect(field).not.toHaveAttribute("data-wanted");
  await expect(field).toHaveText("Holiday");
  // The arrow keys go past the options, and only the one where they stop is sent.
  await field.press("Enter");
  await expect(mode.getByRole("radio", { name: "Holiday" })).toBeFocused();
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("ArrowUp");
  await expect(mode.getByRole("radio", { name: "At home", exact: true })).toBeChecked();
  await page.keyboard.press("Escape");
  await expect(field).toBeFocused();
  await expect(field).toHaveText("At home");
});

test("a long choice has the list of the browser, and hostile options are only text", async ({
  page,
}) => {
  await page.goto(`${ROOM}&lang=en`);
  const list = control(page, "Hour of the alarm clock").getByRole("combobox");
  await list.selectOption({ label: "9 o'clock" });
  await expect(list).not.toHaveAttribute("data-wanted");
  await expect(list.locator("option:checked")).toHaveText("9 o'clock");
  const strange = control(page, "A strange list");
  await expect(strange.locator(".name")).toContainText("<b>A strange list</b>");
  await strange.locator(".open").click();
  await expect(strange.getByRole("radio")).toHaveCount(4);
  await expect(strange.locator("img, b")).toHaveCount(0);
  await expect(control(page, "Program of the dryer").locator(".open, select")).toHaveCount(0);
});

test("on old data no control does anything", async ({ page }) => {
  await page.goto(`${ROOM}&lang=en&network=dropping`);
  const usable = page
    .locator("snugboard-control-card")
    .locator(
      'button:not([aria-disabled="true"]):not([disabled]), input:not([readonly]), select:not([disabled])',
    );
  await expect(page.locator("snugboard-control-card").first()).toBeVisible();
  await expect(page.locator("snugboard-demo-root")).toContainText("Old data", { timeout: 15_000 });
  await expect(usable).toHaveCount(0);
});

test("the row on Home moves no rooms when its file comes", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto(`${HOME}&lang=en&network=slow`);
  const top = () =>
    page
      .locator("snugboard-small-tile")
      .first()
      .evaluate((tile) => tile.getBoundingClientRect().top);
  await expect(
    page.locator('snugboard-small-tile .tile:not([data-state="loading"])').first(),
  ).toBeVisible();
  const before = await top();
  await expect(page.locator("snugboard-control-card")).toHaveCount(5);
  await expect(control(page, "House mode").locator(".open")).toBeVisible();
  expect(Math.abs((await top()) - before)).toBeLessThanOrEqual(8);
});

test("without a control no page fetches the card", async ({ page }) => {
  const scripts: string[] = [];
  page.on("response", async (response) => {
    if (response.url().endsWith(".js")) scripts.push(await response.text().catch(() => ""));
  });
  await page.goto("/demo.html?house=default&settings=none&room=living-room&lang=en");
  await expect(page.locator("snugboard-lamp-card").first()).toBeVisible();
  await page.waitForLoadState("networkidle");
  expect(scripts.some((text) => text.includes('define("snugboard-control-card"'))).toBe(false);
});

test("a person chooses a control for a room, and nothing was chosen before", async ({ page }) => {
  await page.goto("/demo.html?house=default&settings=controls&room=kitchen&lang=en");
  const order = "House mode";
  await expect(page.locator("snugboard-control-card")).toHaveCount(0);
  await page.getByRole("button", { name: /^Change/ }).click();
  const fold = page.locator('snugboard-edit-room [data-part="controls"]');
  await fold.locator(".part").click();
  await fold.getByRole("switch", { name: new RegExp(order) }).check();
  await axe(page);
  await page.locator("snugboard-edit-bar .main").click();
  await expect(page.locator("snugboard-control-card")).toHaveCount(1);
  await expect(control(page, order).locator(".open")).toBeVisible();
  // And away again.
  await page.getByRole("button", { name: /^Change/ }).click();
  await fold.locator(".part").click();
  await fold.getByRole("switch", { name: new RegExp(order) }).uncheck();
  await page.locator("snugboard-edit-bar .main").click();
  await expect(page.locator("snugboard-control-card")).toHaveCount(0);
});

test("a person chooses in Extras what stands on Home, in the order of choosing", async ({
  page,
}) => {
  await page.goto("/demo.html?house=default&settings=none&lang=en");
  const extras = page.locator('snugboard-edit-modules section[data-part="controls"]');
  const open = async () => {
    await page.locator(".round.gear").click();
    await page.locator("snugboard-edit-look .modules").click();
    await extras.locator(".part").first().click();
  };
  const done = async () => {
    await page.locator("snugboard-edit-bar .main").click();
    await expect(page.locator("snugboard-edit-bar")).toHaveCount(0);
  };
  const names = page.locator("snugboard-arrange #controls-things").locator(".name, .sb-name");
  await open();
  // Nothing is chosen before, also not when the block goes on.
  const show = extras.getByRole("switch", { name: "Show on Home" });
  await expect(show).not.toBeChecked();
  await show.check();
  await expect(
    extras.locator("snugboard-pick-list").getByRole("switch", { checked: true }),
  ).toHaveCount(0);
  // With the keyboard, and by looking for a name.
  await extras.getByRole("switch", { name: /^Side gate/ }).focus();
  await page.keyboard.press("Space");
  await extras.getByRole("searchbox").fill("night");
  await extras.getByRole("switch", { name: /^Good night/ }).check();
  await extras.getByRole("searchbox").fill("");
  await extras.getByRole("switch", { name: /^Kitchen plug/ }).check();
  await extras.getByRole("switch", { name: /turns off all lights/ }).check();
  await axe(page);
  await done();
  await expect(names).toHaveText(["Side gate", "Good night", "Kitchen plug", "All lights"]);
  // And off again.
  await open();
  await extras.getByRole("switch", { name: /^Good night/ }).uncheck();
  await extras.getByRole("switch", { name: /turns off all lights/ }).uncheck();
  await done();
  await expect(names).toHaveText(["Side gate", "Kitchen plug"]);
});

test("a person takes the row off Home, and the example operates nothing", async ({ page }) => {
  await page.goto(`${HOME}&lang=en`);
  await expect(page.locator("snugboard-control-card")).toHaveCount(5);
  await page.locator(".round.gear").click();
  await page.locator("snugboard-edit-look .modules").click();
  const extras = page.locator("snugboard-edit-modules");
  await expect(extras.locator(".example")).toContainText("Film night");
  await expect(extras.locator("snugboard-control-card")).toHaveCount(0);
  const part = extras.locator('[data-part="controls"]');
  await part.locator(".part").first().click();
  await axe(page);
  await part.getByRole("switch", { name: "Show on Home" }).uncheck();
  await page.locator("snugboard-edit-bar .main").click();
  await expect(page.locator("snugboard-room-tile").first()).toBeVisible();
  await expect(page.locator("snugboard-control-card")).toHaveCount(0);
});
