// The entry card in a real browser (contract 1.4 to 1.7, sections 4 and 8): a garage door, a gate,
// and a door or a window that is a cover.
import { expect, test } from "../fixtures.ts";
import { openCodeCard, THEMES } from "./code-page.ts";

// 3 = open and close, 11 = open, close and stop
const GARAGE = {
  id: "cover.garage",
  state: "closed",
  name: "Garage door",
  attributes: { device_class: "garage", supported_features: 11 },
} as const;
const withState = (state: string, extra: Record<string, unknown> = {}) => ({
  ...GARAGE,
  state,
  attributes: { ...GARAGE.attributes, ...extra },
});

test("open: nothing is sent until confirmed, then exactly one call", async ({ page, baseURL }) => {
  const card = await openCodeCard(page, baseURL, GARAGE);
  await expect(card.surface).toContainText("Closed");
  await card.press("Open");
  await expect(card.dialog).toBeVisible();
  await expect(card.dialog.locator(".kind")).toHaveText("Garage door");
  await expect(card.dialog.locator("h2")).toHaveText("Open");
  expect(await card.calls()).toEqual([]);
  await card.confirm();
  await expect.poll(async () => (await card.calls()).length).toBe(1);
  const [call] = await card.calls();
  expect([call?.entityId, call?.service]).toEqual(["cover.garage", "open_cover"]);
  expect("data" in (call ?? {})).toBe(false);
  expect(call?.deliberate?.service).toBe("open_cover");
  // never the state that is expected
  await expect(card.surface).toContainText("Closed");
  await expect(card.dialog.locator("input")).toHaveCount(0);
});

test("close asks for a confirmation; stop goes at once while it moves", async ({
  page,
  baseURL,
}) => {
  const card = await openCodeCard(page, baseURL, withState("open"));
  await expect(card.button("Open")).toHaveCount(0);
  await expect(card.button("Stop")).toHaveCount(0);
  await card.press("Close");
  await card.confirm();
  await expect.poll(async () => (await card.calls()).length).toBe(1);
  expect((await card.calls())[0]?.service).toBe("close_cover");
  await card.show(withState("closing"));
  await expect(card.surface).toContainText("Closing");
  await expect(card.button("Stop")).toBeVisible();
  await card.press("Stop");
  await expect.poll(async () => (await card.calls()).length).toBe(2);
  expect((await card.calls())[1]).toEqual({ entityId: "cover.garage", service: "stop_cover" });
  await expect(card.dialog).toHaveCount(0);
});

test("a second stop of the same movement asks first", async ({ page, baseURL }) => {
  const card = await openCodeCard(page, baseURL, withState("closing"));
  await card.press("Stop");
  await expect.poll(async () => (await card.calls()).length).toBe(1);
  await expect(card.surface).not.toContainText("Sending");
  // Home Assistant still says "closing": an opener with one button could start again.
  await card.press("Stop");
  await expect(card.dialog).toBeVisible();
  expect(await card.calls()).toHaveLength(1);
});

test("a door or a window that moves still asks before it stops", async ({ page, baseURL }) => {
  const card = await openCodeCard(page, baseURL, withState("opening", { device_class: "door" }));
  await card.press("Stop");
  await expect(card.dialog).toBeVisible();
  expect(await card.calls()).toEqual([]);
});

test("no stop button and no hint when the device cannot stop", async ({ page, baseURL }) => {
  const card = await openCodeCard(page, baseURL, withState("opening", { supported_features: 3 }));
  await expect(card.surface).toContainText("Opening");
  await expect(card.button("Close")).toBeVisible();
  await expect(card.surface.getByText(/stop/i)).toHaveCount(0);
});

test("stop is there while it moves, in both directions, and only then", async ({
  page,
  baseURL,
}) => {
  for (const state of ["opening", "closing"]) {
    const card = await openCodeCard(page, baseURL, withState(state));
    await expect(card.button("Stop")).toBeVisible();
    await page.unroute(`${baseURL}/__card/code.html`);
  }
  for (const state of ["open", "closed"]) {
    const card = await openCodeCard(page, baseURL, withState(state));
    await expect(card.button("Stop")).toHaveCount(0);
    await page.unroute(`${baseURL}/__card/code.html`);
  }
});

test("only what the device can: no flags, no controls", async ({ page, baseURL }) => {
  for (const features of [undefined, 0, "11", null, 1.5, [3]]) {
    const card = await openCodeCard(
      page,
      baseURL,
      withState("opening", { supported_features: features }),
    );
    await expect(card.surface.locator(".btn"), String(features)).toHaveCount(0);
    await page.unroute(`${baseURL}/__card/code.html`);
  }
  const openOnly = await openCodeCard(
    page,
    baseURL,
    withState("closed", { supported_features: 1 }),
  );
  await expect(openOnly.button("Open")).toBeVisible();
  await expect(openOnly.button("Close")).toHaveCount(0);
});

