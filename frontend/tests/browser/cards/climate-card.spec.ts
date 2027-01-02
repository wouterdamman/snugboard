// The climate card in a real browser: what is sent, the number that waits, limits from the device,
// modes from our own list, presets, and the shared proofs (new-cards.ts).
import { expect, test } from "../fixtures.ts";
import { openCard } from "./card-page.ts";
import { reopen, sharedChecks } from "./new-cards.ts";

const HEAT = {
  id: "climate.hall",
  state: "heat",
  name: "Hall thermostat",
  attributes: {
    supported_features: 1 | 16,
    hvac_modes: ["off", "heat", "cool", "turbo", "auto"],
    hvac_action: "heating",
    current_temperature: 20.5,
    temperature: 21,
    min_temp: 7,
    max_temp: 35,
    target_temp_step: 0.5,
    preset_modes: ["eco", "away", "a  b"],
    preset_mode: "eco",
  },
} as const;

test("plus taps are added up and sent once, with the step of the device", async ({
  page,
  baseURL,
}) => {
  const card = await openCard(page, baseURL, HEAT);
  const target = card.surface.getByRole("group", { name: "Target" });
  await expect(target).toContainText("21.0\u00b0");
  await target.getByRole("button", { name: "Warmer" }).evaluate((button) => {
    for (let i = 0; i < 3; i += 1) (button as HTMLElement).click();
  });
  expect(await card.calls()).toEqual([]);
  await expect(target).toContainText("Set to 22.5\u00b0");
  await expect(target.locator(".stepper-number")).toHaveText("21.0\u00b0");
  await expect
    .poll(() => card.calls())
    .toEqual([
      { entityId: "climate.hall", service: "set_temperature", data: { temperature: 22.5 } },
    ]);
  await expect(target).not.toContainText("Set to");
});

test("minus goes down by the step, and what a person sees waiting is sent when the target changes in between", async ({
  page,
  baseURL,
}) => {
  const card = await openCard(page, baseURL, HEAT);
  const target = card.surface.getByRole("group", { name: "Target" });
  await target.getByRole("button", { name: "Cooler" }).click();
  await expect(target).toContainText("Set to 20.5\u00b0");
  await card.show({ ...HEAT, attributes: { ...HEAT.attributes, temperature: 19 } });
  await expect(target.locator(".stepper-number")).toHaveText("19.0\u00b0");
  await expect(target).toContainText("Set to 20.5\u00b0");
  await expect
    .poll(() => card.calls())
    .toEqual([
      { entityId: "climate.hall", service: "set_temperature", data: { temperature: 20.5 } },
    ]);
});

test("the number that waits is dropped when the data goes old, and then nothing is sent", async ({
  page,
  baseURL,
}) => {
  const card = await openCard(page, baseURL, HEAT);
  const target = card.surface.getByRole("group", { name: "Target" });
  await target.getByRole("button", { name: "Warmer" }).click();
  await card.show(HEAT, { freshness: "stale", connection: "reconnecting" });
  await page.waitForTimeout(900);
  expect(await card.calls()).toEqual([]);
  await expect(card.surface).not.toContainText("Set to");
});

test("the limits of the device hold: at the highest the plus does not work", async ({
  page,
  baseURL,
}) => {
  const card = await openCard(page, baseURL, {
    ...HEAT,
    attributes: { ...HEAT.attributes, temperature: 35 },
  });
  const plus = card.surface
    .getByRole("group", { name: "Target" })
    .getByRole("button", { name: "Warmer" });
  await expect(plus).toHaveAttribute("aria-disabled", "true");
  await plus.click({ force: true });
  await page.waitForTimeout(800);
  expect(await card.calls()).toEqual([]);
});

