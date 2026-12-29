// The detector card (smoke, CO, gas, heat, leak) in a real browser: display only, "Clear" only
// when live and reporting, "Detected" as an alarm, and a silent detector that is never fine.
import { expect, test } from "../fixtures.ts";
import { openCard } from "./card-page.ts";
import { reopen, sharedChecks } from "./new-cards.ts";

const SMOKE = {
  id: "binary_sensor.hall_smoke",
  state: "off",
  name: "Hall smoke alarm",
  attributes: { device_class: "smoke" },
} as const;
const CLASSES = [
  ["smoke", "binary_sensor.hall_smoke"],
  ["carbon_monoxide", "binary_sensor.hall_co"],
  ["gas", "binary_sensor.hall_gas"],
  ["heat", "binary_sensor.hall_heat"],
  ["moisture", "binary_sensor.hall_leak"],
] as const;

test("every kind: off is 'Clear', on is 'Detected' as an alarm with another icon", async ({
  page,
  baseURL,
}) => {
  for (const [deviceClass, id] of CLASSES) {
    const spec = { id, state: "off", name: "Sensor", attributes: { device_class: deviceClass } };
    const card = await reopen(page, baseURL, spec);
    await expect(card.surface.locator(".pill")).toHaveText("Clear");
    await expect(card.surface).toHaveAttribute("data-tone", "idle");
    const clearIcon = await card.surface.locator(".pill path").getAttribute("d");
    await card.show({ ...spec, state: "on" });
    await expect(card.surface.locator(".pill")).toHaveText("Detected");
    await expect(card.surface).toHaveAttribute("data-tone", "alarm");
    expect(await card.surface.locator(".pill path").getAttribute("d")).not.toBe(clearIcon);
  }
});

test("a silent smoke detector is never Clear: 'Not reporting', attention, no old state", async ({
  page,
  baseURL,
}) => {
  for (const state of ["unavailable", "unknown", "standby", "ON", "clear", ""]) {
    const card = await reopen(page, baseURL, { ...SMOKE, state });
    await expect(card.surface.locator(".pill")).toHaveText("Not reporting");
    await expect(card.surface).toHaveAttribute("data-tone", "attention");
    await expect(card.surface).toHaveAttribute("data-notice", "silent");
    await expect(card.surface).not.toContainText(/Clear|Detected/);
  }
  // Old data and no connection never turn silence into "Clear" either.
  const stale = await reopen(
    page,
    baseURL,
    { ...SMOKE, state: "unavailable" },
    { freshness: "stale", connection: "reconnecting" },
  );
  await expect(stale.surface).not.toContainText("Clear");
  await expect(stale.surface).toContainText("Not reporting");
});

test("old data: the last reading stays, quiet, with the notice, and a detection is not an alarm tone", async ({
  page,
  baseURL,
}) => {
  const card = await openCard(
    page,
    baseURL,
    { ...SMOKE, state: "on" },
    { freshness: "stale", connection: "reconnecting" },
  );
  await expect(card.surface.locator(".pill")).toHaveText("Detected");
  await expect(card.surface).toHaveAttribute("data-tone", "idle");
  await expect(card.surface).toContainText("Old data");
});

test("last changed shows once the reading is older than a day, and never says fine", async ({
  page,
  baseURL,
}) => {
  const card = await openCard(page, baseURL, { ...SMOKE, changedAgo: 3 * 24 * 3600 * 1000 });
  await expect(card.surface).toContainText("Last changed 3 days ago");
  await expect(card.surface).not.toContainText(/\b(safe|secure|fine|ok)\b/i);
});

test("there is nothing to press and nothing is sent, even on a tap on the card", async ({
  page,
  baseURL,
}) => {
  const card = await openCard(page, baseURL, { ...SMOKE, state: "on" });
  await expect(card.surface.locator("button.btn, input")).toHaveCount(0);
  await card.surface.locator(".pill").click();
  await card.surface.locator(".name").click();
  expect(await card.calls()).toEqual([]);
});

sharedChecks({
  label: "detector",
  spec: SMOKE,
  notReported: ["standby"],
  axeStates: ["off", "on"],
  history: false,
  words: { en: "Clear", nl: "Niets gemeld" },
  neverWhenSilent: /Clear|Detected/,
  tree: ["Clear"],
});
