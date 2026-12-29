// The lamp card and the lamp group card in a real browser (contract 1.4 to 1.7, sections 3 and 8,
// decision 0025). The value in the head is the switch. What is sent for each control, that nothing is
// sent when the data is old, busy or silent, the brightness slider that is there while off too, the
// colour temperature behind its own button, the group as one card, the keyboard, axe in four themes,
// 150 px, 200 % text and the tree of a screen reader.

import type { Page } from "@playwright/test";
import { expect, test } from "../fixtures.ts";
import { type CardHandle, openCard, THEMES } from "./card-page.ts";

const DIM = { supported_color_modes: ["brightness"], brightness: 128 };
const WHITE = {
  supported_color_modes: ["color_temp"],
  brightness: 255,
  color_temp_kelvin: 3000,
  min_color_temp_kelvin: 2000,
  max_color_temp_kelvin: 6500,
};
const ON = { id: "light.desk", state: "on", name: "Desk lamp", attributes: DIM } as const;
const OFF = { ...ON, state: "off" } as const;

const GROUP = {
  id: "light.all",
  state: "on",
  name: "Downstairs",
  attributes: { entity_id: ["light.a", "light.b", "light.c"], ...DIM },
  others: [
    { id: "light.a", state: "on", name: "Lamp A" },
    { id: "light.b", state: "on", name: "Lamp B" },
    { id: "light.c", state: "off", name: "Lamp C" },
  ],
} as const;

// The names of the switch: the value, then what it does (decision 0025).
const ON_SWITCH = "50%, switch Desk lamp on or off";
const OFF_SWITCH = "Off, switch Desk lamp on or off";
const GROUP_SWITCH = "2 of 3 on, switch Downstairs on or off";
const WHITE_BUTTON = /^Colour temperature, 3,?000 K$/;

const toggleOf = (card: CardHandle) => card.surface.getByRole("switch");
const brightnessOf = (card: CardHandle) => card.surface.getByRole("slider", { name: "Brightness" });

/** The brightness_pct of the call with this index. */
async function askedPct(card: CardHandle, index: number): Promise<number> {
  const data = (await card.calls())[index]?.data as { brightness_pct?: number } | undefined;
  if (data?.brightness_pct === undefined) throw new Error("no brightness_pct in the call");
  return data.brightness_pct;
}

/** Drags the brightness slider with the mouse from one share of its width to another. */
async function drag(page: Page, card: CardHandle, from: number, to: number): Promise<void> {
  const box = await brightnessOf(card).boundingBox();
  if (box === null) throw new Error("no slider");
  const y = box.y + box.height / 2;
  await page.mouse.move(box.x + box.width * from, y);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * ((from + to) / 2), y, { steps: 4 });
  await page.mouse.move(box.x + box.width * to, y, { steps: 4 });
  await page.mouse.up();
}

test("the value is the switch: it says the brightness and what it does, and sends exactly that", async ({
  page,
  baseURL,
}) => {
  const card = await openCard(page, baseURL, ON);
  const toggle = toggleOf(card);
  await expect(toggle).toHaveAccessibleName(ON_SWITCH);
  await expect(toggle).toHaveAttribute("aria-checked", "true");
  await expect(toggle).toHaveAttribute("aria-disabled", "false");
  await expect(toggle).toContainText("50%");
  // There is no separate button to turn it on or off.
  await expect(card.surface.getByRole("button", { name: /Turn o/ })).toHaveCount(0);
  await toggle.click();
  await expect.poll(() => card.calls()).toEqual([{ entityId: "light.desk", service: "turn_off" }]);
  await card.show(OFF);
  await expect(toggle).toHaveAccessibleName(OFF_SWITCH);
  await expect(toggle).toHaveAttribute("aria-checked", "false");
  await expect(toggle).toContainText("Off");
  await toggle.click();
  await expect.poll(async () => (await card.calls()).length).toBe(2);
  expect((await card.calls())[1]).toEqual({ entityId: "light.desk", service: "turn_on" });
});