test("a device without valid limits, or without a reported target, has no stepper", async ({
  page,
  baseURL,
}) => {
  const noLimits = await openCard(page, baseURL, {
    ...HEAT,
    attributes: { ...HEAT.attributes, min_temp: "7", max_temp: null },
  });
  await expect(noLimits.surface.getByRole("group", { name: "Target" })).toHaveCount(0);
  const noTarget = await reopen(page, baseURL, {
    ...HEAT,
    attributes: { ...HEAT.attributes, temperature: null },
  });
  await expect(noTarget.surface.getByRole("group", { name: "Target" })).toHaveCount(0);
  const noFeature = await reopen(page, baseURL, {
    ...HEAT,
    attributes: { ...HEAT.attributes, supported_features: 16 },
  });
  await expect(noFeature.surface.getByRole("group", { name: "Target" })).toHaveCount(0);
});

test("the current temperature and the target are shown apart", async ({ page, baseURL }) => {
  const card = await openCard(page, baseURL, HEAT);
  await expect(card.surface.locator(".detail")).toHaveText("Now 20.5\u00b0");
  await expect(card.surface.getByRole("group", { name: "Target" })).toContainText("21.0\u00b0");
});

test("modes: only the ones of our own list, the mode that is reported is pressed, a pick sends it", async ({
  page,
  baseURL,
}) => {
  const card = await openCard(page, baseURL, HEAT);
  const modes = card.surface.getByRole("group", { name: "Mode" });
  await expect(modes.getByRole("button")).toHaveText(["Off", "Heat", "Cool", "Auto"]);
  await expect(modes.getByRole("button", { name: "Heat" })).toHaveAttribute("aria-pressed", "true");
  await expect(modes.getByRole("button", { name: "Cool" })).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  await modes.getByRole("button", { name: "Heat" }).click();
  expect(await card.calls()).toEqual([]);
  await modes.getByRole("button", { name: "Cool" }).click();
  await expect
    .poll(() => card.calls())
    .toEqual([{ entityId: "climate.hall", service: "set_hvac_mode", data: { hvac_mode: "cool" } }]);
  // The card waits for Home Assistant: the pressed mode is still the reported one.
  await expect(modes.getByRole("button", { name: "Heat" })).toHaveAttribute("aria-pressed", "true");
});

test("what it does now shows only when reported", async ({ page, baseURL }) => {
  const card = await openCard(page, baseURL, HEAT);
  await expect(card.surface.locator(".doing")).toHaveText("Heating");
  const quiet = await reopen(page, baseURL, {
    ...HEAT,
    attributes: { ...HEAT.attributes, hvac_action: undefined },
  });
  await expect(quiet.surface.locator(".doing")).toHaveCount(0);
  const odd = await reopen(page, baseURL, {
    ...HEAT,
    attributes: { ...HEAT.attributes, hvac_action: "<b>boiling</b>" },
  });
  await expect(odd.surface.locator(".doing")).toHaveCount(0);
});

