// The questions of the setup (docs/contracts/2.2-setup.md), in the demo with a home that nobody set up yet.
import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { expect, test } from "../fixtures.ts";

const NEW = "/demo.html?house=default&settings=new&lang=en";
const invite = (page: Page) => page.locator("snugboard-invite");
const further = (page: Page) => page.locator("snugboard-edit-bar .main");
const skip = (page: Page) => page.locator("snugboard-edit-setup .skip");
const step = (page: Page) => page.locator("#step");
const axe = async (page: Page) =>
  expect((await new AxeBuilder({ page }).analyze()).violations.map(({ id }) => id)).toEqual([]);

async function begin(page: Page, address = NEW): Promise<void> {
  await page.goto(address);
  await invite(page).locator(".start").click();
  await expect(step(page)).toBeFocused();
}

/** Goes past questions without an answer, to this one of five. */
async function skipTo(page: Page, place: number): Promise<void> {
  const [now = 1] = ((await step(page).textContent()) ?? "").match(/\d/)?.map(Number) ?? [];
  for (let next = now + 1; next <= place; next += 1) {
    await skip(page).click();
    await expect(step(page)).toHaveText(new RegExp(`^Question ${next} of 5`));
  }
}

test("first about you, then about the house, with ordinary buttons, and the home follows", async ({
  page,
}) => {
  await page.goto(NEW);
  await expect(invite(page)).toContainText("first about you, then about the house");
  await axe(page);
  await invite(page).getByRole("button", { name: "Start" }).click();
  await expect(step(page)).toHaveText("Question 1 of 5 What is easy for you?");
  await expect(step(page)).toBeFocused();
  // The question is the only title, and there is one way back at most.
  const text = page.locator("snugboard-edit-setup .text");
  await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
  await expect(page.getByRole("button", { name: "Back", exact: true })).toHaveCount(0);
  await expect(text).toContainText("Only for you");
  await axe(page);
  await page.getByRole("radio", { name: "Large", exact: true }).check();
  await page.getByRole("switch", { name: "Stronger contrast" }).check();
  await further(page).click();

  await expect(step(page)).toHaveText("Question 2 of 5 Which language do you want?");
  await expect(step(page)).toBeFocused();
  // Every next question is shown the way that this person reads best.
  await expect(page.locator("snugboard-demo-root")).toHaveAttribute("data-wishes", "high_contrast");
  await expect(text).toContainText("Only for you");
  await expect(page.getByRole("radio", { name: "English" })).toBeChecked();
  await axe(page);
  await further(page).click();

  await expect(step(page)).toHaveText("Question 3 of 5 How should the house look?");
  await expect(step(page)).toBeFocused();
  await expect(page.locator("snugboard-demo-root")).toHaveAttribute("data-wishes", "high_contrast");
  await expect(text).toContainText("Everybody starts like this");
  await expect(page.getByRole("radio", { name: "As in each person's profile" })).toBeChecked();
  await axe(page);
  await page.getByRole("radio", { name: "Grey" }).check();
  await expect(page.locator("snugboard-demo-root")).toHaveAttribute("data-theme", "grey");
  await further(page).click();

  await expect(step(page)).toHaveText("Question 4 of 5 Which rooms do you want to see?");
  await expect(step(page)).toBeFocused();
  await expect(text).toContainText("For everybody");
  await axe(page);
  await page.getByRole("switch", { name: "Hall" }).uncheck();
  await further(page).click();

  await expect(step(page)).toHaveText("Question 5 of 5 Does one of these open a door?");
  await expect(step(page)).toBeFocused();
  await expect(text).toContainText("Not sure now? Go on");
  await axe(page);
  await page.getByRole("switch", { name: /Kitchen plug/ }).check();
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
  await skipTo(page, 5);
  const safety = page.locator("snugboard-edit-safety");
  const rows = safety.locator("snugboard-pick-list .row");
  await expect(rows).toHaveCount(12);
  for (const id of await rows.evaluateAll((all) => all.map((row) => row.getAttribute("data-id"))))
    expect(id).toMatch(/^(switch|button|input_button|input_boolean|script|automation|scene)\./);
  await expect(safety.locator("input:checked")).toHaveCount(0);
  // Escape empties the box to search. From an empty one it leaves, as from anywhere else.
  const search = safety.getByRole("searchbox");
  await search.fill("kitchen");
  await search.press("Escape");
  await expect(search).toHaveValue("");
  await expect(step(page)).toHaveText(/^Question 5/);
  await search.press("Escape");
  await expect(page.locator("snugboard-edit-setup")).toHaveCount(0);
  await invite(page).locator(".start").click();
  // The questions about the person were answered: three are left.
  for (const place of [1, 2]) {
    await expect(step(page)).toHaveText(new RegExp(`^Question ${place} of 3`));
    await skip(page).click();
  }
  await expect(step(page)).toHaveText(/^Question 3 of 3/);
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
  await page.getByRole("radio", { name: "Large", exact: true }).check();
  await further(page).click();
  await expect(step(page)).toHaveText(/^Question 2 of 5/);
  await further(page).click();
  await expect(step(page)).toHaveText(/^Question 3 of 5/);
  await further(page).click();
  await expect(step(page)).toHaveText(/^Question 4 of 5/);
  await further(page).click();
  await expect(step(page)).toHaveText(/^Question 5 of 5/);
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
  await expect(step(page)).toHaveText(/^Question 1 of 5/);
  await expect(step(page)).toBeFocused();
  await skipTo(page, 5);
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

test("the invitation is a card above the rooms, and holds a press while they move", async ({
  page,
}) => {
  await page.goto("/demo.html?house=default&lang=en");
  await expect(page.locator("snugboard-room-tile").first()).toBeVisible();
  await expect(invite(page)).toHaveCount(0);
  // Every moment that the page takes no press.
  await page.addInitScript(() => {
    const held: string[] = [];
    Object.assign(window, { held });
    new MutationObserver(() => {
      const root = document.querySelector<HTMLElement>("snugboard-demo-root");
      const now = root?.style.pointerEvents ?? "";
      if (now !== (held[held.length - 1] ?? "")) held.push(now);
    }).observe(document, { subtree: true, attributes: true, attributeFilter: ["style"] });
  });
  const held = () => page.evaluate(() => (window as unknown as { held: string[] }).held);
  await page.goto(NEW);
  await expect(invite(page).locator(".start")).toBeVisible();
  await expect.poll(held).toEqual(["none", ""]);
  const box = async (name: string) => {
    const found = await page.locator(name).first().boundingBox();
    return found ?? { x: 0, y: 0, width: 0, height: 0 };
  };
  // Its place was there before its file was.
  await page.route(/\.js$/, async (route) => {
    const response = await route.fetch();
    const late = (await response.text()).includes('define("snugboard-invite"');
    if (late) await new Promise((done) => setTimeout(done, 1000));
    await route.fulfill({ response });
  });
  await page.goto(NEW);
  await expect(page.locator("snugboard-room-tile").first()).toBeVisible();
  await expect(invite(page).locator(".start")).toHaveCount(0);
  const early = await box("snugboard-room-tile");
  await expect(invite(page).locator(".start")).toBeVisible();
  // On a phone the card is higher than its place, and then the press above is what helps.
  if ((page.viewportSize()?.width ?? 0) >= 768)
    expect(await box("snugboard-room-tile")).toEqual(early);
  await expect.poll(held).toEqual(["none", ""]);
  const card = await box("snugboard-invite");
  const line = await box(".strip");
  expect(card.y).toBeGreaterThanOrEqual(line.y + line.height);
  expect((await box("snugboard-room-tile")).y).toBeGreaterThan(card.y + card.height);
  await invite(page).getByRole("button", { name: "Not now" }).click();
  await expect(invite(page)).toHaveCount(0);
  await expect.poll(held).toEqual(["none", "", "none", ""]);

  await page.goto(NEW);
  await expect(invite(page).locator(".start")).toBeVisible();
  await page.locator('.nav-item[data-page="lamps"]').click();
  await expect(page.locator("snugboard-kind-page")).toBeVisible();
  await expect(invite(page)).toHaveCount(0);
  await page.goto(`${NEW}&network=offline`);
  await expect(page.locator(".page-title")).toBeVisible();
  await expect(invite(page)).toHaveCount(0);
});

test("choices that belong together are equally large, and every target is large enough", async ({
  page,
}) => {
  await begin(page);
  const sizes = (name: string) =>
    page.locator(`snugboard-edit-setup ${name} > label`).evaluateAll((all) =>
      all.map((one) => {
        const { width, height } = one.getBoundingClientRect();
        return `${Math.round(width)} x ${Math.round(height)}`;
      }),
    );
  for (const [place, names] of [
    [1, [".grid.text_scale", ".grid.font"]],
    [3, [".grid.theme"]],
  ] as const) {
    await skipTo(page, place);
    for (const name of names) {
      const found = await sizes(name);
      expect(found.length, name).toBeGreaterThan(2);
      expect(new Set(found.map((one) => one.split(" x ")[0])).size, name).toBe(1);
    }
  }
  for (const place of [3, 4, 5]) {
    await skipTo(page, place);
    const small = await page
      .locator("snugboard-edit-setup")
      .evaluate((host) =>
        Array.from(
          host.shadowRoot?.querySelectorAll(".question button, .question label") ?? [],
          (one) => one.getBoundingClientRect(),
        ).filter(({ width, height }) => width < 44 || height < 44),
      );
    expect(small).toEqual([]);
  }
});

test("the example is a small Home: it follows, cannot be used, and shows nothing that protects", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await begin(page, NEW.replace("default", "family"));
  const example = page.locator("snugboard-edit-setup .example");
  await expect(example).toHaveAttribute("aria-hidden", "true");
  const tile = example.locator("snugboard-still-tile").first();
  // The window of this room is open: that is an alarm on Home, and nothing here.
  await expect(example.getByText("Bedroom 1")).toBeVisible();
  await expect(example.getByText(/Open|Check|Needs/)).toHaveCount(0);
  const size = () =>
    tile
      .locator(".name")
      .first()
      .evaluate((one) => Number.parseFloat(getComputedStyle(one).fontSize));
  const before = await size();
  await page.getByRole("radio", { name: "Largest" }).check();
  await expect.poll(size).toBeCloseTo(before * 2, 1);
  await page.getByRole("radio", { name: "Normal" }).check();
  const states = () =>
    page.evaluate(() => {
      const { home } = document.querySelector("snugboard-demo-root") as unknown as {
        home: { entities: Map<string, { state: { value: string } | null }> };
      };
      return Array.from(home.entities)
        .filter(([id]) => id.startsWith("light."))
        .map(([id, { state }]) => `${id} ${state?.value}`);
    });
  const lamps = await states();
  expect(lamps.length).toBeGreaterThan(2);
  const box = await tile.boundingBox();
  await page.mouse.click((box?.x ?? 0) + 30, (box?.y ?? 0) + 30);
  await expect(step(page)).toHaveText(/^Question 1/);
  expect(await states()).toEqual(lamps);
  await skipTo(page, 4);
  const first = await tile.getAttribute("area-id");
  await page.locator("snugboard-edit-setup .rows input").first().uncheck();
  await expect.poll(() => tile.getAttribute("area-id")).not.toBe(first);
});

test("a phone has the question alone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await begin(page);
  await expect(page.locator("snugboard-edit-setup .question")).toBeVisible();
  await expect(page.locator("snugboard-edit-setup .example")).toHaveCount(0);
});

