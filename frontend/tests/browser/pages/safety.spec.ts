// The safety settings (docs/contracts/2.5b-safety.md): in the demo with ordinary buttons, and in the
// real panel with a stand-in for Home Assistant.
import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { openDemo, problems } from "../demo-page.ts";
import { expect, test } from "../fixtures.ts";

const page_ = (page: Page) => page.locator("snugboard-edit-safety");
const part = (page: Page, name: RegExp) => page_(page).getByRole("button", { name });
const box = (page: Page, name: RegExp) => page_(page).getByRole("checkbox", { name });
const bar = (page: Page) => page.locator("snugboard-edit-bar");
const main = (page: Page) => bar(page).locator(".main");
const status = (page: Page) => bar(page).getByRole("status");
const security = (page: Page) => page.locator("snugboard-security-page");
const question = (page: Page) =>
  page_(page).getByRole("heading", {
    name: /This makes the house less safe|Use these settings from now on\?/,
  });
const yes = (page: Page) => page_(page).locator(".yes");
const opener = (page: Page) =>
  security(page).getByRole("button", { name: /Safety settings|Veiligheidsinstellingen/ });

async function toSecurity(page: Page, search = "") {
  const seen = await openDemo(page, `?house=default${search}`);
  await page.locator('.nav-item[data-page="security"]').click();
  await expect(security(page)).toBeVisible();
  return seen;
}
async function open(page: Page, search = "") {
  const seen = await toSecurity(page, search);
  await opener(page).click();
  await expect(page_(page).locator(".part")).toHaveCount(6);
  return seen;
}
const axe = async (page: Page) =>
  expect((await new AxeBuilder({ page }).analyze()).violations.map(({ id }) => id)).toEqual([]);
/** Something is wider than the screen. */
const sideways = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
async function done(page: Page) {
  await main(page).click();
  await expect(bar(page)).toHaveCount(0);
}
/** Waits until the page takes a yes: a press that was still going on is no answer. */
async function agree(page: Page) {
  await expect(async () => {
    await yes(page).click({ timeout: 500 });
    await expect(question(page)).toHaveCount(0, { timeout: 300 });
  }).toPass();
}

test("who does not open the safety settings does not download them, also not with the gear", async ({
  page,
}) => {
  const files: string[] = [];
  page.on("response", async (response) => {
    if (response.url().endsWith(".js")) files.push(await response.text());
  });
  await toSecurity(page);
  await page.locator('.nav-item[data-page="home"]').click();
  await page.locator(".gear").click();
  await expect(page.locator("snugboard-edit-look")).toBeVisible();
  await page.waitForLoadState("networkidle");
  expect(files.length).toBeGreaterThan(3);
  expect(files.filter((text) => text.includes("Doors and windows inside"))).toEqual([]);
});

test("a switch on the list asks first, also from the card in its room", async ({ page }) => {
  await open(page);
  await part(page, /^Ask first/).click();
  await expect(box(page, /Kitchen plug/)).not.toBeChecked();
  // What it is stands under its name: a name alone does not say it.
  await expect(box(page, /Kitchen plug/)).toHaveAccessibleName(/Switch.*Kitchen/);
  // A button asks already.
  await expect(box(page, /Doorbell button/)).toHaveCount(0);
  await box(page, /Kitchen plug/).click();
  await expect(box(page, /Kitchen plug/)).toBeChecked();
  await expect(part(page, /^Ask first/)).toContainText("1 chosen");
  // Safer is no question.
  await done(page);
  await expect(page.locator(".page-title")).toHaveText("Security");
  await openDemoRoom(page, "Kitchen");
  const card = page.locator("snugboard-room-page").getByRole("switch", { name: /Kitchen plug/ });
  const before = await card.getAttribute("aria-checked");
  await card.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(card).toHaveAttribute("aria-checked", before as string);
  await dialog.locator(".confirm").click();
  await expect(card).not.toHaveAttribute("aria-checked", before as string);
});