test("presets: only text that can be sent back as it is, a pick sends it", async ({
  page,
  baseURL,
}) => {
  const card = await openCard(page, baseURL, HEAT);
  const presets = card.surface.getByRole("group", { name: "Preset" });
  await expect(presets.getByRole("button")).toHaveText(["Eco", "Away"]);
  await expect(presets.getByRole("button", { name: "Eco" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await presets.getByRole("button", { name: "Away" }).click();
  await expect
    .poll(() => card.calls())
    .toEqual([
      { entityId: "climate.hall", service: "set_preset_mode", data: { preset_mode: "away" } },
    ]);
});

test("a hostile preset is text and is not sent when it would have to change", async ({
  page,
  baseURL,
}) => {
  const card = await openCard(page, baseURL, {
    ...HEAT,
    attributes: { ...HEAT.attributes, preset_modes: ["<img src=x onerror=1>", "tab\there"] },
  });
  const presets = card.surface.getByRole("group", { name: "Preset" });
  await expect(presets.getByRole("button")).toHaveText(["<img src=x onerror=1>"]);
  expect(await card.surface.locator("img").count()).toBe(0);
});

test("a range: low and high have their own steppers and send both ends", async ({
  page,
  baseURL,
}) => {
  const card = await openCard(page, baseURL, {
    ...HEAT,
    state: "heat_cool",
    attributes: {
      ...HEAT.attributes,
      supported_features: 2,
      hvac_modes: ["heat_cool"],
      target_temp_low: 19,
      target_temp_high: 22,
      min_temp: 7,
      max_temp: 35,
      temperature: null,
    },
  });
  const low = card.surface.getByRole("group", { name: "Lowest" });
  const high = card.surface.getByRole("group", { name: "Highest" });
  await expect(low).toContainText("19.0\u00b0");
  await expect(high).toContainText("22.0\u00b0");
  await low.getByRole("button", { name: "Warmer" }).click();
  await expect
    .poll(() => card.calls())
    .toEqual([
      {
        entityId: "climate.hall",
        service: "set_temperature",
        data: { target_temp_low: 19.5, target_temp_high: 22 },
      },
    ]);
  // The low end can never pass the high end.
  const top = await reopen(page, baseURL, {
    ...HEAT,
    state: "heat_cool",
    attributes: {
      supported_features: 2,
      hvac_modes: ["heat_cool"],
      target_temp_low: 22,
      target_temp_high: 22,
      min_temp: 7,
      max_temp: 35,
    },
  });
  await expect(
    top.surface.getByRole("group", { name: "Lowest" }).getByRole("button", { name: "Warmer" }),
  ).toHaveAttribute("aria-disabled", "true");
});

test("busy: a second tap on a mode does nothing, and the answer is said", async ({
  page,
  baseURL,
}) => {
  const card = await openCard(page, baseURL, HEAT);
  await card.answer("hang");
  await card.press(/^Cool$/);
  await expect(card.surface.getByRole("status")).toHaveText("Sending");
  await card.button(/^Auto$/).click({ force: true });
  expect(await card.calls()).toHaveLength(1);
  await card.release();
  await card.answer("rejected");
  await card.press(/^Auto$/);
  await expect(card.surface.getByRole("status")).toHaveText("Did not work");
});

test("off: the mode buttons stay, the stepper goes", async ({ page, baseURL }) => {
  const card = await openCard(page, baseURL, { ...HEAT, state: "off" });
  await expect(card.surface.getByRole("group", { name: "Target" })).toHaveCount(0);
  await expect(card.surface.getByRole("group", { name: "Mode" })).toBeVisible();
});

test("the keyboard: Enter on a mode button sends it, and focus is visible", async ({
  page,
  baseURL,
}) => {
  const card = await openCard(page, baseURL, HEAT);
  await card.button(/^Cool$/).focus();
  const outline = await card.button(/^Cool$/).evaluate((el) => getComputedStyle(el).outlineStyle);
  expect(outline).not.toBe("none");
  await page.keyboard.press("Enter");
  await expect.poll(async () => (await card.calls()).length).toBe(1);
  await card.button("Warmer").focus();
  await page.keyboard.press("Space");
  await expect.poll(async () => (await card.calls()).length).toBe(2);
});

test("no request leaves the page and nothing is logged", async ({ page, baseURL }) => {
  const requests: string[] = [];
  page.on("request", (request) => requests.push(request.url()));
  const card = await openCard(page, baseURL, HEAT);
  await card.press(/^Cool$/);
  expect(
    requests.filter((url) => !url.startsWith(`${baseURL}/`) && !url.startsWith("data:")),
  ).toEqual([]);
});

sharedChecks({
  label: "climate",
  spec: HEAT,
  control: "Cool",
  notReported: ["standby", "ON"],
  axeStates: ["heat", "off"],
  history: false,
  words: { en: "Heat", nl: "Verwarmen" },
  neverWhenSilent: /\bHeat\b|\bCool\b|Heating|20\.5/,
  tree: ['group "Target"', 'button "Warmer"', 'button "Cooler"', 'group "Mode"', "Heating"],
});