test("a room that is left out already can come back", async ({ page }) => {
  await begin(page);
  await skipTo(page, 4);
  const hall = page.getByRole("switch", { name: "Hall" });
  await hall.uncheck();
  await further(page).click();
  await expect(step(page)).toHaveText(/^Question 5/);
  await skip(page).click();
  await expect(page.locator('snugboard-room-tile[area-id="hall"]')).toHaveCount(0);
  await page.locator(".round.gear").click();
  await page.getByRole("button", { name: "Show the questions" }).click();
  await expect(step(page)).toBeFocused();
  await skipTo(page, 4);
  await expect(hall).not.toBeChecked();
  await hall.check();
  await further(page).click();
  await expect(step(page)).toHaveText(/^Question 5/);
  await skip(page).click();
  await expect(page.locator('snugboard-room-tile[area-id="hall"]')).toHaveCount(1);
});

test("the cross and Escape leave every question, and ask about what is not kept", async ({
  page,
}) => {
  await begin(page);
  await page.keyboard.press("Escape");
  await expect(page.locator(".page-title")).toHaveText("Home");
  await expect(invite(page)).toBeVisible();
  await invite(page).locator(".start").click();
  await expect(step(page)).toBeFocused();
  await skipTo(page, 2);
  await page.getByRole("radio", { name: "Nederlands" }).check();
  await page.keyboard.press("Escape");
  const question = page.locator("snugboard-edit-leave");
  await expect(question.locator("#step")).toBeFocused();
  await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
  await axe(page);
  // Escape again is: stay. The focus is in the question, and not on a title that nobody sees.
  await page.keyboard.press("Escape");
  await expect(question).toHaveCount(0);
  await expect(page.locator("snugboard-edit-setup #step")).toBeFocused();
  await page.locator("snugboard-edit-setup .leave").click();
  await question.getByRole("button").nth(1).click();
  await expect(page.locator(".page-title")).toBeVisible();
  await expect(page.locator("snugboard-edit-setup")).toHaveCount(0);
});

