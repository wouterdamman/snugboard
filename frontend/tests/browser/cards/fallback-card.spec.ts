// The fallback card in a real browser (contract 1.4 to 1.7, sections 5 and 8): icon, name, our word
// for the kind, the state as cleaned text with its unit, last changed; never a control; silence says
// "Not reporting"; hostile text stays text; axe in four themes; 150 px and 200 % text.
import { expect, test } from "../fixtures.ts";
import { openCard, THEMES } from "./card-page.ts";

const VALVE = { id: "valve.garden", state: "open", name: "Garden valve" } as const;

// Changed: the state is our word now ("Open", "On"), not the raw text of Home Assistant.
test("it shows the name, our word for the kind and the state as text, and no age", async ({
  page,
  baseURL,
}) => {
  const card = await openCard(page, baseURL, { ...VALVE, changedAgo: 3 * 24 * 3600 * 1000 });
  // Changed (0026): what the Security page counts says its state first, and what it is second.
  await expect(card.surface.locator(".pill")).toHaveText("Open");
  await expect(card.surface.locator(".detail")).toHaveText("Valve");
  await expect(card.surface).toHaveAttribute("data-tone", "idle");
  await expect(card.surface).toContainText("Garden valve");
  // Changed: a valve and the other fallback kinds no longer show the age; the history gives it.
  await expect(card.surface).not.toContainText("Last changed");
  await card.show({
    id: "sensor.power",
    state: "150",
    name: "Heater",
    attributes: { unit_of_measurement: "W" },
  });
  await expect(card.surface).toContainText("Measurement");
  await expect(card.surface.locator(".detail")).toHaveText("150 W");
});

test("it never has a control, a history button or a tap that sends anything", async ({
  page,
  baseURL,
}) => {
  const card = await openCard(page, baseURL, VALVE);
  await expect(card.surface.getByRole("button")).toHaveCount(0);
  await expect(card.surface.locator("input, a, [role=button]")).toHaveCount(0);
  await card.surface.click();
  await card.surface.locator(".name").click();
  await page.waitForTimeout(100);
  expect(await card.calls()).toEqual([]);
  expect(await card.history()).toEqual([]);
});

test("on and off of a class that we do not know are On and Off in our words, without a verdict", async ({
  page,
  baseURL,
}) => {
  const card = await openCard(page, baseURL, {
    id: "binary_sensor.thing",
    state: "on",
    name: "Hall thing",
    attributes: { device_class: "banana" },
  });
  await expect(card.surface.locator(".pill")).toHaveText("On");
  await expect(card.surface.locator(".detail")).toHaveText("Device");
  await expect(card.surface).toHaveAttribute("data-tone", "idle");
  await expect(card.surface).not.toContainText(/safe|secure|fine|ok\b|good|bad/i);
});

test("a siren that sounds is an alarm, and text that is no state of it is not reporting", async ({
  page,
  baseURL,
}) => {
  const siren = { id: "siren.hall", state: "on", name: "Hall siren" } as const;
  const card = await openCard(page, baseURL, siren);
  await expect(card.surface.locator(".pill")).toHaveText("On");
  await expect(card.surface).toHaveAttribute("data-tone", "alarm");
  await card.show({ ...siren, state: "<b>fine</b>" });
  await expect(card.surface.locator(".pill")).toHaveText("Not reporting");
  await expect(card.surface).toHaveAttribute("data-tone", "attention");
  await expect(card.surface).not.toContainText("fine");
});

test("unavailable, unknown and no state say 'Not reporting' and never the old state", async ({
  page,
  baseURL,
}) => {
  for (const state of ["unavailable", "unknown", null]) {
    const card = await openCard(page, baseURL, { ...VALVE, state });
    await expect(card.surface).toContainText("Not reporting");
    await expect(card.surface).not.toContainText(/open|unavailable|unknown/);
    await expect(card.surface.locator(".detail")).toHaveCount(0);
    await page.unroute(`${baseURL}/__card/preview.html`);
  }
});

test("old data and no connection: a valve is not known, and its last state is smaller", async ({
  page,
  baseURL,
}) => {
  const card = await openCard(page, baseURL, VALVE, {
    freshness: "stale",
    connection: "reconnecting",
  });
  await expect(card.surface).toContainText("Old data");
  await expect(card.surface.locator(".pill")).toHaveText("Not known");
  await expect(card.surface.locator(".detail")).toHaveCount(0);
  await expect(card.surface.locator(".last")).toHaveText("Last known: Open");
  await card.show(VALVE, { freshness: "stale", connection: "offline" });
  await expect(card.surface).toContainText("Offline");
});

test("a hostile name, state and unit stay text", async ({ page, baseURL }) => {
  const failed: string[] = [];
  page.on("pageerror", (e) => failed.push(e.message));
  const card = await openCard(page, baseURL, {
    id: "input_text.note",
    state: '<img src=x onerror="document.title=1">\u202e',
    name: '<script>document.title=2</script> "Locked"',
    attributes: { unit_of_measurement: '</div><img src=y onerror="document.title=3">' },
  });
  await expect(card.surface.locator(".pill")).toContainText("<img src=x");
  await expect(card.surface.locator(".name")).toContainText("<script>");
  expect(await card.surface.locator("img, script").count()).toBe(0);
  expect(await page.title()).toBe("Card");
  expect(failed).toEqual([]);
});

for (const theme of THEMES) {
  for (const state of ["open", "unavailable"]) {
    test(`axe: no violations in ${theme}, state ${state}`, async ({ page, baseURL }) => {
      const card = await openCard(
        page,
        baseURL,
        { ...VALVE, state, changedAgo: 90_000_000 },
        { theme },
      );
      await card.axe();
    });
  }
}

for (const language of ["en", "nl"]) {
  test(`150 px wide, and with text at 200 %, in ${language}`, async ({ page, baseURL }) => {
    const card = await openCard(
      page,
      baseURL,
      {
        id: "input_text.note",
        name: "Garden valve of the long wall",
        state: "a rather long state of a device",
        attributes: { unit_of_measurement: "kWh/m\u00b2" },
      },
      { language },
    );
    await card.fitsNarrow();
    await card.doubleText();
    await expect(card.surface).toContainText(language === "nl" ? "Apparaat" : "Device");
  });
}

test("the tree of a screen reader names the card and its state, and has no buttons", async ({
  page,
  baseURL,
}) => {
  const card = await openCard(page, baseURL, {
    id: "sensor.power",
    state: "42",
    name: "Garden valve",
    attributes: { unit_of_measurement: "%" },
  });
  const tree = await card.surface.ariaSnapshot();
  expect(tree).toContain("Garden valve");
  expect(tree).toContain("Measurement");
  // Changed: a state with our own word ("Open") has no unit; a number keeps it.
  expect(tree).toContain("42 %");
  expect(tree).not.toContain("button");
});