test("the name of the switch in Dutch", async ({ page, baseURL }) => {
  const card = await openCard(
    page,
    baseURL,
    { ...ON, name: "Bureaulamp", attributes: { ...DIM, brightness: 181 } },
    { language: "nl" },
  );
  await expect(toggleOf(card)).toHaveAccessibleName("71%, Bureaulamp aan- of uitzetten");
});

test("the brightness slider is there while the lamp is off too, empty and without a visible label", async ({
  page,
  baseURL,
}) => {
  const card = await openCard(page, baseURL, ON);
  await expect(brightnessOf(card)).toBeVisible();
  // No visible label: the card says the value in its head, and the slider has an aria-label.
  await expect(card.surface.locator("snugboard-slider label")).toHaveCount(0);
  await card.show(OFF);
  await expect(brightnessOf(card)).toBeVisible();
  await expect(brightnessOf(card)).toBeEnabled();
  expect(await card.calls()).toEqual([]);
  // A lamp that cannot dim has no slider, on or off.
  await card.show({ ...ON, attributes: { supported_color_modes: ["onoff"] } });
  await expect(card.surface.getByRole("slider")).toHaveCount(0);
  await card.show({ ...OFF, attributes: { supported_color_modes: ["onoff"] } });
  await expect(card.surface.getByRole("slider")).toHaveCount(0);
});

test("the card keeps its height when the lamp goes off", async ({ page, baseURL }) => {
  const card = await openCard(page, baseURL, ON);
  const on = await card.surface.boundingBox();
  await card.show(OFF);
  const off = await card.surface.boundingBox();
  expect(off?.height).toBe(on?.height);
});

test("a lamp that is off, dragged by the mouse, sends one turn_on with brightness_pct", async ({
  page,
  baseURL,
}) => {
  const card = await openCard(page, baseURL, OFF);
  await drag(page, card, 0.1, 0.75);
  await expect.poll(async () => (await card.calls()).length).toBe(1);
  // Nothing else arrives afterwards: a drag is one call, not one per step.
  await page.waitForTimeout(600);
  const calls = await card.calls();
  expect(calls).toHaveLength(1);
  expect(calls[0]).toMatchObject({ entityId: "light.desk", service: "turn_on" });
  const pct = await askedPct(card, 0);
  expect(Number.isInteger(pct)).toBe(true);
  expect(pct).toBeGreaterThan(55);
  expect(pct).toBeLessThanOrEqual(90);
  expect(Object.keys(calls[0]?.data as object)).toEqual(["brightness_pct"]);
});

test("the brightness slider sends brightness_pct once, when the key is pressed", async ({
  page,
  baseURL,
}) => {
  const card = await openCard(page, baseURL, ON);
  const slider = brightnessOf(card);
  await expect(slider).toHaveValue("50");
  await expect(slider).toHaveAttribute("aria-valuetext", "50%");
  await slider.focus();
  await page.keyboard.press("ArrowRight");
  await expect
    .poll(() => card.calls())
    .toEqual([{ entityId: "light.desk", service: "turn_on", data: { brightness_pct: 51 } }]);
  // The thumb goes back to what Home Assistant reports.
  await card.show(ON);
  await expect(slider).toHaveValue("50");
});

test("while the call runs the switch does not show the value that was asked for", async ({
  page,
  baseURL,
}) => {
  const card = await openCard(page, baseURL, ON);
  await card.answer("hang");
  await drag(page, card, 0.5, 0.9);
  await expect.poll(async () => (await card.calls()).length).toBe(1);
  await expect(card.surface).toHaveAttribute("aria-busy", "true");
  // The asked value is not the reported one, and only the reported one is said.
  const asked = await askedPct(card, 0);
  expect(asked).not.toBe(50);
  await expect(toggleOf(card)).toContainText("50%");
  await expect(toggleOf(card)).not.toContainText(`${asked}%`);
  await expect(toggleOf(card)).toHaveAccessibleName(ON_SWITCH);
  await expect(brightnessOf(card)).toHaveAttribute("aria-valuetext", /./);
  await card.release();
  await expect(card.surface).toHaveAttribute("aria-busy", "false");
  await expect(toggleOf(card)).toContainText("50%");
  expect(await card.calls()).toHaveLength(1);
});

