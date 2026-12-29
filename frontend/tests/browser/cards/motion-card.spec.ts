// The motion card in a real browser (contract 1.4 to 1.7, sections 3 and 8): detected or clear and
// when it changed. It only reports: no control, nothing is ever sent.
import { expect, test } from "../fixtures.ts";
import { openCard, THEMES } from "./card-page.ts";

const CLEAR = {
  id: "binary_sensor.hall_motion",
  state: "off",
  name: "Hall sensor",
  attributes: { device_class: "motion" },
} as const;
const SEEN = { ...CLEAR, state: "on" } as const;

test("detected and clear have their own word, icon tone and last change", async ({
  page,
  baseURL,
}) => {
  const card = await openCard(page, baseURL, { ...SEEN, changedAgo: 2 * 60 * 1000 });
  await expect(card.surface).toContainText("Motion");
  await expect(card.surface).toContainText("Last changed 2 minutes ago");
  await expect(card.surface).toHaveAttribute("data-tone", "active");
  await card.show(CLEAR);
  await expect(card.surface).toContainText("No motion");
  await expect(card.surface).toHaveAttribute("data-tone", "idle");
});

test("it has no control and sends nothing", async ({ page, baseURL }) => {
  const card = await openCard(page, baseURL, SEEN);
  for (const spec of [SEEN, CLEAR, { ...CLEAR, state: "unavailable" }]) {
    await card.show(spec);
    await expect(card.surface.locator(".btn, input, snugboard-slider")).toHaveCount(0);
  }
  await card.show(SEEN);
  const box = await card.surface.boundingBox();
  if (!box) throw new Error("no card");
  await page.mouse.click(box.x + box.width / 2, box.y + box.height - 4);
  expect(await card.calls()).toEqual([]);
});

test("occupancy and presence sensors are the same card", async ({ page, baseURL }) => {
  const card = await openCard(page, baseURL, SEEN);
  for (const deviceClass of ["occupancy", "presence"]) {
    await card.show({ ...SEEN, attributes: { device_class: deviceClass } });
    await expect(card.surface).toContainText("Motion");
  }
});

test("a sensor that says nothing is 'Not reporting', never 'No motion'", async ({
  page,
  baseURL,
}) => {
  const card = await openCard(page, baseURL, CLEAR);
  for (const state of ["unavailable", "unknown", "detected", "clear", "ON", "<b>on</b>"]) {
    await card.show({ ...CLEAR, state });
    await expect(card.surface).toContainText("Not reporting");
    await expect(card.surface).not.toContainText(/No motion/);
    await expect(card.surface).toHaveAttribute("data-notice", "silent");
  }
});

test("old data and no connection keep the word of a motion, with their notice", async ({
  page,
  baseURL,
}) => {
  const card = await openCard(page, baseURL, SEEN, {
    freshness: "stale",
    connection: "reconnecting",
  });
  await expect(card.surface).toContainText("Old data");
  await expect(card.surface).toContainText("Motion");
  // It keeps its word, but old data is never lit (decision 0025).
  await expect(card.surface).toHaveAttribute("data-tone", "idle");
  await card.show(SEEN, { freshness: "stale", connection: "offline" });
  await expect(card.surface).toContainText("Offline");
});

test("history: the button sends the event, and nothing else is sent", async ({ page, baseURL }) => {
  const card = await openCard(page, baseURL, SEEN);
  await card.button(/History of Hall sensor/).click();
  await expect.poll(() => card.history()).toEqual(["binary_sensor.hall_motion"]);
  await page.keyboard.press("Tab");
  expect(await card.calls()).toEqual([]);
});

test("a hostile name stays text, and never reads as a state", async ({ page, baseURL }) => {
  const failed: string[] = [];
  page.on("pageerror", (e) => failed.push(e.message));
  const card = await openCard(page, baseURL, {
    ...CLEAR,
    name: '<img src=x onerror="document.title=1"> No motion\u202e',
  });
  await expect(card.surface.locator(".name")).toContainText("<img src=x");
  expect(await card.surface.locator("img").count()).toBe(0);
  expect(await page.title()).toBe("Card");
  expect(failed).toEqual([]);
});

for (const theme of THEMES) {
  test(`axe: no violations in ${theme}, detected, clear and silent`, async ({ page, baseURL }) => {
    const card = await openCard(page, baseURL, SEEN, { theme });
    await card.axe();
    await card.show(CLEAR);
    await card.axe();
    await card.show({ ...CLEAR, state: "unavailable" });
    await card.axe();
  });
}

for (const language of ["en", "nl"]) {
  test(`150 px wide, and with text at 200 %, in ${language}`, async ({ page, baseURL }) => {
    const card = await openCard(
      page,
      baseURL,
      { ...CLEAR, name: "Hall sensor of the long upstairs corridor", changedAgo: 3 * 3600 * 1000 },
      { language },
    );
    await card.fitsNarrow();
    await card.doubleText();
    await expect(card.surface).toContainText(language === "nl" ? "Geen beweging" : "No motion");
  });
}

test("the tree of a screen reader names the card, its state and the history button", async ({
  page,
  baseURL,
}) => {
  const card = await openCard(page, baseURL, { ...SEEN, changedAgo: 60_000 });
  const tree = await card.surface.ariaSnapshot();
  expect(tree).toContain('button "History of Hall sensor"');
  expect(tree).toContain("Hall sensor");
  expect(tree).toContain("Motion");
  expect(tree).toContain("Last changed 1 minute ago");
  expect(tree).not.toMatch(/button "(Turn|Open|Close)/);
});
