// The reading card in a real browser (contract 1.4 to 1.7, sections 3 and 8): temperature and
// humidity as a number with its unit. A text that is not a plain decimal within the limits is
// "Not reporting". No control, nothing is ever sent.
import { expect, test } from "../fixtures.ts";
import { openCard, THEMES } from "./card-page.ts";

const TEMP = {
  id: "sensor.study_temperature",
  state: "21.5",
  name: "Study temperature",
  attributes: { device_class: "temperature", unit_of_measurement: "\u00b0C" },
} as const;
const HUM = {
  id: "sensor.study_humidity",
  state: "45",
  name: "Study humidity",
  attributes: { device_class: "humidity", unit_of_measurement: "%" },
} as const;

test("temperature and humidity show the number and the unit", async ({ page, baseURL }) => {
  const card = await openCard(page, baseURL, TEMP);
  await expect(card.surface).toContainText("Temperature");
  await expect(card.surface.locator(".detail")).toHaveText("21.5\u00a0\u00b0C");
  await card.show(HUM);
  await expect(card.surface).toContainText("Humidity");
  await expect(card.surface.locator(".detail")).toHaveText("45\u00a0%");
});

test("the number follows the language of the page", async ({ page, baseURL }) => {
  const card = await openCard(page, baseURL, TEMP, { language: "nl" });
  await expect(card.surface.locator(".detail")).toHaveText("21,5\u00a0\u00b0C");
  await expect(card.surface).toContainText("Temperatuur");
});

test("a text that is not a plain decimal within the limits is 'Not reporting'", async ({
  page,
  baseURL,
}) => {
  const card = await openCard(page, baseURL, TEMP);
  const bad = [
    "abc",
    "",
    "1e3",
    "0x1F",
    "1,5",
    "21.5 C",
    "NaN",
    "Infinity",
    "<b>9</b>",
    "401",
    "-101",
    "9".repeat(25),
  ];
  for (const state of bad) {
    await card.show({ ...TEMP, state });
    await expect(card.surface).toContainText("Not reporting");
    await expect(card.surface.locator(".detail")).toHaveCount(0);
    await expect(card.surface).not.toContainText("\u00b0C");
  }
  await card.show({ ...HUM, state: "101" });
  await expect(card.surface).toContainText("Not reporting");
  await card.show({ ...HUM, state: "-1" });
  await expect(card.surface).toContainText("Not reporting");
});

test("silent sensors say 'Not reporting' and show no number", async ({ page, baseURL }) => {
  const card = await openCard(page, baseURL, TEMP);
  for (const state of ["unavailable", "unknown"]) {
    await card.show({ ...TEMP, state });
    await expect(card.surface).toContainText("Not reporting");
    await expect(card.surface).not.toContainText("21");
  }
});

test("it has no control and sends nothing", async ({ page, baseURL }) => {
  const card = await openCard(page, baseURL, TEMP);
  await expect(card.surface.locator(".btn, input, snugboard-slider")).toHaveCount(0);
  const box = await card.surface.boundingBox();
  if (!box) throw new Error("no card");
  await page.mouse.click(box.x + box.width / 2, box.y + box.height - 4);
  expect(await card.calls()).toEqual([]);
});

test("old data and no connection keep the number, quiet, with their notice", async ({
  page,
  baseURL,
}) => {
  const card = await openCard(page, baseURL, TEMP, {
    freshness: "stale",
    connection: "reconnecting",
  });
  await expect(card.surface).toContainText("Old data");
  await expect(card.surface.locator(".detail")).toHaveText("21.5\u00a0\u00b0C");
  await expect(card.surface).toHaveAttribute("data-tone", "idle");
  await card.show(TEMP, { freshness: "stale", connection: "offline" });
  await expect(card.surface).toContainText("Offline");
});

test("history: the button sends the event, and nothing else is sent", async ({ page, baseURL }) => {
  const card = await openCard(page, baseURL, TEMP);
  await card.button(/History of Study temperature/).click();
  await expect.poll(() => card.history()).toEqual(["sensor.study_temperature"]);
  expect(await card.calls()).toEqual([]);
});

test("a hostile name and a hostile unit stay text", async ({ page, baseURL }) => {
  const failed: string[] = [];
  page.on("pageerror", (e) => failed.push(e.message));
  const card = await openCard(page, baseURL, {
    ...TEMP,
    name: '<img src=x onerror="document.title=1"> 99 degrees\u202e',
    attributes: { device_class: "temperature", unit_of_measurement: "<img src=x>" },
  });
  // A unit that is not one of ours makes it no temperature: it is another thing and never a number.
  await expect(card.surface.locator(".name")).toContainText("<img src=x");
  expect(await card.surface.locator("img").count()).toBe(0);
  expect(await page.title()).toBe("Card");
  expect(failed).toEqual([]);
});

for (const theme of THEMES) {
  test(`axe: no violations in ${theme}, temperature, humidity and silent`, async ({
    page,
    baseURL,
  }) => {
    const card = await openCard(page, baseURL, TEMP, { theme });
    await card.axe();
    await card.show(HUM);
    await card.axe();
    await card.show({ ...TEMP, state: "unavailable" });
    await card.axe();
  });
}

for (const language of ["en", "nl"]) {
  test(`150 px wide, and with text at 200 %, in ${language}`, async ({ page, baseURL }) => {
    const card = await openCard(
      page,
      baseURL,
      { ...TEMP, name: "Study temperature of the long attic", state: "-12.5" },
      { language },
    );
    await card.fitsNarrow();
    await card.doubleText();
  });
}

test("the tree of a screen reader names the card, the kind and the number", async ({
  page,
  baseURL,
}) => {
  const card = await openCard(page, baseURL, TEMP);
  const tree = await card.surface.ariaSnapshot();
  expect(tree).toContain('button "History of Study temperature"');
  expect(tree).toContain("Temperature");
  expect(tree).toContain("Study temperature");
  expect(tree).toContain("21.5");
  expect(tree).not.toMatch(/button "(Turn|Open|Close)/);
});
