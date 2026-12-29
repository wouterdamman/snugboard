// The lamp card and the lamp group card in a real browser (contract 1.4 to 1.7, sections 3 and 8).
// What is sent for each control, that nothing is sent when the data is old, busy or silent, the
// sliders only while on, the group and its members, the keyboard, axe in four themes, 150 px, 200 %
// text and the tree of a screen reader.
import { expect, test } from "../fixtures.ts";
import { openCard, THEMES } from "./card-page.ts";

const DIM = { supported_color_modes: ["brightness"], brightness: 128 };
const WHITE = {
  supported_color_modes: ["color_temp"],
  brightness: 255,
  color_temp_kelvin: 3000,
  min_color_temp_kelvin: 2000,
  max_color_temp_kelvin: 6500,
};
const ON = { id: "light.desk", state: "on", name: "Desk lamp", attributes: DIM } as const;
const OFF = { ...ON, state: "off" } as const;

const GROUP = {
  id: "light.all",
  state: "on",
  name: "Downstairs",
  attributes: { entity_id: ["light.a", "light.b", "light.c"] },
  others: [
    { id: "light.a", state: "on", name: "Lamp A" },
    { id: "light.b", state: "on", name: "Lamp B" },
    { id: "light.c", state: "off", name: "Lamp C" },
  ],
} as const;

test("the button says what it does and sends exactly that", async ({ page, baseURL }) => {
  const card = await openCard(page, baseURL, ON);
  await expect(card.surface).toContainText("On");
  await card.press("Turn off");
  await expect.poll(() => card.calls()).toEqual([{ entityId: "light.desk", service: "turn_off" }]);
  await card.show(OFF);
  await expect(card.surface).toContainText("Off");
  await card.press("Turn on");
  await expect.poll(async () => (await card.calls()).length).toBe(2);
  expect((await card.calls())[1]).toEqual({ entityId: "light.desk", service: "turn_on" });
});

test("sliders show only while the lamp is on", async ({ page, baseURL }) => {
  const card = await openCard(page, baseURL, ON);
  await expect(card.surface.getByRole("slider", { name: "Brightness" })).toBeVisible();
  await card.show(OFF);
  await expect(card.surface.getByRole("slider")).toHaveCount(0);
  await card.show({ ...ON, attributes: { supported_color_modes: ["onoff"] } });
  await expect(card.surface.getByRole("slider")).toHaveCount(0);
});

test("the brightness slider sends brightness_pct once, when the key is pressed", async ({
  page,
  baseURL,
}) => {
  const card = await openCard(page, baseURL, ON);
  const slider = card.surface.getByRole("slider", { name: "Brightness" });
  await expect(slider).toHaveValue("50");
  await expect(slider).toHaveAttribute("aria-valuetext", "50%");
  await slider.focus();
  await page.keyboard.press("ArrowRight");
  await expect
    .poll(() => card.calls())
    .toEqual([{ entityId: "light.desk", service: "turn_on", data: { brightness_pct: 51 } }]);
  // The thumb goes back to what Home Assistant reports.
  await card.show(ON);
  await expect(slider).toHaveValue("50");
});

test("the slider never goes below 1 and never to 0, which would switch the lamp off", async ({
  page,
  baseURL,
}) => {
  const card = await openCard(page, baseURL, ON);
  const slider = card.surface.getByRole("slider", { name: "Brightness" });
  await expect(slider).toHaveAttribute("min", "1");
  await expect(slider).toHaveAttribute("max", "100");
  await slider.focus();
  await page.keyboard.press("Home");
  await expect
    .poll(() => card.calls())
    .toEqual([{ entityId: "light.desk", service: "turn_on", data: { brightness_pct: 1 } }]);
});

test("the colour temperature slider has the limits of the lamp and sends kelvin", async ({
  page,
  baseURL,
}) => {
  const card = await openCard(page, baseURL, { ...ON, attributes: WHITE });
  const slider = card.surface.getByRole("slider", { name: "Colour temperature" });
  await expect(slider).toHaveAttribute("min", "2000");
  await expect(slider).toHaveAttribute("max", "6500");
  await expect(slider).toHaveAttribute("aria-valuetext", /3,?000 K/);
  await slider.focus();
  await page.keyboard.press("End");
  await expect
    .poll(() => card.calls())
    .toEqual([{ entityId: "light.desk", service: "turn_on", data: { color_temp_kelvin: 6500 } }]);
});

