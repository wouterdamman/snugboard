// The questions of the setup (docs/contracts/2.2-setup.md), in the demo with a home that nobody set up yet.
import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { expect, test } from "../fixtures.ts";

const NEW = "/demo.html?house=default&settings=new&lang=en";
const invite = (page: Page) => page.locator("snugboard-invite");
const further = (page: Page) => page.locator("snugboard-edit-bar .main");
const skip = (page: Page) => page.locator("snugboard-edit-bar .cancel");
const step = (page: Page) => page.locator("#step");
const axe = async (page: Page) =>
  expect((await new AxeBuilder({ page }).analyze()).violations.map(({ id }) => id)).toEqual([]);

async function begin(page: Page, address = NEW): Promise<void> {
  await page.goto(address);
  await invite(page).locator(".start").click();
  await expect(step(page)).toBeFocused();
}

test("the three questions, with ordinary buttons, and the home follows", async ({ page }) => {
  await page.goto(NEW);
  await expect(invite(page)).toBeVisible();
  await axe(page);
  await invite(page).getByRole("button", { name: "Start" }).click();
  await expect(step(page)).toHaveText("Question 1 of 3 Does a switch or button open a door?");
  await expect(step(page)).toBeFocused();
  await axe(page);
  await page.getByRole("checkbox", { name: /Kitchen plug/ }).check();
  await further(page).click();

  await expect(step(page)).toHaveText("Question 2 of 3 How does it start for everybody?");
  await expect(step(page)).toBeFocused();
  await axe(page);
  await page.getByRole("radio", { name: "Grey" }).check();
  await expect(page.locator("snugboard-demo-root")).toHaveAttribute("data-theme", "grey");
  await page.getByRole("checkbox", { name: "Hall" }).uncheck();
  await further(page).click();

  await expect(step(page)).toHaveText("Question 3 of 3 What is easy for you?");
  await expect(step(page)).toBeFocused();
  await axe(page);
  await page.getByRole("button", { name: "Larger text" }).click();
  await expect(further(page)).toHaveText("Done");
  await further(page).click();

  await expect(page.locator("snugboard-room-tile").first()).toBeVisible();
  await expect(page.locator('snugboard-room-tile[area-id="hall"]')).toHaveCount(0);
  await expect(invite(page)).toHaveCount(0);
  // The questions are behind the gear from now on.
  await expect(page.locator(".round.gear")).toBeFocused();
  // The plug asks now.
  await page.locator('.nav-item[data-page="security"]').click();
  await page
    .locator("snugboard-security-page")
    .getByRole("button", { name: /Safety/ })
    .click();
  await expect(page.locator('[data-part="deliberate"] .count')).toHaveText("1 chosen");
});

test("the first question is about switches, also in a house of hundreds of lamps and blinds", async ({
  page,
}) => {
  await begin(page, NEW.replace("default", "huge"));
  const safety = page.locator("snugboard-edit-safety");
  const rows = safety.locator("snugboard-pick-list .row");
  await expect(rows).toHaveCount(12);
  for (const id of await rows.evaluateAll((all) => all.map((row) => row.getAttribute("data-id"))))
    expect(id).toMatch(/^(switch|button|input_button|input_boolean|script|automation|scene)\./);
  await expect(safety.locator("input:checked")).toHaveCount(0);
  // The rest is there, closed.
  const others = safety.getByRole("button", { name: /Blinds, lamps and fans/ });
  await expect(others).toHaveAttribute("aria-expanded", "false");
  await expect(others).toContainText("None chosen");
  await others.click();
  const more = safety.locator(".others snugboard-pick-list");
  await more.getByRole("searchbox").fill("Blind");
  await more.locator(".row").first().locator("input").check();
  await expect(others).toContainText("1 chosen");
  await axe(page);
  // It is stored like every other choice.
  await further(page).click();
  await expect(step(page)).toHaveText(/^Question 2 of 3/);
});

test("not now: the questions go away, nothing else changes, and they are behind the gear", async ({
  page,
}) => {
  await page.goto(NEW);
  const rooms = await page.locator("snugboard-room-tile").count();
  await invite(page).getByRole("button", { name: "Not now" }).click();
  await expect(invite(page)).toHaveCount(0);
  await expect(page.locator(".page-title")).toBeFocused();
  await expect(page.locator("snugboard-room-tile")).toHaveCount(rooms);
  await page.locator(".round.gear").click();
  await page.getByRole("button", { name: "Show the questions" }).click();
  await expect(step(page)).toHaveText(/^Question 1 of 3/);
  await expect(step(page)).toBeFocused();
  for (const place of [2, 3]) {
    await skip(page).click();
    await expect(step(page)).toHaveText(new RegExp(`^Question ${place} of 3`));
  }
  await skip(page).click();
  await expect(page.locator(".round.gear")).toBeFocused();
  // Skipped is not "no doors": nothing says that it was answered.
  await page.locator('.nav-item[data-page="security"]').click();
  await page
    .locator("snugboard-security-page")
    .getByRole("button", { name: /Safety/ })
    .click();
  await expect(page.locator('[data-part="deliberate"] .count')).toHaveText("None chosen");
});