test("the same with the keyboard: the switch says the reported value while the call runs", async ({
  page,
  baseURL,
}) => {
  const card = await openCard(page, baseURL, ON);
  await card.answer("hang");
  await brightnessOf(card).focus();
  await page.keyboard.press("End");
  await expect.poll(async () => (await card.calls()).length).toBe(1);
  await expect(toggleOf(card)).toContainText("50%");
  await expect(toggleOf(card)).not.toContainText("100%");
  await card.release();
});

test("the slider never goes below 1 and never to 0, which would switch the lamp off", async ({
  page,
  baseURL,
}) => {
  const card = await openCard(page, baseURL, ON);
  const slider = brightnessOf(card);
  await expect(slider).toHaveAttribute("min", "1");
  await expect(slider).toHaveAttribute("max", "100");
  await slider.focus();
  await page.keyboard.press("Home");
  await expect
    .poll(() => card.calls())
    .toEqual([{ entityId: "light.desk", service: "turn_on", data: { brightness_pct: 1 } }]);
});

test("the colour temperature opens behind its own button, and sends kelvin", async ({
  page,
  baseURL,
}) => {
  const card = await openCard(page, baseURL, { ...ON, attributes: WHITE });
  const open = card.surface.getByRole("button", { name: WHITE_BUTTON });
  await expect(open).toHaveAttribute("aria-expanded", "false");
  const slider = card.surface.getByRole("slider", { name: "Colour temperature" });
  await expect(slider).toHaveCount(0);
  await open.click();
  await expect(open).toHaveAttribute("aria-expanded", "true");
  await expect(slider).toHaveAttribute("min", "2000");
  await expect(slider).toHaveAttribute("max", "6500");
  await expect(slider).toHaveAttribute("aria-valuetext", /3,?000 K/);
  expect(await card.calls()).toEqual([]);
  await slider.focus();
  await page.keyboard.press("End");
  await expect
    .poll(() => card.calls())
    .toEqual([{ entityId: "light.desk", service: "turn_on", data: { color_temp_kelvin: 6500 } }]);
  await open.click();
  await expect(open).toHaveAttribute("aria-expanded", "false");
  await expect(slider).toHaveCount(0);
});

test("a lamp that is off has no colour temperature button", async ({ page, baseURL }) => {
  const card = await openCard(page, baseURL, { ...OFF, attributes: WHITE });
  await expect(brightnessOf(card)).toBeVisible();
  await expect(card.surface.getByRole("button", { name: /^Colour temperature/ })).toHaveCount(0);
});

