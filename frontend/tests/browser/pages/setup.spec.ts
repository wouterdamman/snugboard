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

/** Goes past questions without an answer, to this one of four. */
async function skipTo(page: Page, place: number): Promise<void> {
  const [now = 1] = ((await step(page).textContent()) ?? "").match(/\d/)?.map(Number) ?? [];
  for (let next = now + 1; next <= place; next += 1) {
    await skip(page).click();
    await expect(step(page)).toHaveText(new RegExp(`^Question ${next} of 4`));
  }
}

test("first about you, then about the house, with ordinary buttons, and the home follows", async ({
  page,
}) => {
  await page.goto(NEW);
  await expect(invite(page)).toContainText("first about you, then about the house");
  await axe(page);
  await invite(page).getByRole("button", { name: "Start" }).click();
  await expect(step(page)).toHaveText("Question 1 of 4 What is easy for you?");
  await expect(step(page)).toBeFocused();
  const bar = page.locator("snugboard-edit-bar .status");
  await expect(bar).toContainText("Only for you");
  await axe(page);
  await page.getByRole("button", { name: "Larger text" }).click();
  await page.getByRole("checkbox", { name: "Stronger contrast" }).check();
  await further(page).click();

  await expect(step(page)).toHaveText("Question 2 of 4 Which language do you want?");
  await expect(step(page)).toBeFocused();
  // Every next question is shown the way that this person reads best.
  await expect(page.locator("snugboard-demo-root")).toHaveAttribute("data-wishes", "high_contrast");
  await expect(bar).toContainText("Only for you");
  await expect(page.getByRole("radio", { name: "English" })).toBeChecked();
  await axe(page);
  await further(page).click();

  await expect(step(page)).toHaveText("Question 3 of 4 How does it start for everybody?");
  await expect(step(page)).toBeFocused();
  await expect(page.locator("snugboard-demo-root")).toHaveAttribute("data-wishes", "high_contrast");
  await expect(bar).toContainText("For everybody");
  await expect(page.getByRole("radio", { name: "As in each person's profile" })).toBeChecked();
  await axe(page);
  await page.getByRole("radio", { name: "Grey" }).check();
  await expect(page.locator("snugboard-demo-root")).toHaveAttribute("data-theme", "grey");
  await page.getByRole("checkbox", { name: "Hall" }).uncheck();
  await further(page).click();

  await expect(step(page)).toHaveText("Question 4 of 4 Does a switch or button open a door?");
  await expect(step(page)).toBeFocused();
  await expect(bar).toContainText("For everybody");
  await axe(page);
  await page.getByRole("checkbox", { name: /Kitchen plug/ }).check();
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

test("the last question is about switches, also in a house of hundreds of lamps and blinds", async ({
  page,
}) => {
  await begin(page, NEW.replace("default", "huge"));
  await skipTo(page, 4);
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
  // It is stored like every other choice, and that was the last one.
  await further(page).click();
  await expect(page.locator(".round.gear")).toBeFocused();
  await expect(invite(page)).toHaveCount(0);
});

test("who stops halfway keeps the answers, and is asked about the rest", async ({ page }) => {
  await begin(page);
  await page.getByRole("button", { name: "Larger text" }).click();
  await further(page).click();
  await expect(step(page)).toHaveText(/^Question 2 of 4/);
  await further(page).click();
  await expect(step(page)).toHaveText(/^Question 3 of 4/);
  await further(page).click();
  await expect(step(page)).toHaveText(/^Question 4 of 4/);
  await expect(page.locator("snugboard-edit-safety .row").first()).toBeVisible();
  // The browser may close now: nothing was said about doors, so the home still asks about the house.
  const open = await page.evaluate(() => {
    const root = document.querySelector("snugboard-demo-root") as unknown as {
      home: { settings: { setup: unknown } };
    };
    return root.home.settings.setup;
  });
  expect(open).toBe("house");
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
  await expect(step(page)).toHaveText(/^Question 1 of 4/);
  await expect(step(page)).toBeFocused();
  await skipTo(page, 4);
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
  await skipTo(page, 4);
  const plug = page.getByRole("checkbox", { name: /Kitchen plug/ });
  await plug.check();
  await further(page).click();
  await page.locator(".round.gear").click();
  await page.getByRole("button", { name: "Show the questions" }).click();
  await expect(step(page)).toBeFocused();
  await skipTo(page, 4);
  await expect(plug).toBeChecked();
  await plug.uncheck();
  await further(page).click();
  await expect(page.locator("#question")).toBeFocused();
  await page.locator(".question .no").click();
  await expect(plug).not.toBeChecked();
  await expect(step(page)).toBeFocused();
  // Skip takes the change back.
  await skip(page).click();
  await expect(page.locator(".round.gear")).toBeFocused();
  await page.locator(".round.gear").click();
  await page.getByRole("button", { name: "Show the questions" }).click();
  await expect(step(page)).toBeFocused();
  await skipTo(page, 4);
  await expect(plug).toBeChecked();
});

test("the language shows at once, keeps the focus, and is the first choice for the house", async ({
  page,
}) => {
  await begin(page);
  await skipTo(page, 2);
  const choices = page.locator("snugboard-edit-setup .language label");
  // Each in its own language, for whoever cannot read the one on the screen, and large.
  await expect(choices).toHaveText(["English", "Nederlands"]);
  expect(await choices.evaluateAll((all) => all.map((one) => (one as HTMLElement).lang))).toEqual([
    "en",
    "nl",
  ]);
  for (const box of await choices.evaluateAll((all) =>
    all.map((one) => one.getBoundingClientRect().height),
  ))
    expect(box).toBeGreaterThanOrEqual(80);
  await page.getByRole("radio", { name: "Nederlands" }).check();
  await expect(step(page)).toHaveText("Vraag 2 van 4 Welke taal wil je?");
  await expect(page.getByRole("radio", { name: "Nederlands" })).toBeFocused();
  await expect(page.locator("snugboard-frame")).toHaveAttribute("lang", "nl");
  await expect(further(page)).toHaveText("Volgende");
  await axe(page);
  await page.getByRole("radio", { name: "English" }).check();
  await expect(step(page)).toHaveText("Question 2 of 4 Which language do you want?");
  await page.getByRole("radio", { name: "Nederlands" }).check();
  await expect(step(page)).toHaveText(/^Vraag 2/);
  await further(page).click();
  await expect(step(page)).toHaveText("Vraag 3 van 4 Hoe begint Snugboard voor iedereen?");
  // Never the language of the administrator: somebody else keeps the one of their own profile.
  await expect(page.getByRole("radio", { name: "Volgens ieders eigen profiel" })).toBeChecked();
  await axe(page);
  // A language for the others leaves this person their own.
  await page.getByRole("radio", { name: "English" }).check();
  await expect(step(page)).toHaveText(/^Vraag 3/);
  await further(page).click();
  await expect(step(page)).toHaveText("Vraag 4 van 4 Opent een schakelaar of knop een deur?");
  await axe(page);
  await skip(page).click();
  await expect(page.locator(".page-title")).toHaveText("Thuis");
});

test("the language of Home Assistant is chosen beforehand", async ({ page }) => {
  await page.goto(NEW.replace("lang=en", "lang=nl"));
  await invite(page).locator(".start").click();
  await expect(step(page)).toHaveText("Vraag 1 van 4 Wat vind jij prettig?");
  await skip(page).click();
  await expect(page.getByRole("radio", { name: "Nederlands" })).toBeChecked();
  // Skipped: the house has nothing to take over.
  await skip(page).click();
  await expect(page.getByRole("radio", { name: "Volgens ieders eigen profiel" })).toBeChecked();
});

test("a room with a hostile name is text, and double text fits", async ({ page }) => {
  await page.goto("/demo.html?house=hostile&settings=new&lang=en");
  await invite(page).locator(".start").click();
  const wide = () =>
    page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
  await expect(step(page)).toHaveText(/^Question 1/);
  for (let press = 0; press < 10; press += 1)
    await page.getByRole("button", { name: "Larger text" }).click();
  await expect(page.locator("snugboard-edit-setup .size")).toHaveText("200%");
  expect(await wide()).toBeLessThanOrEqual(0);
  await further(page).click();
  await expect(step(page)).toHaveText(/^Question 2/);
  expect(await wide()).toBeLessThanOrEqual(0);
  await skip(page).click();
  await expect(step(page)).toHaveText(/^Question 3/);
  await expect(page.locator("snugboard-edit-setup img, snugboard-edit-setup script")).toHaveCount(
    0,
  );
  expect(await wide()).toBeLessThanOrEqual(0);
});

test("your own size of text and contrast stay in every question, at twice the size", async ({
  page,
}) => {
  await begin(page);
  const larger = page.getByRole("button", { name: "Larger text" });
  for (let press = 0; press < 10; press += 1) await larger.click();
  await page.getByRole("checkbox", { name: "Stronger contrast" }).check();
  const root = page.locator("snugboard-demo-root");
  const look = async () => [
    await page.locator(".page-title").evaluate((one) => getComputedStyle(one).fontSize),
    await root.getAttribute("data-wishes"),
  ];
  const own = await look();
  expect(own[1]).toBe("high_contrast");
  for (const place of [1, 2, 3, 4]) {
    await expect(step(page)).toHaveText(new RegExp(`^Question ${place} of 4`));
    if (place === 3) await page.getByRole("radio", { name: "White" }).check();
    expect(await look()).toEqual(own);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      ),
    ).toBeLessThanOrEqual(0);
    await axe(page);
    await further(page).click();
  }
  await expect(page.locator(".round.gear")).toBeFocused();
  expect(await look()).toEqual(own);
});

const FOLDER = process.env.PICTURES;
if (FOLDER !== undefined)
  for (const theme of ["black", "pastel"])
    for (const language of ["en", "nl"])
      for (const width of [390, 820, 1280])
        test(`picture ${theme} ${language} ${width}`, async ({ page }) => {
          await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
          const shot = (name: string) =>
            page.screenshot({ path: `${FOLDER}/setup-${name}-${language}-${theme}-${width}.png` });
          await page.goto(`/demo.html?house=default&settings=new&lang=${language}&theme=${theme}`);
          await expect(invite(page)).toBeVisible();
          await shot("0-invite");
          await invite(page).locator(".start").click();
          for (const place of ["1-easy", "2-language", "3-house", "4-doors"]) {
            await expect(step(page)).toContainText(` ${place[0]} `);
            await expect(step(page)).toBeFocused();
            await page.waitForTimeout(200);
            await shot(place);
            await further(page).click();
          }
        });