test("starting again behind the gear does not bring the questions back", async ({ page }) => {
  await page.goto(NEW);
  await invite(page).getByRole("button", { name: "Not now" }).click();
  await expect(invite(page)).toHaveCount(0);
  await page.locator(".round.gear").click();
  const reset = page.locator("snugboard-edit-look .reset");
  await expect(reset).toHaveAttribute("aria-disabled", "true");
  await page.getByRole("radio", { name: "White" }).check();
  // With a draft that is not kept yet the questions wait.
  await expect(page.locator("snugboard-edit-look .questions")).toHaveAttribute(
    "aria-disabled",
    "true",
  );
  await reset.click();
  await further(page).click();
  await expect(page.locator(".round.gear")).toBeFocused();
  await expect(invite(page)).toHaveCount(0);
});

test("the invitation moves no room, is only on Home, and a home that is set up has none", async ({
  page,
}) => {
  await page.goto("/demo.html?house=default&lang=en");
  const box = await page.locator("snugboard-room-tile").first().boundingBox();
  await expect(invite(page)).toHaveCount(0);
  await page.goto(NEW);
  await expect(invite(page).locator(".start")).toBeVisible();
  expect(await page.locator("snugboard-room-tile").first().boundingBox()).toEqual(box);
  await page.locator('.nav-item[data-page="lamps"]').click();
  await expect(page.locator("snugboard-kind-page")).toBeVisible();
  await expect(invite(page)).toHaveCount(0);
  await page.goto(`${NEW}&network=offline`);
  await expect(page.locator(".page-title")).toBeVisible();
  await expect(invite(page)).toHaveCount(0);
});

test("not now that cannot be kept says so, and the home works", async ({ page }) => {
  await page.goto(`${NEW}&saves=disk`);
  await invite(page).getByRole("button", { name: "Not now" }).click();
  await expect(invite(page).getByRole("status")).toHaveText("That did not work. Try again later.");
  await expect(page.locator("snugboard-room-tile").first()).toBeVisible();
});

test("taking a door opener off in the setup asks first, as on the page of the safety settings", async ({
  page,
}) => {
  await begin(page);
  const plug = page.getByRole("checkbox", { name: /Kitchen plug/ });
  await plug.check();
  await further(page).click();
  await expect(step(page)).toHaveText(/^Question 2/);
  for (const _question of [2, 3]) await skip(page).click();
  await page.locator(".round.gear").click();
  await page.getByRole("button", { name: "Show the questions" }).click();
  await expect(plug).toBeChecked();
  await plug.uncheck();
  await further(page).click();
  await expect(page.locator("#question")).toBeFocused();
  await page.locator(".question .no").click();
  await expect(plug).not.toBeChecked();
  await expect(step(page)).toBeFocused();
  // Skip takes the change back.
  await skip(page).click();
  await expect(step(page)).toHaveText(/^Question 2/);
});

test("another language shows at once, the choice keeps the focus, and it can go back", async ({
  page,
}) => {
  await begin(page);
  await skip(page).click();
  await page.locator('input[name="language"]').nth(2).check();
  await expect(step(page)).toHaveText("Vraag 2 van 3 Hoe begint het voor iedereen?");
  await expect(page.getByRole("radio", { name: "Nederlands" })).toBeFocused();
  await expect(page.locator("snugboard-frame")).toHaveAttribute("lang", "nl");
  await expect(further(page)).toHaveText("Volgende");
  await axe(page);
  await page.getByRole("radio", { name: "Zoals in je profiel van Home Assistant" }).check();
  await expect(step(page)).toHaveText("Question 2 of 3 How does it start for everybody?");
  await page.getByRole("radio", { name: "Nederlands" }).check();
  await further(page).click();
  await skip(page).click();
  await expect(page.locator(".page-title")).toHaveText("Thuis");
});

test("a room with a hostile name is text, and double text fits", async ({ page }) => {
  await page.goto("/demo.html?house=hostile&settings=new&lang=en");
  await invite(page).locator(".start").click();
  await expect(step(page)).toHaveText(/^Question 1/);
  await skip(page).click();
  await expect(step(page)).toHaveText(/^Question 2/);
  await expect(page.locator("snugboard-edit-setup img, snugboard-edit-setup script")).toHaveCount(
    0,
  );
  const wide = () =>
    page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
  expect(await wide()).toBeLessThanOrEqual(0);
  await skip(page).click();
  await expect(step(page)).toHaveText(/^Question 3/);
  for (let press = 0; press < 10; press += 1)
    await page.getByRole("button", { name: "Larger text" }).click();
  await expect(page.locator("snugboard-edit-setup .size")).toHaveText("200%");
  expect(await wide()).toBeLessThanOrEqual(0);
});

test("your own size of text and contrast stay in the questions for everybody, at twice the size", async ({
  page,
}) => {
  await page.goto(NEW);
  await page.locator(".gear").click();
  const larger = page.getByRole("button", { name: "Larger text" });
  for (let press = 0; press < 10; press += 1) await larger.click();
  await page.getByRole("checkbox", { name: "Stronger contrast" }).check();
  await further(page).click();
  await expect(further(page)).toHaveCount(0);
  const root = page.locator("snugboard-demo-root");
  const look = async () => [
    await page.locator(".page-title").evaluate((one) => getComputedStyle(one).fontSize),
    await root.getAttribute("data-wishes"),
  ];
  const own = await look();
  expect(own[1]).toBe("high_contrast");
  const fits = async () => {
    expect(await look()).toEqual(own);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      ),
    ).toBeLessThanOrEqual(0);
    await axe(page);
  };
  await invite(page).locator(".start").click();
  for (const question of [/^Question 1/, /^Question 2/, /^Question 3/]) {
    await expect(step(page)).toHaveText(question);
    await fits();
    if (question.source.includes("2")) await page.getByRole("radio", { name: "White" }).check();
    await fits();
    await skip(page).click();
  }
});