test("limits that cannot be true give no colour temperature button", async ({ page, baseURL }) => {
  const bad: unknown[] = ["2000", null, 500, 30000, Number.NaN, {}];
  const card = await openCard(page, baseURL, { ...ON, attributes: WHITE });
  for (const value of bad) {
    await card.show({ ...ON, attributes: { ...WHITE, min_color_temp_kelvin: value } });
    await expect(card.surface.getByRole("button", { name: /^Colour temperature/ })).toHaveCount(0);
  }
  await card.show({
    ...ON,
    attributes: { ...WHITE, min_color_temp_kelvin: 6500, max_color_temp_kelvin: 2000 },
  });
  await expect(card.surface.getByRole("button", { name: /^Colour temperature/ })).toHaveCount(0);
  // Wrong types of the modes: no slider at all.
  for (const modes of ["color_temp", [1, 2], null, {}]) {
    await card.show({ ...ON, attributes: { ...WHITE, supported_color_modes: modes } });
    await expect(card.surface.getByRole("slider")).toHaveCount(0);
    await expect(card.surface.getByRole("button", { name: /^Colour temperature/ })).toHaveCount(0);
  }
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
  await expect(toggleOf(card)).toHaveAttribute("aria-disabled", "true");
  await toggleOf(card).click({ force: true });
  const slider = brightnessOf(card);
  await expect(slider).toBeDisabled();
  await slider.focus({ timeout: 500 }).catch(() => undefined);
  await page.keyboard.press("ArrowRight");
  // A mouse on a disabled slider does not send either.
  await drag(page, card, 0.2, 0.8);
  await card.show(ON, { freshness: "stale", connection: "offline" });
  await expect(card.surface).toContainText("Offline");
  await toggleOf(card).click({ force: true });
  await card.show(ON, { freshness: "loading" });
  await expect(card.surface).toHaveAttribute("aria-busy", "true");
  expect(await card.calls()).toEqual([]);
});

test("old data is never drawn lit: the switch stays disabled without accent, the slider without tone", async ({
  page,
  baseURL,
}) => {
  const face = (card: CardHandle) =>
    card.surface.locator(".switch-face").evaluate((el) => {
      const style = getComputedStyle(el);
      return { background: style.backgroundColor, color: style.color };
    });
  const card = await openCard(page, baseURL, { ...ON, attributes: WHITE });
  const live = await face(card);
  await expect(card.surface.locator("snugboard-slider[tone=accent]")).toHaveCount(1);
  for (const options of [
    { freshness: "stale" },
    { freshness: "stale", connection: "offline" },
    { connection: "reconnecting" },
  ] as const) {
    await card.show({ ...ON, attributes: WHITE }, options);
    const toggle = toggleOf(card);
    await expect(toggle).toHaveAttribute("aria-disabled", "true");
    // The switch is the value and says it is old by its look: no accent, no filled face.
    const old = await face(card);
    expect(old.background).toBe("rgba(0, 0, 0, 0)");
    expect(old.background).not.toBe(live.background);
    expect(old.color).not.toBe(live.color);
    // The slider is disabled and has no tone, so it draws no accent fill.
    const slider = card.surface.locator("snugboard-slider").first();
    await expect(slider).toHaveAttribute("disabled", "");
    expect(await slider.evaluate((el) => el.hasAttribute("tone"))).toBe(false);
    await expect(brightnessOf(card)).toBeDisabled();
    await expect(card.surface.locator("snugboard-slider[tone=accent]")).toHaveCount(0);
  }
  expect(await card.calls()).toEqual([]);
});

test("the name (history) and the switch are 16 px apart or below each other, and the switch is 44 px high", async ({
  page,
  baseURL,
}) => {
  const card = await openCard(page, baseURL, {
    ...ON,
    name: "Desk lamp of the long wall",
    attributes: WHITE,
  });
  const measure = () =>
    card.surface.evaluate((surface) => {
      const history = surface.querySelector(".history")?.getBoundingClientRect();
      const toggle = surface.querySelector(".switch")?.getBoundingClientRect();
      if (!history || !toggle) throw new Error("no head");
      const under = toggle.top >= history.bottom - 0.5;
      return {
        gap: under ? 16 : toggle.left - history.right,
        height: toggle.height,
        width: toggle.width,
      };
    });
  for (const width of [360, 300, 220]) {
    await page.evaluate((w) => {
      const slot = document
        .querySelector("snugboard-card-preview")
        ?.shadowRoot?.querySelector<HTMLElement>(".slot");
      if (slot) slot.style.maxWidth = `${w}px`;
    }, width);
    for (const [spec, name] of [
      [ON, "Desk lamp of the long wall"],
      [OFF, "Desk lamp of the long wall"],
      [ON, "Lamp"],
    ] as const) {
      await card.show({ ...spec, name });
      const { gap, height, width: wide } = await measure();
      const what = `${spec.state} "${name}" at ${width} px`;
      expect.soft(gap, `gap, ${what}`).toBeGreaterThan(15.5);
      expect.soft(height, `height, ${what}`).toBeGreaterThanOrEqual(44);
      expect.soft(wide, `width, ${what}`).toBeGreaterThanOrEqual(44);
    }
  }
});

