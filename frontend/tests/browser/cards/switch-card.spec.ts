// The switch card, and with it the shared card, in a real browser (docs/contracts/1.4-1.7-cards.md,
// sections 2 and 8). Later card specs copy this shape: one item, what is sent, old and silent
// data, busy, messages, keyboard, history, axe in four themes, 150 px and 200 % text.
import { expect, test } from "../fixtures.ts";
import { openCard, THEMES } from "./card-page.ts";

const ON = { id: "switch.plug", state: "on", name: "Kitchen plug" } as const;
const OFF = { id: "switch.plug", state: "off", name: "Kitchen plug" } as const;

// The value in the head is the switch: its name is the value and what it does (decision 0025).
const ON_SWITCH = "On, switch Kitchen plug on or off";
const OFF_SWITCH = "Off, switch Kitchen plug on or off";

test("the value is the switch: it says its state and what it does, and sends exactly that", async ({
  page,
  baseURL,
}) => {
  const card = await openCard(page, baseURL, ON);
  const toggle = card.surface.getByRole("switch", { name: ON_SWITCH });
  await expect(toggle).toHaveAttribute("aria-checked", "true");
  await expect(toggle).toHaveAttribute("aria-disabled", "false");
  await expect(toggle).toContainText("On");
  // No separate button to turn it on or off.
  await expect(card.surface.getByRole("button", { name: /Turn o/ })).toHaveCount(0);
  await toggle.click();
  await expect.poll(() => card.calls()).toEqual([{ entityId: "switch.plug", service: "turn_off" }]);
  await card.show(OFF);
  const off = card.surface.getByRole("switch", { name: OFF_SWITCH });
  await expect(off).toHaveAttribute("aria-checked", "false");
  await off.click();
  await expect.poll(async () => (await card.calls()).length).toBe(2);
  expect((await card.calls())[1]).toEqual({ entityId: "switch.plug", service: "turn_on" });
});

test("the card never draws the state that it expects: it waits for Home Assistant", async ({
  page,
  baseURL,
}) => {
  const card = await openCard(page, baseURL, ON);
  await card.surface.getByRole("switch", { name: ON_SWITCH }).click();
  await expect.poll(async () => (await card.calls()).length).toBe(1);
  await expect(card.surface.getByRole("switch")).toHaveAttribute("aria-checked", "true");
  await expect(card.surface).toContainText("On");
  await expect(card.surface).not.toContainText("Off");
  await card.show(OFF);
  await expect(card.surface).toContainText("Off");
});

test("old data, no connection and loading: nothing can be pressed and nothing is sent", async ({
  page,
  baseURL,
}) => {
  const card = await openCard(page, baseURL, ON, {
    freshness: "stale",
    connection: "reconnecting",
  });
  await expect(card.surface).toContainText("Old data");
  const toggle = card.surface.getByRole("switch");
  await expect(toggle).toHaveAttribute("aria-disabled", "true");
  await toggle.click({ force: true });
  await card.show(ON, { freshness: "stale", connection: "offline" });
  await expect(card.surface).toContainText("Offline");
  await expect(toggle).toHaveAttribute("aria-disabled", "true");
  await toggle.click({ force: true });
  await card.show(ON, { freshness: "loading" });
  await expect(card.surface).toHaveAttribute("aria-busy", "true");
  expect(await card.calls()).toEqual([]);
});

test("the switch is at least 64 px wide, whatever its word, so that a finger finds it", async ({
  page,
  baseURL,
}) => {
  for (const spec of [ON, OFF]) {
    const card = await openCard(page, baseURL, spec);
    const toggle = card.surface.getByRole("switch");
    // Without its word, so that the font of this machine does not decide the width.
    await toggle.locator(".switch-face > span").evaluate((el) => {
      el.textContent = "";
    });
    const box = await toggle.boundingBox();
    expect(box?.width).toBeGreaterThanOrEqual(64);
    expect(box?.height).toBeGreaterThanOrEqual(44);
    await page.unroute(`${baseURL}/__card/preview.html`);
  }
});

test("a silent switch says 'Not reporting', shows no switch and no old state", async ({
  page,
  baseURL,
}) => {
  for (const state of ["unavailable", "unknown", null]) {
    const card = await openCard(page, baseURL, { ...ON, state });
    await expect(card.surface).toContainText("Not reporting");
    await expect(card.surface).not.toContainText(/\bOn\b|\bOff\b/);
    await expect(card.surface.getByRole("switch")).toHaveCount(0);
    await expect(card.surface.getByRole("button", { name: /Turn/ })).toHaveCount(0);
    await page.unroute(`${baseURL}/__card/preview.html`);
  }
});