test("on a low screen the next step is in sight, whatever the question is", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 600 });
  await begin(page);
  for (const place of [1, 2, 3, 4, 5]) {
    await expect(step(page)).toHaveText(new RegExp(`^Question ${place}`));
    await expect(further(page)).toBeInViewport({ ratio: 1 });
    await expect(step(page)).toBeInViewport({ ratio: 1 });
    await further(page).click();
  }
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
  await skipTo(page, 5);
  const plug = page.getByRole("switch", { name: /Kitchen plug/ });
  await plug.check();
  await further(page).click();
  await page.locator(".round.gear").click();
  await page.getByRole("button", { name: "Show the questions" }).click();
  await expect(step(page)).toBeFocused();
  await skipTo(page, 5);
  await expect(plug).toBeChecked();
  await plug.uncheck();
  await further(page).click();
  await expect(page.locator("#question")).toBeFocused();
  await expect(page.locator("snugboard-edit-setup").getByRole("button")).toHaveCount(2);
  await axe(page);
  // Escape is the answer no. It stays in the question: it does not leave the setup too.
  await page.keyboard.press("Escape");
  await expect(page.locator("#question")).toHaveCount(0);
  await expect(page.locator("snugboard-edit-leave")).toHaveCount(0);
  await expect(step(page)).toHaveText(/^Question 5/);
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
  await skipTo(page, 5);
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
    expect(box).toBeGreaterThanOrEqual(64);
  await page.getByRole("radio", { name: "Nederlands" }).check();
  await expect(step(page)).toHaveText("Vraag 2 van 5 Welke taal wil je?");
  await expect(page.getByRole("radio", { name: "Nederlands" })).toBeFocused();
  await expect(page.locator("snugboard-frame")).toHaveAttribute("lang", "nl");
  await expect(further(page)).toHaveText("Volgende");
  await axe(page);
  await page.getByRole("radio", { name: "English" }).check();
  await expect(step(page)).toHaveText("Question 2 of 5 Which language do you want?");
  await page.getByRole("radio", { name: "Nederlands" }).check();
  await expect(step(page)).toHaveText(/^Vraag 2/);
  await further(page).click();
  await expect(step(page)).toHaveText("Vraag 3 van 5 Hoe ziet het huis eruit?");
  // Never the language of the administrator: somebody else keeps the one of their own profile.
  await expect(page.getByRole("radio", { name: "Volgens ieders eigen profiel" })).toBeChecked();
  await axe(page);
  // A language for the others leaves this person their own.
  await page.getByRole("radio", { name: "English" }).check();
  await expect(step(page)).toHaveText(/^Vraag 3/);
  await further(page).click();
  await expect(step(page)).toHaveText("Vraag 4 van 5 Welke kamers wil je zien?");
  await axe(page);
  await further(page).click();
  await expect(step(page)).toHaveText("Vraag 5 van 5 Opent een van deze een deur?");
  await axe(page);
  await skip(page).click();
  await expect(page.locator(".page-title")).toHaveText("Thuis");
});