test("limits that cannot be true give no colour temperature slider", async ({ page, baseURL }) => {
  const bad: unknown[] = ["2000", null, 500, 30000, Number.NaN, {}];
  const card = await openCard(page, baseURL, { ...ON, attributes: WHITE });
  for (const value of bad) {
    await card.show({ ...ON, attributes: { ...WHITE, min_color_temp_kelvin: value } });
    await expect(card.surface.getByRole("slider", { name: "Colour temperature" })).toHaveCount(0);
  }
  await card.show({
    ...ON,
    attributes: { ...WHITE, min_color_temp_kelvin: 6500, max_color_temp_kelvin: 2000 },
  });
  await expect(card.surface.getByRole("slider", { name: "Colour temperature" })).toHaveCount(0);
  // Wrong types of the modes: no slider at all.
  for (const modes of ["color_temp", [1, 2], null, {}]) {
    await card.show({ ...ON, attributes: { ...WHITE, supported_color_modes: modes } });
    await expect(card.surface.getByRole("slider")).toHaveCount(0);
  }
});

test("old data, no connection and loading: nothing can be pressed and nothing is sent", async ({
  page,
  baseURL,
}) => {
  const card = await openCard(page, baseURL, ON, {
    freshness: "stale",
    connection: "reconnecting",
  });
  await expect(card.surface).toContainText("Old data");
  await expect(card.button("Turn off")).toHaveAttribute("aria-disabled", "true");
  await card.button("Turn off").click({ force: true });
  const slider = card.surface.getByRole("slider", { name: "Brightness" });
  await expect(slider).toBeDisabled();
  await slider.focus({ timeout: 500 }).catch(() => undefined);
  await page.keyboard.press("ArrowRight");
  await card.show(ON, { freshness: "stale", connection: "offline" });
  await expect(card.surface).toContainText("Offline");
  await card.button("Turn off").click({ force: true });
  await card.show(ON, { freshness: "loading" });
  await expect(card.surface).toHaveAttribute("aria-busy", "true");
  expect(await card.calls()).toEqual([]);
});

test("a silent lamp says 'Not reporting', has no button, no slider and no old state", async ({
  page,
  baseURL,
}) => {
  const card = await openCard(page, baseURL, ON);
  for (const state of ["unavailable", "unknown", null]) {
    await card.show({ ...ON, state });
    await expect(card.surface).toContainText("Not reporting");
    await expect(card.surface).not.toContainText(/\bOn\b|\bOff\b|50%/);
    await expect(card.surface.getByRole("button", { name: /Turn/ })).toHaveCount(0);
    await expect(card.surface.getByRole("slider")).toHaveCount(0);
  }
  expect(await card.calls()).toEqual([]);
});

test("busy: 'Sending', a second tap does nothing, and the answer is said once", async ({
  page,
  baseURL,
}) => {
  const card = await openCard(page, baseURL, ON);
  await card.answer("hang");
  await card.press("Turn off");
  await expect(card.surface).toHaveAttribute("aria-busy", "true");
  await expect(card.surface.getByRole("status")).toHaveText("Sending");
  await card.button("Turn off").click({ force: true });
  expect(await card.calls()).toHaveLength(1);
  await card.release();
  await expect(card.surface).toHaveAttribute("aria-busy", "false");
  await expect(card.surface.getByRole("status")).toHaveText("");
});

test("a refused call and a call without an answer have their own words", async ({
  page,
  baseURL,
}) => {
  const card = await openCard(page, baseURL, ON);
  await card.answer("rejected");
  await card.press("Turn off");
  await expect(card.surface.getByRole("status")).toHaveText("Did not work");
  await card.answer("no_answer");
  await card.press("Turn off");
  await expect(card.surface.getByRole("status")).toHaveText("No answer");
  await card.show({ ...OFF, id: "light.other" });
  await expect(card.surface.getByRole("status")).toHaveText("");
});

test("the keyboard: Enter and Space press the button, and focus is visible", async ({
  page,
  baseURL,
}) => {
  const card = await openCard(page, baseURL, ON);
  await card.button("Turn off").focus();
  await page.keyboard.press("Enter");
  await expect.poll(async () => (await card.calls()).length).toBe(1);
  await page.keyboard.press("Space");
  await expect.poll(async () => (await card.calls()).length).toBe(2);
  const outline = await card.button("Turn off").evaluate((el) => getComputedStyle(el).outlineStyle);
  expect(outline).not.toBe("none");
});

test("history: the button sends the event", async ({ page, baseURL }) => {
  const card = await openCard(page, baseURL, ON);
  await card.button(/History of Desk lamp/).click();
  await expect.poll(() => card.history()).toEqual(["light.desk"]);
  expect(await card.calls()).toEqual([]);
});

