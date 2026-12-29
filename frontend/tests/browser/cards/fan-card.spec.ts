// The fan card in a real browser: what is sent for each control, controls only with the feature
// and a reported value, and the shared proofs.
import { expect, test } from "../fixtures.ts";
import { openCard } from "./card-page.ts";
import { reopen, sharedChecks } from "./new-cards.ts";

// speed 1, oscillate 2, turn off 16, turn on 32
const ALL = 1 | 2 | 16 | 32;
const ON = {
  id: "fan.vent",
  state: "on",
  name: "Bathroom vent",
  attributes: { supported_features: ALL, percentage: 60, oscillating: false },
} as const;

test("on and off send exactly turn_off and turn_on, and the card waits for Home Assistant", async ({
  page,
  baseURL,
}) => {
  const card = await openCard(page, baseURL, ON);
  await expect(card.surface.locator(".detail")).toHaveText("60%");
  await card.press("Turn off");
  await expect.poll(() => card.calls()).toEqual([{ entityId: "fan.vent", service: "turn_off" }]);
  await expect(card.surface).toContainText("On");
  await card.show({ ...ON, state: "off" });
  await expect(card.surface).toContainText("Off");
  await expect(card.surface.locator("input[type=range]")).toHaveCount(0);
  await card.press("Turn on");
  await expect
    .poll(async () => (await card.calls())[1])
    .toEqual({ entityId: "fan.vent", service: "turn_on" });
});

test("speed: the keyboard sends a whole percentage, once per change", async ({ page, baseURL }) => {
  const card = await openCard(page, baseURL, ON);
  const slider = card.surface.locator("input[type=range]");
  await expect(slider).toHaveAttribute("aria-valuetext", "60%");
  await expect(slider).toHaveAttribute("min", "1");
  await slider.focus();
  await page.keyboard.press("ArrowRight");
  await expect
    .poll(() => card.calls())
    .toEqual([{ entityId: "fan.vent", service: "set_percentage", data: { percentage: 61 } }]);
});

test("swing: pressed follows what is reported, and a tap sends the opposite", async ({
  page,
  baseURL,
}) => {
  const card = await openCard(page, baseURL, ON);
  const swing = card.button("Swing");
  await expect(swing).toHaveAttribute("aria-pressed", "false");
  await swing.click();
  await expect
    .poll(() => card.calls())
    .toEqual([{ entityId: "fan.vent", service: "oscillate", data: { oscillating: true } }]);
  await expect(swing).toHaveAttribute("aria-pressed", "false");
  await card.show({ ...ON, attributes: { ...ON.attributes, oscillating: true } });
  await expect(swing).toHaveAttribute("aria-pressed", "true");
});

test("a control that the device does not have, or does not report, is not there", async ({
  page,
  baseURL,
}) => {
  const bare = await openCard(page, baseURL, {
    ...ON,
    attributes: { supported_features: 16, percentage: 60, oscillating: true },
  });
  await expect(bare.button("Turn off")).toBeVisible();
  await expect(bare.button("Swing")).toHaveCount(0);
  await expect(bare.surface.locator("input[type=range]")).toHaveCount(0);
  for (const bad of ["60", 33.3, null, -1, 101, {}, true]) {
    const odd = await reopen(page, baseURL, {
      ...ON,
      attributes: { ...ON.attributes, percentage: bad },
    });
    await expect(odd.surface.locator("input[type=range]")).toHaveCount(0);
  }
  for (const bad of ["true", 1, null, {}]) {
    const odd = await reopen(page, baseURL, {
      ...ON,
      attributes: { ...ON.attributes, oscillating: bad },
    });
    await expect(odd.button("Swing")).toHaveCount(0);
  }
  const strange = await reopen(page, baseURL, {
    ...ON,
    attributes: { ...ON.attributes, supported_features: "51" },
  });
  await expect(strange.surface.locator("button.btn, input")).toHaveCount(0);
});

test("busy: a second tap does nothing, and a refusal has its own word", async ({
  page,
  baseURL,
}) => {
  const card = await openCard(page, baseURL, ON);
  await card.answer("hang");
  await card.press("Turn off");
  await expect(card.surface.getByRole("status")).toHaveText("Sending");
  await card.button("Swing").click({ force: true });
  expect(await card.calls()).toHaveLength(1);
  await card.release();
  await card.answer("rejected");
  await card.press("Swing");
  await expect(card.surface.getByRole("status")).toHaveText("Did not work");
});

test("the keyboard: Enter and Space press the button, and focus is visible", async ({
  page,
  baseURL,
}) => {
  const card = await openCard(page, baseURL, ON);
  await card.button("Turn off").focus();
  const outline = await card.button("Turn off").evaluate((el) => getComputedStyle(el).outlineStyle);
  expect(outline).not.toBe("none");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Space");
  await expect.poll(async () => (await card.calls()).length).toBe(2);
});

sharedChecks({
  label: "fan",
  spec: ON,
  control: "Turn off",
  notReported: ["ON", "standby"],
  axeStates: ["on", "off"],
  history: false,
  words: { en: "On", nl: "Aan" },
  neverWhenSilent: /\bOn\b|\bOff\b|60%/,
  tree: ['button "Turn off"', 'button "Swing"', "On"],
});