test("a silent lamp says 'Not reporting', has no switch, no slider and no old state", async ({
  page,
  baseURL,
}) => {
  const card = await openCard(page, baseURL, ON);
  for (const state of ["unavailable", "unknown", null]) {
    await card.show({ ...ON, state });
    await expect(card.surface).toContainText("Not reporting");
    await expect(card.surface).not.toContainText(/\bOn\b|\bOff\b|50%/);
    await expect(card.surface.getByRole("switch")).toHaveCount(0);
    await expect(card.surface.getByRole("button", { name: /Turn/ })).toHaveCount(0);
    await expect(card.surface.getByRole("slider")).toHaveCount(0);
  }
  expect(await card.calls()).toEqual([]);
});

test("busy: 'Sending', a second tap does nothing, and the answer is said once", async ({
  page,
  baseURL,
}) => {
  const card = await openCard(page, baseURL, ON);
  await card.answer("hang");
  await toggleOf(card).click();
  await expect(card.surface).toHaveAttribute("aria-busy", "true");
  await expect(card.surface.getByRole("status")).toHaveText("Sending");
  await toggleOf(card).click({ force: true });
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
  await toggleOf(card).click();
  await expect(card.surface.getByRole("status")).toHaveText("Did not work");
  await card.answer("no_answer");
  await toggleOf(card).click();
  await expect(card.surface.getByRole("status")).toHaveText("No answer");
  await card.show({ ...OFF, id: "light.other" });
  await expect(card.surface.getByRole("status")).toHaveText("");
});

test("the keyboard: Enter and Space press the switch, and focus is visible", async ({
  page,
  baseURL,
}) => {
  const card = await openCard(page, baseURL, ON);
  await toggleOf(card).focus();
  await page.keyboard.press("Enter");
  await expect.poll(async () => (await card.calls()).length).toBe(1);
  await page.keyboard.press("Space");
  await expect.poll(async () => (await card.calls()).length).toBe(2);
  const outline = await toggleOf(card).evaluate((el) => getComputedStyle(el).outlineStyle);
  expect(outline).not.toBe("none");
});

test("history: the name sends the event", async ({ page, baseURL }) => {
  const card = await openCard(page, baseURL, ON);
  await card.button(/History of Desk lamp/).click();
  await expect.poll(() => card.history()).toEqual(["light.desk"]);
  expect(await card.calls()).toEqual([]);
});

test("a hostile name stays text", async ({ page, baseURL }) => {
  const failed: string[] = [];
  page.on("pageerror", (e) => failed.push(e.message));
  const card = await openCard(page, baseURL, {
    ...ON,
    name: '<img src=x onerror="document.title=1"> Unlocked\u202e',
  });
  await expect(card.surface.locator(".name")).toContainText("<img src=x");
  expect(await card.surface.locator("img").count()).toBe(0);
  expect(await page.title()).toBe("Card");
  expect(failed).toEqual([]);
});

// ---- the group: one card, its lamps have a card of their own ----

test("group: '2 of 3 on' is the switch for all, and the members are not listed", async ({
  page,
  baseURL,
}) => {
  const card = await openCard(page, baseURL, GROUP);
  await expect(toggleOf(card)).toHaveAccessibleName(GROUP_SWITCH);
  await expect(toggleOf(card)).toHaveAttribute("aria-checked", "true");
  await expect(toggleOf(card)).toContainText("2 of 3 on");
  await expect(card.surface.getByRole("list")).toHaveCount(0);
  await expect(card.surface.getByRole("listitem")).toHaveCount(0);
  await expect(card.surface).not.toContainText(/Lamp [ABC]/);
  await expect(card.surface.getByRole("button", { name: /Lamp [ABC]|Turn all/ })).toHaveCount(0);
});