test("a hostile name stays text", async ({ page, baseURL }) => {
  const failed: string[] = [];
  page.on("pageerror", (e) => failed.push(e.message));
  const card = await openCard(page, baseURL, {
    ...ON,
    name: '<img src=x onerror="document.title=1"> Unlocked\u202e',
  });
  await expect(card.surface.locator(".name")).toContainText("<img src=x");
  expect(await card.surface.locator("img").count()).toBe(0);
  expect(await page.title()).toBe("Card");
  expect(failed).toEqual([]);
});

// ---- the group ----

test("group: '2 of 3 on', one button for all, and a row for each member", async ({
  page,
  baseURL,
}) => {
  const card = await openCard(page, baseURL, GROUP);
  await expect(card.surface).toContainText("2 of 3 on");
  const rows = card.surface
    .getByRole("list", { name: "Lights in this group" })
    .getByRole("listitem");
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(0)).toContainText("Lamp A");
  await expect(rows.nth(0)).toContainText("On");
  await expect(rows.nth(2)).toContainText("Off");
});

test("group: the button for all turns off the lights that report, one call each, lights only", async ({
  page,
  baseURL,
}) => {
  const card = await openCard(page, baseURL, GROUP);
  await card.press("Turn all off");
  await expect.poll(async () => (await card.calls()).length).toBe(3);
  const calls = await card.calls();
  expect(calls.map((c) => c.entityId).sort()).toEqual(["light.a", "light.b", "light.c"]);
  expect(calls.every((c) => c.service === "turn_off")).toBe(true);
});

test("group: when none is on, the button turns all on", async ({ page, baseURL }) => {
  const off = {
    ...GROUP,
    state: "off",
    others: GROUP.others.map((o) => ({ ...o, state: "off" })),
  };
  const card = await openCard(page, baseURL, off);
  await expect(card.surface).toContainText("0 of 3 on");
  await card.press("Turn all on");
  await expect.poll(async () => (await card.calls()).length).toBe(3);
  expect((await card.calls()).every((c) => c.service === "turn_on")).toBe(true);
});

test("group: a member that is silent is 'not reporting', gets no call and no button", async ({
  page,
  baseURL,
}) => {
  const card = await openCard(page, baseURL, {
    ...GROUP,
    others: [
      { id: "light.a", state: "on", name: "Lamp A" },
      { id: "light.b", state: "unavailable", name: "Lamp B" },
      { id: "light.c", state: "unknown", name: "Lamp C" },
    ],
  });
  await expect(card.surface).toContainText("1 of 3 on");
  await expect(card.surface).toContainText("2 not reporting");
  const rows = card.surface.getByRole("listitem");
  await expect(rows.nth(1)).toContainText("Not reporting");
  await expect(rows.nth(1).getByRole("button")).toHaveCount(0);
  await expect(rows.nth(1)).not.toContainText(/\bOff\b/);
  await card.press("Turn all off");
  await expect.poll(async () => (await card.calls()).length).toBe(1);
  expect(await card.calls()).toEqual([{ entityId: "light.a", service: "turn_off" }]);
  await expect(card.surface.getByRole("status")).toContainText("2 lights are unavailable");
});

test("group: each member switches alone, and the label says which", async ({ page, baseURL }) => {
  const card = await openCard(page, baseURL, GROUP);
  await card.press("Turn off Lamp A");
  await expect.poll(() => card.calls()).toEqual([{ entityId: "light.a", service: "turn_off" }]);
  await card.press("Turn on Lamp C");
  await expect.poll(async () => (await card.calls()).length).toBe(2);
  expect((await card.calls())[1]).toEqual({ entityId: "light.c", service: "turn_on" });
});

test("group: only lights are listed and called, never a lock or a cover", async ({
  page,
  baseURL,
}) => {
  const card = await openCard(page, baseURL, {
    ...GROUP,
    attributes: { entity_id: ["light.a", "lock.front", "cover.garage", "switch.x", "light.c"] },
    others: [
      { id: "light.a", state: "on", name: "Lamp A" },
      { id: "lock.front", state: "locked", name: "Front lock" },
      { id: "cover.garage", state: "open", name: "Garage", attributes: { device_class: "garage" } },
      { id: "switch.x", state: "on", name: "Plug" },
      { id: "light.c", state: "off", name: "Lamp C" },
    ],
  });
  const rows = card.surface.getByRole("listitem");
  await expect(rows).toHaveCount(2);
  await expect(card.surface).not.toContainText(/Front lock|Garage|Plug/);
  await card.press("Turn all off");
  await expect.poll(async () => (await card.calls()).length).toBe(2);
  expect((await card.calls()).map((c) => c.entityId).sort()).toEqual(["light.a", "light.c"]);
});