test("that a button need not ask is less safe, so that asks for a yes", async ({ page }) => {
  await open(page);
  await part(page, /^Need not ask/).click();
  await expect(box(page, /Front door/)).toHaveCount(0);
  await box(page, /Doorbell button/).click();
  await main(page).click();
  await expect(question(page)).toBeFocused();
  await expect(page_(page).getByRole("listitem")).toHaveText([
    "Doorbell button: one tap is enough, nothing asks first",
  ]);
  await agree(page);
  await expect(bar(page)).toHaveCount(0);
});

test("what need not ask works with one tap, until the list asks for it again", async ({ page }) => {
  await toSecurity(page, "&settings=controls");
  const press = page
    .locator("snugboard-control-card")
    .filter({ hasText: "Water the garden" })
    .getByRole("button", { name: "Start: Water the garden" });
  const dialog = page.getByRole("dialog");
  await openDemoRoom(page, "Living room");
  await press.click();
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await page.locator('.nav-item[data-page="security"]').click();
  await opener(page).click();
  await part(page, /^Need not ask/).click();
  await box(page, /Water the garden/).click();
  await main(page).click();
  await expect(question(page)).toBeFocused();
  await agree(page);
  await expect(bar(page)).toHaveCount(0);
  await openDemoRoom(page, "Living room");
  await press.click();
  await expect(
    page.locator("snugboard-control-card").filter({ hasText: "Water the garden" }),
  ).toContainText(/Sent|Running/);
  await expect(dialog).toBeHidden();
  // Taking it off the list is safer, and that is no question.
  await page.locator('.nav-item[data-page="security"]').click();
  await opener(page).click();
  await part(page, /^Need not ask/).click();
  await box(page, /Water the garden/).click();
  await done(page);
});

async function openDemoRoom(page: Page, name: string) {
  await page.locator('.nav-item[data-page="home"]').click();
  await page
    .locator("snugboard-room-tile, snugboard-small-tile")
    .filter({ hasText: name })
    .first()
    .click({ position: { x: 20, y: 60 } });
  await expect(page.locator("snugboard-room-page")).toBeVisible();
}

test("less safe: the list of what changes, no first, and only then a yes", async ({ page }) => {
  await open(page, "&settings=safety");
  await part(page, /^Ask first/).click();
  await box(page, /Kitchen plug/).click();
  await part(page, /^Must be there/).click();
  await box(page, /attic_smoke/).click();
  await part(page, /state old/).click();
  await page_(page).getByRole("radio", { name: "7 days" }).click();
  await main(page).click();
  await expect(question(page)).toBeFocused();
  await expect(page_(page).getByRole("listitem")).toHaveText([
    "Kitchen plug: one tap is enough, nothing asks first",
    "binary_sensor.attic_smoke: when it is gone, nothing says so",
    "A detector only says how old its state is after 7 days",
  ]);
  await expect(status(page)).toContainText("Nothing is saved yet.");
  // Done says neither yes nor no.
  await expect(main(page)).toHaveAttribute("aria-disabled", "true");
  await main(page).click({ force: true });
  await expect(question(page)).toBeVisible();
  // A yes that comes with the same press as Done is none.
  await page_(page).getByRole("button", { name: "Go back, change nothing yet" }).click();
  await expect(part(page, /^Ask first/)).toBeFocused();
  await expect(part(page, /^Ask first/)).toContainText("None chosen");
  await main(page).click();
  await yes(page).evaluate((one) => (one as HTMLElement).click());
  await expect(question(page)).toBeVisible();
  await agree(page);
  await expect(bar(page)).toHaveCount(0);
  await expect(security(page)).not.toContainText("attic_smoke");
  await opener(page).click();
  await expect(part(page, /state old/)).toContainText("7 days");
});

test("Cancel in the question forgets everything", async ({ page }) => {
  await open(page, "&settings=safety");
  await part(page, /^Ask first/).click();
  await box(page, /Kitchen plug/).click();
  await main(page).click();
  await expect(question(page)).toBeVisible();
  await bar(page).locator(".cancel").click();
  await expect(bar(page)).toHaveCount(0);
  await opener(page).click();
  await expect(part(page, /^Ask first/)).toContainText("1 chosen");
});