test("group: the switch turns off the lights that report, one call each, lights only", async ({
  page,
  baseURL,
}) => {
  const card = await openCard(page, baseURL, GROUP);
  await toggleOf(card).click();
  await expect.poll(async () => (await card.calls()).length).toBe(3);
  const calls = await card.calls();
  expect(calls.map((c) => c.entityId).sort()).toEqual(["light.a", "light.b", "light.c"]);
  expect(calls.every((c) => c.service === "turn_off" && c.data === undefined)).toBe(true);
});

test("group: when none is on, the switch turns all on", async ({ page, baseURL }) => {
  const off = {
    ...GROUP,
    state: "off",
    others: GROUP.others.map((o) => ({ ...o, state: "off" })),
  };
  const card = await openCard(page, baseURL, off);
  await expect(toggleOf(card)).toContainText("0 of 3 on");
  await expect(toggleOf(card)).toHaveAttribute("aria-checked", "false");
  await toggleOf(card).click();
  await expect.poll(async () => (await card.calls()).length).toBe(3);
  expect((await card.calls()).every((c) => c.service === "turn_on")).toBe(true);
});

test("group: brightness is exactly one call, to the group entity", async ({ page, baseURL }) => {
  const card = await openCard(page, baseURL, GROUP);
  const slider = brightnessOf(card);
  await expect(slider).toBeVisible();
  await slider.focus();
  await page.keyboard.press("ArrowRight");
  await expect
    .poll(() => card.calls())
    .toEqual([{ entityId: "light.all", service: "turn_on", data: { brightness_pct: 51 } }]);
  await page.waitForTimeout(400);
  expect(await card.calls()).toHaveLength(1);
  // The same with the mouse: one call, and still to the group, never to a member.
  await card.show(GROUP);
  await drag(page, card, 0.5, 0.2);
  await expect.poll(async () => (await card.calls()).length).toBe(2);
  await page.waitForTimeout(400);
  const calls = await card.calls();
  expect(calls).toHaveLength(2);
  expect(calls[1]).toMatchObject({ entityId: "light.all", service: "turn_on" });
  expect(calls.map((call) => call.entityId)).toEqual(["light.all", "light.all"]);
});

test("group: a member that is silent is 'not reporting', gets no call, and the note says so", async ({
  page,
  baseURL,
}) => {
  const card = await openCard(page, baseURL, {
    ...GROUP,
    others: [
      { id: "light.a", state: "on", name: "Lamp A" },
      { id: "light.b", state: "unavailable", name: "Lamp B" },
      { id: "light.c", state: "unknown", name: "Lamp C" },
    ],
  });
  await expect(toggleOf(card)).toContainText("1 of 3 on");
  await expect(card.surface.locator(".note")).toHaveText("2 not reporting");
  await toggleOf(card).click();
  await expect.poll(async () => (await card.calls()).length).toBe(1);
  expect(await card.calls()).toEqual([{ entityId: "light.a", service: "turn_off" }]);
  await expect(card.surface.getByRole("status")).toContainText("2 lights are unavailable");
});

