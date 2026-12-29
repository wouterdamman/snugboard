// The battery card in a real browser: display only, "Low" at 20 % or less, the inverted binary
// sensor, and silence that is never fine.
import { expect, test } from "../fixtures.ts";
import { openCard } from "./card-page.ts";
import { reopen, sharedChecks } from "./new-cards.ts";

const LEVEL = {
  id: "sensor.remote_battery",
  state: "55",
  name: "Remote battery",
  attributes: { device_class: "battery", unit_of_measurement: "%" },
} as const;
const BINARY = {
  id: "binary_sensor.remote_battery",
  state: "off",
  name: "Remote battery",
  attributes: { device_class: "battery" },
} as const;

test("a percentage above the limit is 'Not low' with the number", async ({ page, baseURL }) => {
  const card = await openCard(page, baseURL, LEVEL);
  await expect(card.surface.locator(".pill")).toHaveText("Not low");
  await expect(card.surface.locator(".detail")).toHaveText("55%");
  await expect(card.surface).toHaveAttribute("data-tone", "idle");
});

test("20 % and less is 'Low' with attention, 21 % is not", async ({ page, baseURL }) => {
  const card = await openCard(page, baseURL, { ...LEVEL, state: "20" });
  await expect(card.surface.locator(".pill")).toHaveText("Low");
  await expect(card.surface).toHaveAttribute("data-tone", "attention");
  await card.show({ ...LEVEL, state: "21" });
  await expect(card.surface.locator(".pill")).toHaveText("Not low");
});

test("a binary battery sensor is inverted: on is low", async ({ page, baseURL }) => {
  const card = await openCard(page, baseURL, { ...BINARY, state: "on" });
  await expect(card.surface.locator(".pill")).toHaveText("Low");
  await card.show(BINARY);
  await expect(card.surface.locator(".pill")).toHaveText("Not low");
});

test("a number that is not a percentage is 'Not reporting', never full", async ({
  page,
  baseURL,
}) => {
  for (const state of ["NaN", "-3", "101", "1e2", "full", "0x10"]) {
    const card = await reopen(page, baseURL, { ...LEVEL, state });
    await expect(card.surface).toContainText("Not reporting");
    await expect(card.surface).not.toContainText(/%|Not low|Low/);
  }
});

test("there is nothing to press, and no request is sent", async ({ page, baseURL }) => {
  const card = await openCard(page, baseURL, { ...LEVEL, state: "5" });
  await expect(card.surface.locator("button.btn, input")).toHaveCount(0);
  expect(await card.calls()).toEqual([]);
});

test("old data keeps a low battery low, with the notice", async ({ page, baseURL }) => {
  const card = await openCard(
    page,
    baseURL,
    { ...LEVEL, state: "5" },
    { freshness: "stale", connection: "reconnecting" },
  );
  await expect(card.surface.locator(".pill")).toHaveText("Low");
  await expect(card.surface).toHaveAttribute("data-tone", "attention");
  await expect(card.surface).toContainText("Old data");
});

sharedChecks({
  label: "battery",
  spec: LEVEL,
  notReported: ["NaN", "150"],
  axeStates: ["55", "10"],
  history: true,
  words: { en: "Not low", nl: "Niet laag" },
  neverWhenSilent: /Low|55%|%/,
  tree: ["Not low", "55%"],
});