test("a sensor that must be there and is gone does not report, on the page and on Home", async ({
  page,
}) => {
  await toSecurity(page, "&settings=safety");
  const row = security(page)
    .locator('[data-entity="binary_sensor.attic_smoke"]')
    .or(security(page).getByText("binary_sensor.attic_smoke"));
  await expect(row.first()).toBeVisible();
  await expect(security(page).getByText("Not reporting").first()).toBeVisible();
  await expect(security(page)).toContainText("5 things are not reporting");
  await expect(security(page)).toContainText("2 things are left out in the safety settings");
});

test("a door inside and a thing off the page say nothing any more", async ({ page }) => {
  await open(page);
  await part(page, /^Doors and windows inside/).click();
  await box(page, /Bedroom 1 window/).click();
  await main(page).click();
  await expect(page_(page).getByRole("listitem")).toHaveText([
    "Bedroom 1 window: nothing says that it is open",
  ]);
  await agree(page);
  await expect(security(page)).toContainText("1 thing is left out in the safety settings");
  await expect(security(page)).not.toContainText("Bedroom 1 window");
});

test("choose all detectors with one button, and the page says it", async ({ page }) => {
  await open(page);
  await part(page, /^Must be there/).click();
  const all = page_(page).getByRole("button", { name: "Choose all 7 detectors" });
  await all.click();
  await expect(part(page, /^Must be there/)).toContainText("7 chosen");
  await expect(all).toHaveAttribute("aria-disabled", "true");
  await expect(status(page)).toContainText("All detectors are chosen.");
  await done(page);
});

test("a large house: search by name, a found thing stays, and nothing jumps after a press", async ({
  page,
}) => {
  await openDemo(page, "?house=huge");
  await page.locator('.nav-item[data-page="security"]').click();
  await opener(page).click();
  await part(page, /^Ask first/).click();
  const list = page_(page).locator('[data-part="deliberate"] snugboard-pick-list');
  await expect(list.getByRole("checkbox")).toHaveCount(12);
  await expect(list.getByRole("status")).toContainText("more. Type a part of the name");
  const names = () => list.locator(".row").evaluateAll((all) => all.map((one) => one.dataset.id));
  const before = await names();
  await list.getByRole("checkbox").nth(5).click();
  expect(await names()).toEqual(before);
  const search = list.getByRole("searchbox", { name: "Search by name or room" });
  await search.fill("<b>nothing like this</b>");
  await expect(list.getByRole("status")).toHaveText("Nothing has that name.");
  await expect(list.getByRole("checkbox")).toHaveCount(0);
  await search.fill("");
  expect(await names()).toEqual(before);
});

test("while the settings are not read everything asks first", async ({ page }) => {
  await openDemo(page, "?house=default&settings=unread");
  await openDemoRoom(page, "Kitchen");
  await page
    .locator("snugboard-room-page")
    .getByRole("switch", { name: /Kitchen plug/ })
    .click();
  await expect(page.getByRole("dialog")).toBeVisible();
});

test("with the keyboard alone", async ({ page }) => {
  await toSecurity(page);
  await opener(page).focus();
  await page.keyboard.press("Enter");
  await expect(page.locator(".page-title")).toBeFocused();
  const inside = part(page, /^Doors and windows inside/);
  await expect(inside).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(part(page, /^Ask first/)).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(part(page, /^Need not ask/)).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(inside).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(inside).toHaveAttribute("aria-expanded", "true");
  await page.keyboard.press("Tab");
  const first = page_(page).getByRole("checkbox").first();
  await expect(first).toBeFocused();
  await page.keyboard.press("Space");
  await expect(first).toBeChecked();
  await expect(first).toBeFocused();
  await bar(page).locator(".cancel").focus();
  await page.keyboard.press("Enter");
  await expect(bar(page)).toHaveCount(0);
  await expect(opener(page)).toBeFocused();
});