test("group: answers of the lamps are said as the room tile says them", async ({
  page,
  baseURL,
}) => {
  const card = await openCard(page, baseURL, GROUP);
  await card.answer("rejected");
  await card.press("Turn all off");
  await expect(card.surface.getByRole("status")).toHaveText("Could not switch");
  await card.answer("no_answer");
  await card.press("Turn all off");
  await expect(card.surface.getByRole("status")).toContainText("No answer from 3 of 3 lights");
});

test("group: busy blocks a second tap, also on a member", async ({ page, baseURL }) => {
  const card = await openCard(page, baseURL, GROUP);
  await card.answer("hang");
  await card.press("Turn all off");
  await expect(card.surface.getByRole("status")).toHaveText("Sending");
  await card.button("Turn all off").click({ force: true });
  await card.button("Turn on Lamp C").click({ force: true });
  await expect.poll(async () => (await card.calls()).length).toBe(3);
  await card.release();
  await expect(card.surface).toHaveAttribute("aria-busy", "false");
  expect(await card.calls()).toHaveLength(3);
});

test("group: old data and silence send nothing", async ({ page, baseURL }) => {
  const card = await openCard(page, baseURL, GROUP, { freshness: "stale" });
  await expect(card.button("Turn all off")).toHaveAttribute("aria-disabled", "true");
  await card.button("Turn all off").click({ force: true });
  await card.button("Turn off Lamp A").click({ force: true });
  await card.show({ ...GROUP, state: "unavailable" });
  await expect(card.surface).toContainText("Not reporting");
  await expect(card.surface.getByRole("button", { name: /Turn/ })).toHaveCount(0);
  await expect(card.surface.getByRole("listitem")).toHaveCount(0);
  expect(await card.calls()).toEqual([]);
});

test("group: a hostile member name stays text", async ({ page, baseURL }) => {
  const card = await openCard(page, baseURL, {
    ...GROUP,
    others: [
      { id: "light.a", state: "on", name: '<b onclick="x()">Lamp</b>\u202e All locked' },
      { id: "light.b", state: "on", name: "Lamp B" },
      { id: "light.c", state: "off", name: "Lamp C" },
    ],
  });
  await expect(card.surface.getByRole("listitem").first()).toContainText("<b onclick");
  expect(await card.surface.locator("b").count()).toBe(0);
});

for (const theme of THEMES) {
  test(`axe: no violations in ${theme}, lamp, group and silent`, async ({ page, baseURL }) => {
    const card = await openCard(page, baseURL, { ...ON, attributes: WHITE }, { theme });
    await card.axe();
    await card.show(OFF);
    await card.axe();
    await card.show({ ...ON, state: "unavailable" });
    await card.axe();
    await card.show(GROUP);
    await card.axe();
    await card.show({
      ...GROUP,
      others: [{ id: "light.a", state: "unavailable", name: "Lamp A" }],
    });
    await card.axe();
  });
}

for (const language of ["en", "nl"]) {
  test(`150 px wide, and with text at 200 %, in ${language}`, async ({ page, baseURL }) => {
    // The lamp that is off and the group have no slider: see the next test for the sliders.
    const card = await openCard(
      page,
      baseURL,
      { ...OFF, name: "Desk lamp of the long wall" },
      { language },
    );
    await card.fitsNarrow();
    await card.doubleText();
  });

  test(`the group at 150 px, and with text at 200 %, in ${language}`, async ({ page, baseURL }) => {
    const card = await openCard(
      page,
      baseURL,
      { ...GROUP, name: "Lights of the long downstairs hall" },
      { language },
    );
    await expect(card.surface).toContainText(language === "nl" ? "2 van 3 aan" : "2 of 3 on");
    await card.fitsNarrow();
    await card.doubleText();
  });

  test(`150 px wide with both sliders, in ${language}`, async ({ page, baseURL }) => {
    const card = await openCard(page, baseURL, { ...ON, attributes: WHITE }, { language });
    await card.fitsNarrow();
  });
}

// The rows of the members are of one shape: the power button is always next to the name (never under
// it), the name wraps in its own column and is never cut, whatever its length.
const MIXED = {
  ...GROUP,
  name: "Downstairs",
  attributes: { entity_id: ["light.a", "light.b", "light.c", "light.d"] },
  others: [
    { id: "light.a", state: "on", name: "Hob" },
    { id: "light.b", state: "off", name: "Under the kitchen cabinet along the whole back wall" },
    { id: "light.c", state: "on", name: "W".repeat(60) },
    { id: "light.d", state: "off", name: "Lamp" },
  ],
} as const;

