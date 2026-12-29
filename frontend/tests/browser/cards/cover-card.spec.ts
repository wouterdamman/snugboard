// The cover card in a real browser (contract 1.4 to 1.7, sections 3 and 8): open, stop, close,
// position and tilt, only what the device can, exactly what is sent, and nothing sent when the data
// is old, busy or silent.
import { expect, test } from "../fixtures.ts";
import { openCard, THEMES } from "./card-page.ts";

// 15 = open, close, set position, stop. 16 + 32 + 128 add the tilt buttons and the tilt slider.
const BLIND = {
  id: "cover.shade",
  state: "open",
  name: "Window shade",
  attributes: { device_class: "shade", current_position: 60, supported_features: 15 },
} as const;
const TILT = {
  ...BLIND,
  attributes: {
    ...BLIND.attributes,
    supported_features: 15 + 16 + 32 + 128,
    current_tilt_position: 25,
  },
} as const;

test("open and close send exactly that, and the word follows Home Assistant", async ({
  page,
  baseURL,
}) => {
  const card = await openCard(page, baseURL, BLIND);
  await expect(card.surface).toContainText("Partly open");
  await expect(card.surface).toContainText("60%");
  await card.press("Open");
  await expect
    .poll(() => card.calls())
    .toEqual([{ entityId: "cover.shade", service: "open_cover" }]);
  await card.press("Close");
  await expect.poll(async () => (await card.calls()).length).toBe(2);
  expect((await card.calls())[1]).toEqual({ entityId: "cover.shade", service: "close_cover" });
  // The card still says what Home Assistant said.
  await expect(card.surface).toContainText("Partly open");
});

test("the position is shown as reported, and 0 is closed: nothing is turned around", async ({
  page,
  baseURL,
}) => {
  const card = await openCard(page, baseURL, {
    ...BLIND,
    state: "closed",
    attributes: { ...BLIND.attributes, current_position: 0 },
  });
  await expect(card.surface).toContainText("Closed");
  const slider = card.surface.getByRole("slider", { name: "Position" });
  await expect(slider).toHaveValue("0");
  await expect(slider).toHaveAttribute("aria-valuetext", "0%");
  await slider.focus();
  await page.keyboard.press("End");
  await expect
    .poll(() => card.calls())
    .toEqual([{ entityId: "cover.shade", service: "set_cover_position", data: { position: 100 } }]);
});

test("stop is there only while the cover moves", async ({ page, baseURL }) => {
  const card = await openCard(page, baseURL, BLIND);
  await expect(card.surface.getByRole("button", { name: "Stop" })).toHaveCount(0);
  await card.show({ ...BLIND, state: "opening" });
  await expect(card.surface).toContainText("Opening");
  await card.press("Stop");
  await expect
    .poll(() => card.calls())
    .toEqual([{ entityId: "cover.shade", service: "stop_cover" }]);
  await card.show({ ...BLIND, state: "closing" });
  await expect(card.surface).toContainText("Closing");
  await expect(card.button("Stop")).toBeVisible();
  // A cover that cannot stop gets no stop button, even while it moves.
  await card.show({
    ...BLIND,
    state: "closing",
    attributes: { ...BLIND.attributes, supported_features: 7 },
  });
  await expect(card.surface.getByRole("button", { name: "Stop" })).toHaveCount(0);
});

test("only what the device can: no features, no controls; a strange value, none either", async ({
  page,
  baseURL,
}) => {
  const card = await openCard(page, baseURL, {
    ...BLIND,
    attributes: { device_class: "shade", current_position: 60 },
  });
  await expect(card.surface.getByRole("button", { name: /Open|Close|Stop/ })).toHaveCount(0);
  await expect(card.surface.getByRole("slider")).toHaveCount(0);
  for (const features of ["15", null, -1, 1.5, Number.NaN, 2 ** 40, {}, [15], true]) {
    await card.show({
      ...BLIND,
      attributes: { ...BLIND.attributes, supported_features: features },
    });
    await expect(card.surface.getByRole("button", { name: /Open|Close|Stop/ })).toHaveCount(0);
    await expect(card.surface.getByRole("slider")).toHaveCount(0);
  }
  // Open and close only: no slider.
  await card.show({ ...BLIND, attributes: { ...BLIND.attributes, supported_features: 3 } });
  await expect(card.button("Open")).toBeVisible();
  await expect(card.surface.getByRole("slider")).toHaveCount(0);
});

test("a position of the wrong type shows no number and a slider without a value", async ({
  page,
  baseURL,
}) => {
  const card = await openCard(page, baseURL, BLIND);
  for (const position of ["60", null, -5, 101, Number.NaN, {}]) {
    await card.show({ ...BLIND, attributes: { ...BLIND.attributes, current_position: position } });
    await expect(card.surface).not.toContainText("Partly open");
    await expect(card.surface).toContainText("Open");
    await expect(card.surface.getByRole("slider", { name: "Position" })).toHaveAttribute(
      "aria-valuetext",
      "\u2013",
    );
  }
});

test("tilt: buttons and a slider, each sends its own call", async ({ page, baseURL }) => {
  const card = await openCard(page, baseURL, TILT);
  await card.press("Open slats");
  await card.press("Close slats");
  const slider = card.surface.getByRole("slider", { name: "Slats" });
  await expect(slider).toHaveValue("25");
  await slider.focus();
  await page.keyboard.press("End");
  await expect.poll(async () => (await card.calls()).length).toBe(3);
  expect(await card.calls()).toEqual([
    { entityId: "cover.shade", service: "open_cover_tilt" },
    { entityId: "cover.shade", service: "close_cover_tilt" },
    { entityId: "cover.shade", service: "set_cover_tilt_position", data: { tilt_position: 100 } },
  ]);
});