test("somebody else was first: what they changed stays", async ({ page }) => {
  await open(page, "&saves=conflict");
  await part(page, /^Must be there/).click();
  await box(page, /Hall smoke/).click();
  await main(page).click();
  await expect(status(page)).toContainText("Just changed on another screen");
  await expect(part(page, /state old/)).toContainText("12 hours");
  await expect(part(page, /^Must be there/)).toContainText("1 chosen");
  await done(page);
});

test("a hostile house: every name is only text", async ({ page }) => {
  const seen = await openDemo(page, "?house=hostile&settings=safety");
  await page.locator('.nav-item[data-page="security"]').click();
  await opener(page).click();
  for (const name of [/^Ask first/, /^Doors/, /^Off the/, /^Must/]) await part(page, name).click();
  // It has no door or window: that part says so.
  await expect(page_(page).locator("snugboard-pick-list")).toHaveCount(3);
  const found = await problems(page, seen, false);
  expect(found.filter((one) => !/element\(s\) built from data/.test(one))).toEqual([]);
});

for (const [lang, theme] of [
  ["en", "black"],
  ["nl", "white"],
] as const) {
  test(`accessible, large enough and not too wide (${lang}, ${theme})`, async ({ page }) => {
    await open(page, `&settings=safety&lang=${lang}&theme=${theme}`);
    const check = async () => {
      const results = await new AxeBuilder({ page }).analyze();
      expect(results.violations.map((violation) => violation.id)).toEqual([]);
      const small = await page_(page)
        .locator("button, input")
        .evaluateAll((all) =>
          all
            .map((one) => one.getBoundingClientRect())
            .filter((at) => at.width < 44 || at.height < 44)
            .map((at) => `${at.width} x ${at.height}`),
        );
      expect(small).toEqual([]);
      const wide = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(wide).toBeLessThanOrEqual(0);
    };
    for (let at = 0; at < 5; at += 1) await page_(page).locator(".part").nth(at).click();
    await check();
    await page_(page).getByRole("checkbox", { checked: true }).first().click();
    await main(page).click();
    await expect(page_(page).locator("#question")).toBeFocused();
    await check();
  });
}

test("a file that does not arrive: the page says so, and tries again", async ({ page }) => {
  await toSecurity(page);
  let refuse = true;
  await page.route("**/*.js", async (route) => {
    const response = await route.fetch();
    const text = await response.text();
    if (refuse && text.includes("snugboard-edit-safety") && text.includes("Doors and windows"))
      return route.abort();
    if (refuse && text.includes("Doors and windows inside")) return route.abort();
    return route.fulfill({ response, body: text });
  });
  await opener(page).click();
  const again = page.locator("snugboard-edit-page").getByRole("button", { name: "Try again" });
  await expect(again).toBeVisible();
  await expect(bar(page).locator(".cancel")).toBeVisible();
  refuse = false;
  await again.click();
  await expect(page_(page).locator(".part")).toHaveCount(6);
});

test("lost safety settings: everything asks, Security says so, and a yes ends it", async ({
  page,
}) => {
  await toSecurity(page, "&settings=lost");
  await expect(security(page)).toContainText("The safety settings were damaged and are gone.");
  await axe(page);
  await opener(page).click();
  await expect(page_(page).locator(".lost")).toContainText("also when there is nothing to choose");
  await axe(page);
  // Without a choice Done still asks: from now on much works with one tap again.
  await main(page).click();
  await expect(question(page)).toBeFocused();
  // Nothing is taken away, so it is no danger: calm words that say what counts from now on.
  await expect(question(page)).toHaveText("Use these settings from now on?");
  await expect(page_(page).getByRole("listitem")).toHaveText([/^Only what you chose here/]);
  await axe(page);
  // Escape is no.
  await page.keyboard.press("Escape");
  await expect(question(page)).toHaveCount(0);
  await expect(part(page, /^Ask first/)).toBeFocused();
  await bar(page).locator(".cancel").click();
  await expect(security(page)).toContainText("damaged");
  await openDemoRoom(page, "Kitchen");
  const plug = page.locator("snugboard-room-page").getByRole("switch", { name: /Kitchen plug/ });
  await plug.click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");

  await page.locator('.nav-item[data-page="security"]').click();
  await opener(page).click();
  await main(page).click();
  await agree(page);
  await expect(bar(page)).toHaveCount(0);
  await expect(security(page)).not.toContainText("damaged");
  await openDemoRoom(page, "Kitchen");
  const before = await plug.getAttribute("aria-checked");
  await plug.click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(plug).not.toHaveAttribute("aria-checked", before as string);
});