test("no slider, and a position is never sent", async ({ page, baseURL }) => {
  const card = await openCodeCard(
    page,
    baseURL,
    withState("open", { current_position: 40, supported_features: 15 }),
  );
  await expect(card.surface).toContainText("Partly open");
  await expect(card.surface).toContainText("40%");
  expect(await card.surface.locator("input, snugboard-slider").count()).toBe(0);
  await card.press("Close");
  await card.confirm();
  await expect.poll(async () => (await card.calls()).length).toBe(1);
  const text = await card.callsText();
  expect(text).not.toContain("position");
  expect(text).not.toContain("set_cover");
});

test("cancelled, busy, old, offline and silent send nothing", async ({ page, baseURL }) => {
  const card = await openCodeCard(page, baseURL, GARAGE);
  await card.press("Open");
  await card.cancel();
  await expect.poll(() => card.isOpen()).toBe(false);
  await card.show(GARAGE, { freshness: "stale", connection: "offline" });
  await card.button("Open").click({ force: true });
  await card.show({ ...GARAGE, state: "unavailable" });
  await expect(card.surface).toContainText("Not reporting");
  await expect(card.surface.locator(".btn")).toHaveCount(0);
  expect(await card.calls()).toEqual([]);
  await card.show(GARAGE);
  await card.answer("hang");
  await card.press("Open");
  await card.confirm();
  await expect.poll(async () => (await card.calls()).length).toBe(1);
  await card.button("Open").click({ force: true });
  await page.waitForTimeout(150);
  expect(await card.calls()).toHaveLength(1);
  await card.release();
});

test("a silent entry is never closed", async ({ page, baseURL }) => {
  // With no state at all the entity has no device class, so the data layer calls it "other".
  for (const state of ["unavailable", "unknown"]) {
    const card = await openCodeCard(page, baseURL, { ...GARAGE, state });
    await expect(card.surface).toContainText("Not reporting");
    await expect(card.surface).not.toContainText("Closed");
    await expect(card.surface).toHaveAttribute("data-tone", "attention");
    await page.unroute(`${baseURL}/__card/code.html`);
  }
});

test("a binary sensor of these kinds never gets a control", async ({ page, baseURL }) => {
  const card = await openCodeCard(page, baseURL, {
    id: "binary_sensor.garage",
    state: "on",
    name: "Garage sensor",
    attributes: { device_class: "garage_door", supported_features: 11 },
  });
  await expect(card.surface.locator(".btn")).toHaveCount(0);
  expect(await card.calls()).toEqual([]);
});

for (const [deviceClass, name] of [
  ["gate", "Gate"],
  ["door", "Door"],
  ["window", "Window"],
] as const) {
  test(`a ${deviceClass} that is a cover is operated like a garage door`, async ({
    page,
    baseURL,
  }) => {
    const card = await openCodeCard(page, baseURL, {
      id: `cover.${deviceClass}`,
      state: "closed",
      name,
      attributes: { device_class: deviceClass, supported_features: 3 },
    });
    await card.press("Open");
    await card.confirm();
    await expect.poll(async () => (await card.calls()).length).toBe(1);
    expect((await card.calls())[0]?.service).toBe("open_cover");
  });
}

test("the keyboard opens the dialog, and a hostile name stays text", async ({ page, baseURL }) => {
  const card = await openCodeCard(page, baseURL, {
    ...GARAGE,
    name: '<img src=x onerror="document.title=1"> Door\u202e',
  });
  await card.button("Open").focus();
  await page.keyboard.press("Enter");
  await expect(card.dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(card.button("Open")).toBeFocused();
  expect(await card.surface.locator("img").count()).toBe(0);
  expect(await page.title()).toBe("Card");
  expect(await card.calls()).toEqual([]);
});

for (const theme of THEMES) {
  for (const state of ["closed", "open", "opening", "unavailable"]) {
    test(`axe: no violations in ${theme}, state ${state}`, async ({ page, baseURL }) => {
      const card = await openCodeCard(page, baseURL, withState(state), { theme });
      await card.axe();
    });
  }
}

for (const language of ["en", "nl"]) {
  test(`150 px wide, and with text at 200 %, in ${language}`, async ({ page, baseURL }) => {
    const card = await openCodeCard(
      page,
      baseURL,
      { ...withState("opening"), name: "Garage door of the long wall" },
      { language },
    );
    await card.fitsNarrow();
    await card.doubleText();
    await expect(card.surface).toContainText(language === "nl" ? "Gaat open" : "Opening");
  });
}

test("the tree of a screen reader", async ({ page, baseURL }) => {
  const card = await openCodeCard(page, baseURL, withState("opening"));
  const tree = await card.surface.ariaSnapshot();
  for (const part of [
    "Garage door",
    "Opening",
    'button "Stop"',
    'button "Close"',
    'button "Open"',
  ]) {
    expect(tree).toContain(part);
  }
});
