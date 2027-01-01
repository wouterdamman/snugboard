// A choice of font, and the way back out of every screen (docs/decisions/0043-a-choice-of-font-and-a-way-back.md),
// in the demo.
import { createHash } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { FONT_SUMS } from "../../../../scripts/bundle-check-lib.mjs";
import { openDemo, problems } from "../demo-page.ts";
import { expect, test } from "../fixtures.ts";

const shell = (page: Page) => page.locator("snugboard-demo-root");
const title = (page: Page) => page.locator(".page-title");
const bar = (page: Page) => page.locator("snugboard-edit-bar");
const arrow = (page: Page) => page.locator(".top .back");
/** The cross of the setup. */
const leave = (page: Page) => page.locator("snugboard-edit-setup .leave");
const step = (page: Page) => page.locator("snugboard-edit-setup #step");
const question = (page: Page) => page.locator("snugboard-edit-leave #step");
const answer = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const choice = (page: Page, name: string) => page.getByRole("radio", { name, exact: true });
const axe = async (page: Page) =>
  expect((await new AxeBuilder({ page }).analyze()).violations.map(({ id }) => id)).toEqual([]);
const loaded = (page: Page) =>
  page.evaluate(() =>
    Array.from(document.fonts)
      .filter((one) => one.status === "loaded")
      .map((one) => one.family.replace(/"/g, ""))
      .filter((name) => !/ near$/.test(name))
      .sort(),
  );
/** How wide a text is, in a font size that is the same everywhere. */
const width = (page: Page, text: string) =>
  shell(page).evaluate((host, words) => {
    const probe = document.createElement("span");
    probe.style.cssText = "position:absolute;white-space:pre;font-size:40px";
    probe.style.fontFamily = "var(--sb-font-family)";
    probe.textContent = words;
    host.shadowRoot?.append(probe);
    const found = probe.getBoundingClientRect().width;
    probe.remove();
    return found;
  }, text);

async function gear(page: Page) {
  await page.locator(".round.gear").click();
  await expect(page.locator("snugboard-edit-look fieldset").first()).toBeEnabled();
}
async function setup(page: Page, search = "") {
  await page.goto(`/demo.html?house=default&settings=new&lang=en${search}`);
  await page.locator("snugboard-invite .start").click();
  await expect(step(page)).toBeFocused();
}

test.describe("the font", () => {
  /** The font files that were asked for, by their size: the names on the buttons are the small ones. */
  function watch(page: Page) {
    const sizes: Promise<number>[] = [];
    page.on("response", (response) => {
      if (/\.woff2$/.test(response.url())) sizes.push(response.body().then((data) => data.length));
    });
    return async (large: boolean) =>
      (await Promise.all(sizes)).filter((size) => size > 10_000 === large).length;
  }

  test("nobody downloads a font that they did not choose, and a choice shows at once", async ({
    page,
  }) => {
    const asked = watch(page);
    await openDemo(page, "?house=default&lang=en");
    await expect(page.locator("snugboard-room-tile").first()).toBeVisible();
    expect(await asked(false)).toBe(0);
    await gear(page);
    // Every button has its name in its own font.
    await expect
      .poll(() => loaded(page))
      .toEqual(["Snugboard legible name", "Snugboard round name"]);
    expect([await asked(false), await asked(true)]).toEqual([2, 0]);
    await expect(choice(page, "Standard")).toBeChecked();
    const standard = await width(page, "Bedroom 21.5");

    await choice(page, "Easy to read").check();
    await expect.poll(() => loaded(page)).toContain("Snugboard legible");
    expect(await asked(true)).toBe(1);
    const legible = await width(page, "Bedroom 21.5");
    expect(legible).not.toBeCloseTo(standard, 0);
    await choice(page, "Round").check();
    await expect.poll(() => loaded(page)).toContain("Snugboard round");
    expect(await width(page, "Bedroom 21.5")).not.toBe(legible);
    // Numbers stay under each other.
    expect(await width(page, "1111")).toBeCloseTo(await width(page, "8888"), 1);
    // The button that brings the font of the device back is still in that font.
    const family = (name: string) =>
      page
        .locator(`snugboard-edit-look [data-value="${name}"]`)
        .evaluate((one) => getComputedStyle(one).fontFamily);
    expect(await family("standard")).not.toContain("Snugboard");
    expect(await family("legible")).toContain("Snugboard legible name");
    await axe(page);

    await choice(page, "Standard").check();
    await expect.poll(() => width(page, "Bedroom 21.5")).toBeCloseTo(standard, 1);
    await choice(page, "Round").check();
    await bar(page).locator(".main").click();
    await expect(bar(page)).toHaveCount(0);
    await expect(shell(page)).toHaveAttribute("data-wishes", "round");
    expect(await width(page, "Bedroom 21.5")).not.toBeCloseTo(standard, 0);
  });

  for (const [name, label] of [
    ["legible", "Easy to read"],
    ["round", "Round"],
  ] as const)
    test(`${label} is drawn with its own file, and so is its button`, async ({ page }) => {
      const own = [FONT_SUMS.get(`${name}.woff2`), FONT_SUMS.get(`${name}-name.woff2`)];
      // Only the files of this font arrive. If the names were swapped, the other one would load.
      await page.route(/\.woff2$/, async (route) => {
        const response = await route.fetch();
        const sum = createHash("sha256")
          .update(await response.body())
          .digest("hex");
        await (own.includes(sum) ? route.fulfill({ response }) : route.abort());
      });
      await page.goto("/demo.html?house=default&lang=en");
      await gear(page);
      await choice(page, label).check();
      await expect
        .poll(() => loaded(page))
        .toEqual([`Snugboard ${name}`, `Snugboard ${name} name`]);
    });

  test("a font that does not arrive leaves the one of the device, without an error", async ({
    page,
  }) => {
    const failed: string[] = [];
    page.on("pageerror", (error) => failed.push(error.message));
    await page.route(/\.woff2$/, (route) => route.abort());
    await page.goto("/demo.html?house=default&lang=en");
    await gear(page);
    await choice(page, "Round").check();
    await expect(shell(page)).toHaveAttribute("data-wishes", "round");
    await bar(page).locator(".main").click();
    await expect(page.locator("snugboard-room-tile").first()).toBeVisible();
    await expect(page.locator("snugboard-load-failure, .load-failure")).toHaveCount(0);
    await page.locator("snugboard-room-tile").first().locator(".main:not(.over)").click();
    await expect(title(page)).not.toHaveText("Home");
    expect(failed).toEqual([]);
  });

  test("until the file is here the text has the same size, so the tiles keep their place", async ({
    page,
  }) => {
    let go = () => {};
    const wait = new Promise<void>((done) => {
      go = done;
    });
    await page.route(/\.woff2$/, async (route) => {
      await wait;
      await route.continue();
    });
    await page.goto("/demo.html?house=family&lang=en");
    await gear(page);
    await choice(page, "Easy to read").check();
    await bar(page).locator(".main").click();
    await expect(page.locator("snugboard-room-tile").first()).toBeVisible();
    const places = () =>
      page
        .locator("snugboard-room-tile")
        .evaluateAll((all) => all.map((one) => Math.round(one.getBoundingClientRect().top)));
    await expect.poll(() => shell(page).evaluate((one) => one.style.pointerEvents)).toBe("");
    const before = await places();
    go();
    // No press lands on something that just moved.
    await expect.poll(() => shell(page).evaluate((one) => one.style.pointerEvents)).toBe("none");
    await expect.poll(() => loaded(page)).toContain("Snugboard legible");
    const after = await places();
    for (const [index, top] of after.entries())
      expect(Math.abs(top - (before[index] ?? 0)), `tile ${index}`).toBeLessThanOrEqual(2);
    await expect.poll(() => shell(page).evaluate((one) => one.style.pointerEvents)).toBe("");
  });

  for (const lang of ["en", "nl"])
    for (const size of [360, 834, 1280])
      for (const font of ["legible", "round"])
        test(`${font} at twice the size with long names (${lang}, ${size})`, async ({ page }) => {
          await page.setViewportSize({ width: size, height: 900 });
          const seen = await openDemo(page, `?house=hostile&lang=${lang}`);
          await gear(page);
          await page.locator(`snugboard-edit-look [data-value="${font}"] input`).check();
          const larger = answer(page, lang === "en" ? "Larger text" : "Grotere tekst");
          for (let press = 0; press < 10; press += 1) await larger.click();
          await expect.poll(() => loaded(page)).toContain(`Snugboard ${font}`);
          const wide = async () =>
            (await problems(page, seen, false)).filter((one) => /wider/.test(one));
          expect(await wide()).toEqual([]);
          await bar(page).locator(".main").click();
          await expect(page.locator("snugboard-room-tile").first()).toBeVisible();
          expect(await wide()).toEqual([]);
          expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(
            0,
          );
        });
});

test.describe("back in the setup", () => {
  test("every answer is there again, in both directions, and nothing is sent by it", async ({
    page,
  }) => {
    await setup(page);
    // The cross leaves the questions, and says so: only one button is called "Back".
    await expect(leave(page)).toHaveAccessibleName("Leave the questions");
    await expect(arrow(page)).toBeHidden();
    const back = page.getByRole("button", { name: "Back", exact: true });
    await expect(back).toHaveCount(0);
    await choice(page, "Easy to read").check();
    await bar(page).locator(".main").click();
    await expect(step(page)).toHaveText(/^Question 2 of 5/);
    await bar(page).locator(".main").click();
    await expect(step(page)).toHaveText(/^Question 3 of 5/);
    await choice(page, "Grey").check();
    await back.click();
    await expect(step(page)).toHaveText(/^Question 2 of 5/);
    await expect(step(page)).toBeFocused();
    await axe(page);
    await back.click();
    await expect(step(page)).toHaveText(/^Question 1 of 5/);
    await expect(choice(page, "Easy to read")).toBeChecked();
    await bar(page).locator(".main").click();
    await expect(step(page)).toHaveText(/^Question 2 of 5/);
    await bar(page).locator(".main").click();
    await expect(step(page)).toHaveText(/^Question 3 of 5/);
    await expect(choice(page, "Grey")).toBeChecked();
  });

  test("back of the browser goes one question back, and out of the setup nothing of it stays", async ({
    page,
  }) => {
    await page.goto("/demo.html?house=default&settings=new&lang=en");
    await page.locator('.nav-item[data-page="lamps"]').click();
    await page.locator('.nav-item[data-page="home"]').click();
    await page.locator("snugboard-invite .start").click();
    const address = page.url();
    await expect(step(page)).toHaveText(/^Question 1/);
    for (const place of [2, 3]) {
      await bar(page).locator(".main").click();
      await expect(step(page)).toHaveText(new RegExp(`^Question ${place}`));
    }
    await page.goBack();
    await expect(step(page)).toHaveText(/^Question 2/);
    expect(page.url()).toBe(address);
    // Forward has no answer to skip a question with.
    await page.goForward();
    await expect(step(page)).toHaveText(/^Question 2/);
    await bar(page).getByRole("button", { name: "Back", exact: true }).click();
    await expect(step(page)).toHaveText(/^Question 1/);
    await bar(page).locator(".main").click();
    await expect(step(page)).toHaveText(/^Question 2/);
    await leave(page).click();
    await expect(bar(page)).toHaveCount(0);
    await expect(title(page)).toHaveText("Home");
    // The entries of the questions are gone: this is the page before Home.
    await expect
      .poll(() => page.evaluate(() => JSON.stringify(history.state ?? {})))
      .not.toContain("snugboard_step");
    await page.goBack();
    await expect(title(page)).toHaveText("Lamps");
  });

  test("back on the question about leaving stays in the setup", async ({ page }) => {
    await setup(page);
    await bar(page).locator(".main").click();
    await expect(step(page)).toHaveText(/^Question 2/);
    await choice(page, "Nederlands").check();
    await leave(page).click();
    await expect(question(page)).toBeFocused();
    await page.goBack();
    await expect(question(page)).toHaveCount(0);
    await expect(step(page)).toHaveText(/Vraag 2|Question 2/);
  });
});

test.describe("the arrow", () => {
  test("without a change it goes to where the person came from", async ({ page }) => {
    await page.goto("/demo.html?house=default&lang=en");
    await gear(page);
    await page.locator("snugboard-edit-look .files").click();
    await expect(title(page)).toHaveText("Settings in a file");
    await arrow(page).click();
    await expect(title(page)).toHaveText("Settings");
    await expect(title(page)).toBeFocused();
    await expect(page.locator("snugboard-edit-look fieldset").first()).toBeEnabled();
    await page.locator("snugboard-edit-look .questions").click();
    await expect(step(page)).toBeFocused();
    await leave(page).click();
    await expect(title(page)).toHaveText("Settings");
    await arrow(page).click();
    await expect(title(page)).toHaveText("Home");
    await expect(page.locator(".round.gear")).toBeFocused();

    await page.locator('.nav-item[data-page="security"]').click();
    await answer(page, "Safety settings").click();
    await expect(bar(page)).toBeVisible();
    await arrow(page).click();
    await expect(title(page)).toHaveText("Security");
    await expect(bar(page)).toHaveCount(0);
  });

  test("with a change it asks: stay, throw away or keep", async ({ page }) => {
    await page.goto("/demo.html?house=default&theme=black&lang=en");
    await gear(page);
    await choice(page, "White").check();
    await arrow(page).click();
    await expect(question(page)).toBeFocused();
    await expect(page.locator("snugboard-edit-look")).toBeHidden();
    await expect(bar(page).getByRole("button")).toHaveCount(0);
    await expect(bar(page).getByRole("status")).toContainText("Nothing is saved yet");
    await axe(page);
    await answer(page, "Stay here").click();
    await expect(title(page)).toBeFocused();
    await expect(choice(page, "White")).toBeChecked();

    await arrow(page).click();
    await page.keyboard.press("Escape");
    await expect(question(page)).toHaveCount(0);
    await arrow(page).click();
    await answer(page, "Throw it away").click();
    await expect(title(page)).toHaveText("Home");
    await expect(shell(page)).toHaveAttribute("data-theme", "black");

    await gear(page);
    await choice(page, "White").check();
    await arrow(page).click();
    await answer(page, "Keep it").click();
    await expect(title(page)).toHaveText("Home");
    await expect(shell(page)).toHaveAttribute("data-theme", "white");
    await expect(page.locator(".round.gear")).toBeFocused();
  });

  test("keep that cannot be saved stays with the change and says why", async ({ page }) => {
    await page.goto("/demo.html?house=default&theme=black&lang=en&saves=disk");
    await gear(page);
    await choice(page, "White").check();
    await arrow(page).click();
    await answer(page, "Keep it").click();
    await expect(bar(page).locator(".problem")).toBeVisible();
    await expect(choice(page, "White")).toBeChecked();
    await arrow(page).click();
    await answer(page, "Keep it").click();
    await expect(shell(page)).toHaveAttribute("data-theme", "white");
    await expect(title(page)).toHaveText("Home");
  });

  for (const [lang, size, settings] of [
    ["nl", 360, 200],
    ["en", 320, 100],
  ] as const)
    test(`the question and three buttons fit (${lang}, ${size}, ${settings}%)`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: size, height: 740 });
      await setup(page, lang === "nl" ? "&lang=nl" : "");
      await page.locator(`snugboard-edit-setup [data-value="${settings}"] input`).check();
      await bar(page).locator(".main").click();
      await expect(bar(page).locator(".before")).toBeVisible();
      const over = () => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      expect(await over()).toBe(0);
      if (settings === 100)
        expect((await bar(page).last().boundingBox())?.height ?? 999).toBeLessThanOrEqual(140);
      await page.locator("snugboard-edit-setup label").last().click();
      await leave(page).click();
      await expect(question(page)).toBeFocused();
      expect(await over()).toBe(0);
      await axe(page);
    });
});
