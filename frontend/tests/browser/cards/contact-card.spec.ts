// The contact card in a real browser (contract 1.4 to 1.7, sections 3 and 8): a door, window or
// garage door that is a binary sensor. It only reports: no control, nothing is ever sent.
import { expect, test } from "../fixtures.ts";
import { openCard, THEMES } from "./card-page.ts";

const DOOR = {
  id: "binary_sensor.side_door",
  state: "off",
  name: "Side door",
  attributes: { device_class: "door" },
} as const;
const OPEN = { ...DOOR, state: "on" } as const;

test("closed and open have their own word and icon, and open asks for attention", async ({
  page,
  baseURL,
}) => {
  const card = await openCard(page, baseURL, DOOR);
  await expect(card.surface).toContainText("Closed");
  await expect(card.surface).toHaveAttribute("data-tone", "idle");
  await card.show(OPEN);
  await expect(card.surface).toContainText("Open");
  await expect(card.surface).toHaveAttribute("data-tone", "attention");
});

test("it has no control, whatever the state, and sends nothing", async ({ page, baseURL }) => {
  const card = await openCard(page, baseURL, OPEN);
  for (const spec of [OPEN, DOOR, { ...DOOR, state: "unavailable" }]) {
    await card.show(spec);
    await expect(card.surface.locator(".btn, input, snugboard-slider")).toHaveCount(0);
  }
  await card.show(OPEN);
  const box = await card.surface.boundingBox();
  if (!box) throw new Error("no card");
  await page.mouse.click(box.x + box.width / 2, box.y + box.height - 4);
  expect(await card.calls()).toEqual([]);
});

test("'Last changed' is there for a door that changed minutes ago, once, not twice after days", async ({
  page,
  baseURL,
}) => {
  const card = await openCard(page, baseURL, { ...OPEN, changedAgo: 5 * 60 * 1000 });
  await expect(card.surface).toContainText("Last changed 5 minutes ago");
  await expect(card.surface.getByText(/Last changed/)).toHaveCount(1);
  await card.show({ ...OPEN, changedAgo: 3 * 24 * 3600 * 1000 });
  await expect(card.surface.getByText(/Last changed/)).toHaveCount(1);
  await expect(card.surface).toContainText("Last changed 3 days ago");
});

test("a sensor that says nothing is 'Not reporting', never closed, and a thing to look at", async ({
  page,
  baseURL,
}) => {
  const card = await openCard(page, baseURL, DOOR);
  for (const state of ["unavailable", "unknown", "open", "closed", "ON", "<b>on</b>"]) {
    await card.show({ ...DOOR, state });
    await expect(card.surface).toContainText("Not reporting");
    await expect(card.surface).not.toContainText(/Closed|\bOpen\b|Last changed/);
    await expect(card.surface).toHaveAttribute("data-tone", "attention");
    await expect(card.surface).toHaveAttribute("data-notice", "silent");
  }
});

test("old data and no connection keep a state that warns, with their notice", async ({
  page,
  baseURL,
}) => {
  const card = await openCard(page, baseURL, OPEN, {
    freshness: "stale",
    connection: "reconnecting",
  });
  await expect(card.surface).toContainText("Old data");
  await expect(card.surface).toContainText("Open");
  await expect(card.surface).toHaveAttribute("data-tone", "attention");
  await card.show(OPEN, { freshness: "stale", connection: "offline" });
  await expect(card.surface).toContainText("Offline");
  await card.show(OPEN, { freshness: "loading" });
  await expect(card.surface).toHaveAttribute("aria-busy", "true");
});

test("window, garage door and opening sensors are the same card", async ({ page, baseURL }) => {
  const card = await openCard(page, baseURL, OPEN);
  for (const deviceClass of ["window", "garage_door", "opening"]) {
    await card.show({ ...OPEN, attributes: { device_class: deviceClass } });
    await expect(card.surface).toContainText("Open");
  }
});

test("history: the button sends the event, and nothing else is sent", async ({ page, baseURL }) => {
  const card = await openCard(page, baseURL, OPEN);
  await card.button(/History of Side door/).click();
  await expect.poll(() => card.history()).toEqual(["binary_sensor.side_door"]);
  expect(await card.calls()).toEqual([]);
});

test("the keyboard reaches the history button and nothing else", async ({ page, baseURL }) => {
  const card = await openCard(page, baseURL, OPEN);
  await page.keyboard.press("Tab");
  await expect(card.button(/History of/)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect.poll(() => card.history()).toEqual(["binary_sensor.side_door"]);
  await page.keyboard.press("Tab");
  await expect(card.button(/History of/)).not.toBeFocused();
});

test("a hostile name stays text, and never reads as a state", async ({ page, baseURL }) => {
  const failed: string[] = [];
  page.on("pageerror", (e) => failed.push(e.message));
  const card = await openCard(page, baseURL, {
    ...OPEN,
    name: '<img src=x onerror="document.title=1"> Closed and locked\u202e',
  });
  await expect(card.surface.locator(".name")).toContainText("<img src=x");
  expect(await card.surface.locator("img").count()).toBe(0);
  expect(await page.title()).toBe("Card");
  expect(failed).toEqual([]);
  await expect(card.surface.locator(".pill")).toContainText("Open");
});

for (const theme of THEMES) {
  test(`axe: no violations in ${theme}, open, closed and silent`, async ({ page, baseURL }) => {
    const card = await openCard(page, baseURL, OPEN, { theme });
    await card.axe();
    await card.show(DOOR);
    await card.axe();
    await card.show({ ...DOOR, state: "unavailable" });
    await card.axe();
  });
}

for (const language of ["en", "nl"]) {
  test(`150 px wide, and with text at 200 %, in ${language}`, async ({ page, baseURL }) => {
    const card = await openCard(
      page,
      baseURL,
      { ...OPEN, name: "Side door of the long garden wall", changedAgo: 2 * 3600 * 1000 },
      { language },
    );
    await card.fitsNarrow();
    await card.doubleText();
    await expect(card.surface).toContainText(language === "nl" ? "Open" : "Open");
  });
}

test("the tree of a screen reader names the card, its state and the history button", async ({
  page,
  baseURL,
}) => {
  const card = await openCard(page, baseURL, { ...OPEN, changedAgo: 60_000 });
  const tree = await card.surface.ariaSnapshot();
  expect(tree).toContain('button "History of Side door"');
  expect(tree).toContain("Open");
  expect(tree).toContain("Side door");
  expect(tree).toContain("Last changed 1 minute ago");
  expect(tree).not.toMatch(/button "(Open|Close|Turn)/);
});