test("old data, no connection and loading: nothing can be pressed and nothing is sent", async ({
  page,
  baseURL,
}) => {
  const card = await openCard(page, baseURL, TILT, {
    freshness: "stale",
    connection: "reconnecting",
  });
  await expect(card.surface).toContainText("Old data");
  await expect(card.surface).toContainText("Partly open");
  const open = card.surface.getByRole("button", { name: "Open", exact: true });
  await expect(open).toHaveAttribute("aria-disabled", "true");
  await open.click({ force: true });
  await card.button("Close slats").click({ force: true });
  await expect(card.surface.getByRole("slider", { name: "Position" })).toBeDisabled();
  await expect(card.surface.getByRole("slider", { name: "Slats" })).toBeDisabled();
  await card.show(TILT, { freshness: "stale", connection: "offline" });
  await expect(card.surface).toContainText("Offline");
  await card.surface.getByRole("button", { name: "Close", exact: true }).click({ force: true });
  await card.show(TILT, { freshness: "loading" });
  await expect(card.surface).toHaveAttribute("aria-busy", "true");
  expect(await card.calls()).toEqual([]);
});

test("a silent cover says 'Not reporting', has no control and never 'Closed'", async ({
  page,
  baseURL,
}) => {
  const card = await openCard(page, baseURL, TILT);
  for (const state of ["unavailable", "unknown", null]) {
    await card.show({ ...TILT, state });
    await expect(card.surface).toContainText("Not reporting");
    await expect(card.surface).not.toContainText(/Closed|Open|Opening|Closing|60%/);
    await expect(card.surface.getByRole("button", { name: /^(Open|Close|Stop)/ })).toHaveCount(0);
    await expect(card.surface.getByRole("slider")).toHaveCount(0);
  }
  expect(await card.calls()).toEqual([]);
});

test("busy: 'Sending', a second tap does nothing, and the answer is said once", async ({
  page,
  baseURL,
}) => {
  const card = await openCard(page, baseURL, BLIND);
  await card.answer("hang");
  await card.press("Close");
  await expect(card.surface.getByRole("status")).toHaveText("Sending");
  await card.button("Close").click({ force: true });
  await card.button("Open").click({ force: true });
  expect(await card.calls()).toHaveLength(1);
  await card.release();
  await expect(card.surface).toHaveAttribute("aria-busy", "false");
  await card.answer("rejected");
  await card.press("Close");
  await expect(card.surface.getByRole("status")).toHaveText("Did not work");
});

test("the keyboard reaches every control, and Enter and Space press", async ({ page, baseURL }) => {
  const card = await openCard(page, baseURL, BLIND);
  await card.button("Open").focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Space");
  await expect
    .poll(async () => (await card.calls()).map((c) => c.service))
    .toEqual(["open_cover", "close_cover"]);
  await page.keyboard.press("Tab");
  await expect(card.surface.getByRole("slider", { name: "Position" })).toBeFocused();
});

test("a hostile name stays text", async ({ page, baseURL }) => {
  const failed: string[] = [];
  page.on("pageerror", (e) => failed.push(e.message));
  const card = await openCard(page, baseURL, {
    ...BLIND,
    name: '<img src=x onerror="document.title=1"> Garage closed\u202e',
  });
  await expect(card.surface.locator(".name")).toContainText("<img src=x");
  expect(await card.surface.locator("img").count()).toBe(0);
  expect(await page.title()).toBe("Card");
  expect(failed).toEqual([]);
});

for (const theme of THEMES) {
  test(`axe: no violations in ${theme}, with and without tilt, moving and silent`, async ({
    page,
    baseURL,
  }) => {
    const card = await openCard(page, baseURL, TILT, { theme });
    await card.axe();
    await card.show({ ...BLIND, state: "closing" });
    await card.axe();
    await card.show({
      ...BLIND,
      state: "closed",
      attributes: { ...BLIND.attributes, current_position: 0 },
    });
    await card.axe();
    await card.show({ ...BLIND, state: "unavailable" });
    await card.axe();
  });
}

for (const language of ["en", "nl"]) {
  test(`150 px wide, in ${language}`, async ({ page, baseURL }) => {
    const card = await openCard(
      page,
      baseURL,
      { ...TILT, state: "closing", name: "Window shade of the long wall" },
      { language },
    );
    await card.fitsNarrow();
    await expect(card.surface).toContainText(language === "nl" ? "Gaat dicht" : "Closing");
  });
}

test("buttons at 200 % text stay inside the card", async ({ page, baseURL }) => {
  const card = await openCard(page, baseURL, {
    ...BLIND,
    state: "opening",
    attributes: {
      device_class: "shade",
      current_position: 60,
      supported_features: 3 + 8 + 16 + 32,
    },
  });
  await card.fitsNarrow();
  await card.doubleText();
});

test("both sliders at 200 % text stay inside the card", async ({ page, baseURL }) => {
  const card = await openCard(page, baseURL, TILT);
  await card.fitsNarrow();
  await card.doubleText();
});

test("the tree of a screen reader names the card, its state and its controls", async ({
  page,
  baseURL,
}) => {
  const card = await openCard(page, baseURL, { ...TILT, state: "opening" });
  const tree = await card.surface.ariaSnapshot();
  for (const part of [
    "Window shade",
    "Opening",
    'button "Open"',
    'button "Stop"',
    'button "Close"',
    'button "Open slats"',
    'button "Close slats"',
    'slider "Position"',
    'slider "Slats"',
  ]) {
    expect(tree).toContain(part);
  }
});