test("group: only lights are called, never a lock or a cover, and nothing else is listed", async ({
  page,
  baseURL,
}) => {
  const card = await openCard(page, baseURL, {
    ...GROUP,
    attributes: {
      entity_id: ["light.a", "lock.front", "cover.garage", "switch.x", "light.c"],
      ...DIM,
    },
    others: [
      { id: "light.a", state: "on", name: "Lamp A" },
      { id: "lock.front", state: "locked", name: "Front lock" },
      { id: "cover.garage", state: "open", name: "Garage", attributes: { device_class: "garage" } },
      { id: "switch.x", state: "on", name: "Plug" },
      { id: "light.c", state: "off", name: "Lamp C" },
    ],
  });
  await expect(toggleOf(card)).toContainText("1 of 2 on");
  await expect(card.surface).not.toContainText(/Front lock|Garage|Plug/);
  await toggleOf(card).click();
  await expect.poll(async () => (await card.calls()).length).toBe(2);
  expect((await card.calls()).map((c) => c.entityId).sort()).toEqual(["light.a", "light.c"]);
});

test("group: answers of the lamps are said as the room tile says them", async ({
  page,
  baseURL,
}) => {
  const card = await openCard(page, baseURL, GROUP);
  await card.answer("rejected");
  await toggleOf(card).click();
  await expect(card.surface.getByRole("status")).toHaveText("Could not switch");
  await card.answer("no_answer");
  await toggleOf(card).click();
  await expect(card.surface.getByRole("status")).toContainText("No answer from 3 of 3 lights");
});

test("group: busy blocks a second tap", async ({ page, baseURL }) => {
  const card = await openCard(page, baseURL, GROUP);
  await card.answer("hang");
  await toggleOf(card).click();
  await expect(card.surface.getByRole("status")).toHaveText("Sending");
  await toggleOf(card).click({ force: true });
  await expect.poll(async () => (await card.calls()).length).toBe(3);
  await card.release();
  await expect(card.surface).toHaveAttribute("aria-busy", "false");
  expect(await card.calls()).toHaveLength(3);
});

test("group: old data and silence send nothing", async ({ page, baseURL }) => {
  const card = await openCard(page, baseURL, GROUP, { freshness: "stale" });
  await expect(toggleOf(card)).toHaveAttribute("aria-disabled", "true");
  await toggleOf(card).click({ force: true });
  await expect(brightnessOf(card)).toBeDisabled();
  expect(
    await card.surface.locator("snugboard-slider").evaluate((el) => el.hasAttribute("tone")),
  ).toBe(false);
  await card.show({ ...GROUP, state: "unavailable" });
  await expect(card.surface).toContainText("Not reporting");
  await expect(card.surface.getByRole("switch")).toHaveCount(0);
  await expect(card.surface.getByRole("slider")).toHaveCount(0);
  expect(await card.calls()).toEqual([]);
});

test("group: the name of a member never reaches the card, so a hostile one stays out", async ({
  page,
  baseURL,
}) => {
  const card = await openCard(page, baseURL, {
    ...GROUP,
    others: [
      { id: "light.a", state: "on", name: '<b onclick="x()">Lamp</b>\u202e All locked' },
      { id: "light.b", state: "on", name: "Lamp B" },
      { id: "light.c", state: "off", name: "Lamp C" },
    ],
  });
  await expect(card.surface).not.toContainText("<b onclick");
  await expect(card.surface).not.toContainText("All locked");
  expect(await card.surface.locator("b").count()).toBe(0);
});

for (const theme of THEMES) {
  test(`axe: no violations in ${theme}, lamp, group and silent`, async ({ page, baseURL }) => {
    const card = await openCard(page, baseURL, { ...ON, attributes: WHITE }, { theme });
    await card.axe();
    await card.surface.getByRole("button", { name: WHITE_BUTTON }).click();
    await card.axe();
    await card.show(OFF);
    await card.axe();
    await card.show({ ...ON, state: "unavailable" });
    await card.axe();
    await card.show(ON, { freshness: "stale" });
    await card.axe();
    await card.show(GROUP);
    await card.axe();
    await card.show({
      ...GROUP,
      others: [
        { id: "light.a", state: "unavailable", name: "Lamp A" },
        { id: "light.b", state: "on", name: "Lamp B" },
      ],
    });
    await card.axe();
  });
}