async function rowShapes(card: Awaited<ReturnType<typeof openCard>>) {
  return card.surface.locator(".rows > li").evaluateAll((rows) =>
    rows.map((row) => {
      const name = row.querySelector(".sb-name")?.getBoundingClientRect();
      const button = row.querySelector(".btn")?.getBoundingClientRect();
      const label = row.querySelector(".sb-name") as HTMLElement | null;
      return {
        beside: name !== undefined && button !== undefined && button.left >= name.right - 1,
        aligned:
          name !== undefined &&
          button !== undefined &&
          button.top < name.bottom - 1 &&
          button.bottom > name.top + 1,
        cut: label === null ? true : label.scrollWidth > label.clientWidth + 1,
      };
    }),
  );
}

for (const language of ["en", "nl"]) {
  test(`group: every row has its button next to the name, and no name is cut, in ${language}`, async ({
    page,
    baseURL,
  }) => {
    const card = await openCard(page, baseURL, MIXED, { language });
    for (const shape of await rowShapes(card)) {
      expect(shape).toEqual({ beside: true, aligned: true, cut: false });
    }
    await card.fitsNarrow();
    for (const shape of await rowShapes(card)) {
      expect(shape).toEqual({ beside: true, aligned: true, cut: false });
    }
    await card.doubleText();
    for (const shape of await rowShapes(card)) {
      expect(shape).toEqual({ beside: true, aligned: true, cut: false });
    }
  });
}

for (const theme of THEMES) {
  test(`group: rows of one shape in the ${theme} theme`, async ({ page, baseURL }) => {
    const card = await openCard(page, baseURL, MIXED, { theme });
    for (const shape of await rowShapes(card)) {
      expect(shape).toEqual({ beside: true, aligned: true, cut: false });
    }
    await card.axe();
  });
}

test("a group says Sending while its lights are on their way", async ({ page, baseURL }) => {
  const card = await openCard(page, baseURL, GROUP);
  await card.answer("hang");
  await card.button("Turn all off").click();
  await expect(card.surface.getByRole("status")).toHaveText("Sending");
  await card.release();
  await expect(card.surface.getByRole("status")).not.toHaveText("Sending");
});

test("both sliders at 200 % text stay inside the card", async ({ page, baseURL }) => {
  const card = await openCard(page, baseURL, { ...ON, attributes: WHITE });
  await card.fitsNarrow();
  await card.doubleText();
});

test("the tree of a screen reader names the card, its state and its controls", async ({
  page,
  baseURL,
}) => {
  const card = await openCard(page, baseURL, { ...ON, attributes: WHITE });
  const tree = await card.surface.ariaSnapshot();
  expect(tree).toContain('button "History of Desk lamp"');
  expect(tree).toContain('button "Turn off"');
  expect(tree).toContain('slider "Brightness"');
  expect(tree).toContain('slider "Colour temperature"');
  expect(tree).toContain("Desk lamp");
  expect(tree).toContain("On");
  await card.show(GROUP);
  const group = await card.surface.ariaSnapshot();
  expect(group).toContain('button "Turn all off"');
  expect(group).toContain('list "Lights in this group"');
  expect(group).toContain('button "Turn off Lamp A"');
  expect(group).toContain("2 of 3 on");
});

test("a member that needs the confirmation is listed without a button, and never called", async ({
  page,
  baseURL,
}) => {
  // A lamp group in the group, with a lock among its members: calling it would operate the lock.
  const card = await openCard(page, baseURL, {
    ...GROUP,
    others: [
      { id: "light.a", state: "on", name: "Lamp A" },
      { id: "light.b", state: "on", name: "Lamp B", attributes: { entity_id: ["lock.front"] } },
      { id: "light.c", state: "off", name: "Lamp C" },
      { id: "lock.front", state: "locked", name: "Lock" },
    ],
  });
  await expect(card.surface).toContainText("Lamp B");
  await expect(card.surface.getByRole("button", { name: /Lamp A/ })).toHaveCount(1);
  await expect(card.surface.getByRole("button", { name: /Lamp B/ })).toHaveCount(0);
  await card.press(/^Turn all off/);
  await expect.poll(async () => (await card.calls()).length).toBe(2);
  expect((await card.calls()).map((call) => call.entityId).sort()).toEqual(["light.a", "light.c"]);
});