test("lost safety settings: one calm line on Home, with the way to Security", async ({ page }) => {
  await page.goto("/demo.html?house=default&lang=en&settings=lost");
  const line = page.locator("snugboard-home-line[kind=lost]");
  await expect(line).toHaveAttribute("role", "status");
  await expect(line).toContainText("The safety settings are gone, so everything asks first.");
  // Only somebody who cannot repair it reads who can.
  await expect(line).not.toContainText("administrator");
  await axe(page);
  await line.getByRole("button").click();
  await expect(security(page)).toContainText("damaged");
  await page.goto("/demo.html?house=default&lang=en&settings=safety");
  await expect(page.locator("snugboard-room-tile").first()).toBeVisible();
  await expect(line).toHaveCount(0);
});

test("safety settings out of a copy: it says of when, until an administrator saved them once", async ({
  page,
}) => {
  await toSecurity(page, "&settings=copy");
  await expect(security(page)).toContainText(/came back from a copy of .*\d{4}/);
  await axe(page);
  await opener(page).click();
  await expect(page_(page).locator(".lost")).toContainText("Look at every part and choose Done");
  await expect(part(page, /^Ask first/)).toContainText("1 chosen");
  await axe(page);
  // Without a change, and without a question: nothing gets less safe.
  await main(page).click();
  await expect(bar(page)).toHaveCount(0);
  await expect(security(page)).not.toContainText("damaged");
  await opener(page).click();
  await expect(part(page, /^Ask first/)).toContainText("1 chosen");
  await expect(page_(page).locator(".lost")).toHaveCount(0);
});

test("on a phone the bar is low, with whom it is for and the three buttons", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const lang of ["en", "nl"]) {
    await page.goto(`/demo.html?house=default&lang=${lang}`);
    for (const way of [".pencil", ".gear"]) {
      await page.locator(way).click();
      const buttons = bar(page).locator("button");
      await expect(buttons).toHaveCount(3);
      const boxes = await buttons.evaluateAll((all) =>
        all.map((one) => one.getBoundingClientRect().height),
      );
      for (const height of boxes) expect(height).toBeGreaterThanOrEqual(44);
      const low = await bar(page).evaluate((one) => one.getBoundingClientRect().height);
      expect(low, `${lang} ${way}`).toBeLessThanOrEqual(140);
      // What is not in the bar any more is on the page, and said when it changes.
      await buttons.first().click();
      await expect(page.locator(".edit-note[role=status]")).not.toBeEmpty();
      await bar(page).locator(".cancel").click();
    }
  }
});

test("your own size of text and contrast stay, at twice the size, on every part", async ({
  page,
}) => {
  await toSecurity(page, "&settings=safety");
  await page.locator('.nav-item[data-page="home"]').click();
  await page.locator(".gear").click();
  const larger = page.getByRole("button", { name: "Larger text" });
  while ((await larger.getAttribute("aria-disabled")) !== "true") await larger.click();
  await page.getByRole("switch", { name: "Stronger contrast" }).check();
  await done(page);
  await page.locator('.nav-item[data-page="security"]').click();
  const size = () =>
    security(page)
      .locator(".settings")
      .evaluate((it) => getComputedStyle(it).fontSize);
  const wanted = await size();
  await opener(page).click();
  await expect(page_(page).locator(".part")).toHaveCount(6);
  for (const one of await page_(page).locator(".part").all()) await one.click();
  expect(
    await page_(page)
      .locator("p")
      .first()
      .evaluate((it) => getComputedStyle(it).fontSize),
  ).toBe(wanted);
  expect(await sideways(page)).toBe(false);
  await axe(page);
  await box(page, /Kitchen plug/)
    .first()
    .click();
  await main(page).click();
  await expect(question(page)).toBeVisible();
  expect(await sideways(page)).toBe(false);
  await axe(page);
});