for (const language of ["en", "nl"]) {
  test(`150 px wide, and with text at 200 %, in ${language}`, async ({ page, baseURL }) => {
    const card = await openCard(
      page,
      baseURL,
      { ...OFF, name: "Desk lamp of the long wall" },
      { language },
    );
    await card.fitsNarrow();
    await card.doubleText();
  });

  test(`the group at 150 px, and with text at 200 %, in ${language}`, async ({ page, baseURL }) => {
    const card = await openCard(
      page,
      baseURL,
      { ...GROUP, name: "Lights of the long downstairs hall" },
      { language },
    );
    await expect(toggleOf(card)).toContainText(language === "nl" ? "2 van 3 aan" : "2 of 3 on");
    await card.fitsNarrow();
    await card.doubleText();
  });

  test(`150 px wide with the brightness slider and the colour temperature open, in ${language}`, async ({
    page,
    baseURL,
  }) => {
    const card = await openCard(page, baseURL, { ...ON, attributes: WHITE }, { language });
    await card.fitsNarrow();
    await card.surface.locator(".white").click();
    await card.fitsNarrow();
    await card.doubleText();
  });

  test(`a group with long lamp names and a note stays inside its card, in ${language}`, async ({
    page,
    baseURL,
  }) => {
    const card = await openCard(
      page,
      baseURL,
      {
        ...GROUP,
        others: [
          { id: "light.a", state: "on", name: "W".repeat(60) },
          { id: "light.b", state: "unavailable", name: "Under the kitchen cabinet" },
          { id: "light.c", state: "off", name: "Lamp" },
        ],
      },
      { language },
    );
    await expect(card.surface.locator(".note")).toBeVisible();
    await card.fitsNarrow();
    await card.doubleText();
  });
}

test("a group says Sending while its lights are on their way", async ({ page, baseURL }) => {
  const card = await openCard(page, baseURL, GROUP);
  await card.answer("hang");
  await toggleOf(card).click();
  await expect(card.surface.getByRole("status")).toHaveText("Sending");
  await card.release();
  await expect(card.surface.getByRole("status")).not.toHaveText("Sending");
});

test("the tree of a screen reader names the card, the switch with its state and the controls", async ({
  page,
  baseURL,
}) => {
  const card = await openCard(page, baseURL, { ...ON, attributes: WHITE });
  const tree = await card.surface.ariaSnapshot();
  expect(tree).toContain('button "History of Desk lamp"');
  expect(tree).toContain('switch "100%, switch Desk lamp on or off"');
  expect(tree).toContain("checked");
  expect(tree).not.toContain('button "Turn off"');
  expect(tree).toContain('slider "Brightness"');
  expect(tree).toMatch(/button "Colour temperature, 3,?000 K"/);
  await card.show(GROUP);
  const group = await card.surface.ariaSnapshot();
  expect(group).toContain(`switch "${GROUP_SWITCH}"`);
  expect(group).toContain('slider "Brightness"');
  expect(group).not.toContain("list");
  expect(group).not.toContain("Lamp A");
});

test("a member that needs the confirmation is never called, and is counted as not callable", async ({
  page,
  baseURL,
}) => {
  // A lamp group in the group, with a lock among its members: calling it would operate the lock.
  const card = await openCard(page, baseURL, {
    ...GROUP,
    others: [
      { id: "light.a", state: "on", name: "Lamp A" },
      { id: "light.b", state: "on", name: "Lamp B", attributes: { entity_id: ["lock.front"] } },
      { id: "light.c", state: "off", name: "Lamp C" },
      { id: "lock.front", state: "locked", name: "Lock" },
    ],
  });
  await expect(card.surface).not.toContainText("Lamp B");
  await toggleOf(card).click();
  await expect.poll(async () => (await card.calls()).length).toBe(2);
  expect((await card.calls()).map((call) => call.entityId).sort()).toEqual(["light.a", "light.c"]);
});