test("busy: 'Sending', a second tap does nothing, and the answer is said once", async ({
  page,
  baseURL,
}) => {
  const card = await openCard(page, baseURL, ON);
  await card.answer("hang");
  await card.surface.getByRole("switch").click();
  await expect(card.surface).toHaveAttribute("aria-busy", "true");
  await expect(card.surface.getByRole("status")).toHaveText("Sending");
  await card.surface.getByRole("switch").click({ force: true });
  expect(await card.calls()).toHaveLength(1);
  await card.release();
  await expect(card.surface).toHaveAttribute("aria-busy", "false");
  await expect(card.surface.getByRole("status")).toHaveText("");
});

test("a refused call and a call without an answer have their own words", async ({
  page,
  baseURL,
}) => {
  const card = await openCard(page, baseURL, ON);
  await card.answer("rejected");
  await card.surface.getByRole("switch").click();
  await expect(card.surface.getByRole("status")).toHaveText("Did not work");
  await card.answer("no_answer");
  await card.surface.getByRole("switch").click();
  await expect(card.surface.getByRole("status")).toHaveText("No answer");
  // Another item: the old message goes away.
  await card.show({ ...OFF, id: "switch.other" });
  await expect(card.surface.getByRole("status")).toHaveText("");
});

test("the keyboard: Enter and Space press the switch, and focus is visible", async ({
  page,
  baseURL,
}) => {
  const card = await openCard(page, baseURL, ON);
  const toggle = card.surface.getByRole("switch");
  await toggle.focus();
  await page.keyboard.press("Enter");
  await expect.poll(async () => (await card.calls()).length).toBe(1);
  await page.keyboard.press("Space");
  await expect.poll(async () => (await card.calls()).length).toBe(2);
  const outline = await toggle.evaluate((el) => getComputedStyle(el).outlineStyle);
  expect(outline).not.toBe("none");
});

test("history: the button sends the event, a hold on the head does the same and nothing else", async ({
  page,
  baseURL,
}) => {
  const card = await openCard(page, baseURL, ON);
  await card.button(/History of Kitchen plug/).click();
  await expect.poll(() => card.history()).toEqual(["switch.plug"]);
  const head = card.surface.locator(".name");
  const box = await head.boundingBox();
  if (!box) throw new Error("no head");
  await page.mouse.move(box.x + 4, box.y + 4);
  await page.mouse.down();
  await page.waitForTimeout(700);
  await page.mouse.up();
  await expect.poll(() => card.history()).toEqual(["switch.plug", "switch.plug"]);
  expect(await card.calls()).toEqual([]);
});

test("a hostile name stays text", async ({ page, baseURL }) => {
  const failed: string[] = [];
  page.on("pageerror", (e) => failed.push(e.message));
  const card = await openCard(page, baseURL, {
    ...ON,
    name: '<img src=x onerror="document.title=1"> Locked\u202e',
  });
  await expect(card.surface.locator(".name")).toContainText("<img src=x");
  expect(await card.surface.locator("img").count()).toBe(0);
  expect(await page.title()).toBe("Card");
  expect(failed).toEqual([]);
});

// Changed: the age is no longer on a switch card (the rule of cards/base/age.ts); the history shows it.
test("a switch that changed days ago shows no age on the card", async ({ page, baseURL }) => {
  const card = await openCard(page, baseURL, { ...ON, changedAgo: 3 * 24 * 3600 * 1000 });
  await expect(card.surface).not.toContainText("Last changed");
});

for (const theme of THEMES) {
  for (const state of ["on", "off", "unavailable"]) {
    test(`axe: no violations in ${theme}, state ${state}`, async ({ page, baseURL }) => {
      const card = await openCard(page, baseURL, { ...ON, state }, { theme });
      await card.axe();
    });
  }
}

for (const language of ["en", "nl"]) {
  test(`150 px wide, and with text at 200 %, in ${language}`, async ({ page, baseURL }) => {
    const card = await openCard(
      page,
      baseURL,
      { ...ON, name: "Kitchen plug of the long wall" },
      { language },
    );
    await card.fitsNarrow();
    await card.doubleText();
    await expect(card.surface).toContainText(language === "nl" ? "Aan" : "On");
    await expect(card.surface.getByRole("switch")).toHaveAccessibleName(
      language === "nl"
        ? "Aan, Kitchen plug of the long wall aan- of uitzetten"
        : "On, switch Kitchen plug of the long wall on or off",
    );
  });
}

test("the tree of a screen reader names the card, and the switch with its state", async ({
  page,
  baseURL,
}) => {
  const card = await openCard(page, baseURL, ON);
  const tree = await card.surface.ariaSnapshot();
  expect(tree).toContain('button "History of Kitchen plug"');
  expect(tree).toContain(`switch "${ON_SWITCH}"`);
  expect(tree).toContain("checked");
  expect(tree).not.toContain('button "Turn off"');
  expect(tree).toContain("Kitchen plug");
  await card.show(OFF);
  expect(await card.surface.ariaSnapshot()).toContain(`switch "${OFF_SWITCH}"`);
});