test.describe("the real panel", () => {
  const STAND_IN = `
    window.sent = [];
    const states = { "binary_sensor.smoke": { entity_id: "binary_sensor.smoke", state: "off", attributes: { friendly_name: "Smoke", device_class: "smoke" }, last_changed: "2026-12-30T10:00:00Z", last_updated: "2026-12-30T10:00:00Z" } };
    const hass = {
      connected: true, language: "en", states, devices: {}, floors: {},
      entities: { "binary_sensor.smoke": { entity_id: "binary_sensor.smoke", area_id: "a", labels: [] } },
      areas: { a: { area_id: "a", name: "Room a" } },
      callService: () => Promise.resolve({}),
      callWS: async (message) => {
        if (!message.type.startsWith("snugboard/")) return;
        if (message.type.endsWith("/get")) return {
          version: 6, revisions: { house: 0, user: 0, safety: window.revision || 0 }, house: {}, user: {},
          safety: { expected: window.revision ? ["binary_sensor.smoke", "binary_sensor.gas"] : ["binary_sensor.smoke"] }, may_save_house: window.admin, problem: null,
        };
        window.sent.push(message);
        if (!message.weaker) throw { code: "needs_confirmation", message: "x", weaker: ["expected/binary_sensor.smoke"] };
        if (window.other) { window.other = false; window.revision = 5; throw { code: "conflict", message: "x" }; }
        return { version: 6, revision: 1, not_applied: [] };
      },
    };
    const panel = document.createElement("snugboard-panel");
    panel.hass = hass;
    panel.route = { prefix: "/snugboard", path: "" };
    panel.panel = { config: {} };
    document.querySelector("snugboard-panel").replaceWith(panel);
  `;
  async function openPanel(page: Page, admin: boolean) {
    await page.goto("/");
    await page.waitForFunction(() => customElements.get("snugboard-panel") !== undefined);
    await page.addScriptTag({ content: `window.admin = ${admin};${STAND_IN}` });
    await page.locator('.nav-item[data-page="security"]').click();
    await expect(security(page)).toContainText("Smoke");
  }

  test("only an administrator has the button", async ({ page }) => {
    await openPanel(page, false);
    await expect(opener(page)).toHaveCount(0);
  });

  test("the first save says nothing about less safe, and the second has the list", async ({
    page,
  }) => {
    await openPanel(page, true);
    await opener(page).click();
    await part(page, /^Must be there/).click();
    await box(page, /Smoke/).click();
    await main(page).click();
    await expect(question(page)).toBeVisible();
    await agree(page);
    await expect(bar(page)).toHaveCount(0);
    const save = { type: "snugboard/settings/save_safety", settings: {}, base_revision: 0 };
    expect(await page.evaluate(() => (window as never as { sent: unknown[] }).sent)).toEqual([
      save,
      { ...save, weaker: ["expected/binary_sensor.smoke"] },
    ]);
  });

  test("somebody else saved during the question: the focus is on the lists", async ({ page }) => {
    await openPanel(page, true);
    await page.evaluate(() => Object.assign(window, { other: true }));
    await opener(page).click();
    await part(page, /^Must be there/).click();
    await box(page, /Smoke/).click();
    await main(page).click();
    await expect(question(page)).toBeFocused();
    await agree(page);
    await expect(status(page)).toContainText("on top of that now");
    await expect(part(page, /^Ask first/)).toBeFocused();
    // What the other one added stays.
    await expect(box(page, /binary_sensor\.gas/)).toBeChecked();
    await expect(box(page, /Smoke/)).not.toBeChecked();
  });
});