test("the language of Home Assistant is chosen beforehand", async ({ page }) => {
  await page.goto(NEW.replace("lang=en", "lang=nl"));
  await invite(page).locator(".start").click();
  await expect(step(page)).toHaveText("Vraag 1 van 5 Wat vind jij prettig?");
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
  await page.getByRole("radio", { name: "Largest" }).check();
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
  await page.getByRole("radio", { name: "Largest" }).check();
  await page.getByRole("switch", { name: "Stronger contrast" }).check();
  const root = page.locator("snugboard-demo-root");
  const look = async () => [
    await page
      .locator("#step, .page-title:visible")
      .first()
      .evaluate((one) => getComputedStyle(one).fontSize),
    await root.getAttribute("data-wishes"),
  ];
  const own = await look();
  expect(own[1]).toBe("high_contrast");
  for (const place of [1, 2, 3, 4, 5]) {
    await expect(step(page)).toHaveText(new RegExp(`^Question ${place} of 5`));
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

for (const width of [820, 1024, 1280, 1920])
  test(`the example is never cut off at its side, also at twice the size (${width})`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await begin(page);
    const over = () =>
      page
        .locator("snugboard-edit-setup .screen")
        .evaluate((one) => one.scrollWidth - one.clientWidth);
    for (const size of ["Normal", "Largest"]) {
      await page.getByRole("radio", { name: size }).check();
      await expect.poll(over, size).toBeLessThanOrEqual(0);
    }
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
          for (const place of ["1-easy", "2-language", "3-house", "4-rooms", "5-doors"]) {
            await expect(step(page)).toContainText(` ${place[0]} `);
            await expect(step(page)).toBeFocused();
            await page.waitForTimeout(200);
            await shot(place);
            await further(page).click();
          }
        });

test.describe("the sizes of text", () => {
  for (const [width, height] of [
    [320, 700],
    [390, 844],
    [1280, 800],
  ] as const)
    for (const language of ["en", "nl"] as const)
      test(`five equal pictures, never one alone on a line (${width}, ${language})`, async ({
        page,
      }, info) => {
        test.skip(info.project.name !== "desktop", "sets its own width");
        await page.setViewportSize({ width, height });
        await begin(page, NEW.replace("lang=en", `lang=${language}`));
        const choices = page.locator("snugboard-edit-setup .text_scale > label");
        await expect(choices).toHaveText(
          language === "en"
            ? [/Small/, /Normal/, /Large/, /Larger/, /Largest/]
            : [/Klein/, /Normaal/, /Groot/, /Groter/, /Grootst/],
        );
        for (const size of ["85", "100", "150", "200"]) {
          await page.locator(`snugboard-edit-setup [data-value="${size}"] input`).first().check();
          await expect(page.locator("snugboard-demo-root")).toHaveAttribute(
            "style",
            new RegExp(`--sb-scale: ${Number(size) / 100};`),
          );
          for (const grid of ["text_scale", "font"]) {
            const all = await page
              .locator(`snugboard-edit-setup .${grid} > label`)
              .evaluateAll((labels) =>
                labels.map((label) => {
                  const { top, width, height } = label.getBoundingClientRect();
                  const word = label.querySelector(".word") as HTMLElement;
                  const range = document.createRange();
                  range.selectNodeContents(word);
                  const lines = new Set(
                    Array.from(range.getClientRects()).map((rect) => Math.round(rect.top)),
                  );
                  return {
                    top: Math.round(top),
                    width,
                    height,
                    lines: lines.size,
                    words: (word.textContent ?? "").trim().split(/\s+/).length,
                    small: Number.parseFloat(getComputedStyle(word).fontSize),
                  };
                }),
              );
            const what = `${grid} at ${size}: ${JSON.stringify(all)}`;
            const widths = all.map((one) => one.width);
            expect(Math.max(...widths) - Math.min(...widths), what).toBeLessThan(1);
            const rows = Array.from(new Set(all.map(({ top }) => top))).map(
              (row) => all.filter(({ top }) => top === row).length,
            );
            // All on one line, or lines of three and two, or each on a line of its own.
            expect(rows.length === all.length || !rows.includes(1), what).toBe(true);
            for (const one of all) {
              expect(Math.min(one.width, one.height), what).toBeGreaterThanOrEqual(44);
              expect(one.small, what).toBeGreaterThanOrEqual(11);
              // A word is never broken in the middle.
              expect(one.lines, what).toBeLessThanOrEqual(one.words);
            }
          }
        }
      });
});

test("the first question fits on a laptop, with its button, without a scroll", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "desktop", "sets its own width");
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(NEW.replace("lang=en", "lang=nl"));
  // The bar of the demo is not there in Home Assistant.
  await page.locator("[slot=header]").evaluate((bar: HTMLElement) => {
    bar.style.display = "none";
  });
  await invite(page).locator(".start").click();
  await expect(step(page)).toBeFocused();
  const ends = () =>
    page.evaluate(() => (document.scrollingElement as Element).scrollHeight - window.innerHeight);
  await expect.poll(ends).toBeLessThanOrEqual(0);
  const body = await page.locator("snugboard-edit-setup .rows").last().boundingBox();
  const bar = await further(page).boundingBox();
  expect((body?.y ?? 0) + (body?.height ?? 0)).toBeLessThan(bar?.y ?? 0);
  expect((bar?.y ?? 0) + (bar?.height ?? 0)).toBeLessThan(800);
});
