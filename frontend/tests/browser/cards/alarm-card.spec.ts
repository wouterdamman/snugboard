// The alarm panel card in a real browser (contract 1.4 to 1.7, sections 4 and 8).
import { expect, test } from "../fixtures.ts";
import { CANARY, openCodeCard, THEMES } from "./code-page.ts";

// 1 home, 2 away, 4 night, 8 trigger (never used), 16 custom bypass, 32 vacation
const PANEL = {
  id: "alarm_control_panel.home",
  state: "disarmed",
  name: "Home alarm",
  attributes: { supported_features: 63 },
} as const;
const as = (state: string, attributes: Record<string, unknown> = {}) => ({
  ...PANEL,
  state,
  attributes: { ...PANEL.attributes, ...attributes },
});

const ARMS = [
  ["Arm, home", "alarm_arm_home"],
  ["Arm, away", "alarm_arm_away"],
  ["Arm, night", "alarm_arm_night"],
  ["Arm, vacation", "alarm_arm_vacation"],
  ["Arm, exceptions", "alarm_arm_custom_bypass"],
] as const;

test("each arm button sends its own service after a confirmation, and nothing else", async ({
  page,
  baseURL,
}) => {
  const card = await openCodeCard(page, baseURL, PANEL);
  for (const [index, [name, service]] of ARMS.entries()) {
    await card.press(name);
    await expect(card.dialog).toBeVisible();
    expect(await card.calls()).toHaveLength(index);
    await card.confirm();
    await expect.poll(async () => (await card.calls()).length).toBe(index + 1);
    const call = (await card.calls())[index];
    expect(call?.service).toBe(service);
    expect("data" in (call ?? {})).toBe(false);
    expect(call?.deliberate?.service).toBe(service);
    await expect.poll(() => card.isOpen()).toBe(false);
  }
  expect(await card.callsText()).not.toContain("alarm_trigger");
});

test("only the modes that the panel supports, and never trigger", async ({ page, baseURL }) => {
  const card = await openCodeCard(page, baseURL, as("disarmed", { supported_features: 9 }));
  await expect(card.button("Arm, home")).toBeVisible();
  for (const name of ["Arm, away", "Arm, night", "Arm, vacation", "Arm, exceptions"]) {
    await expect(card.button(name), name).toHaveCount(0);
  }
  await expect(card.surface.getByRole("button", { name: /trigger/i })).toHaveCount(0);
  await page.unroute(`${baseURL}/__card/code.html`);
  for (const features of [undefined, "7", null, -1, 1.5, [1]]) {
    const none = await openCodeCard(
      page,
      baseURL,
      as("disarmed", { supported_features: features }),
    );
    await expect(none.surface.locator(".btn"), String(features)).toHaveCount(0);
    await page.unroute(`${baseURL}/__card/code.html`);
  }
});

test("armed, pending, arming, disarming and triggered offer disarm, and it is sent", async ({
  page,
  baseURL,
}) => {
  const card = await openCodeCard(page, baseURL, as("armed_away"));
  await expect(card.surface.locator(".btn")).toHaveCount(1);
  await card.press("Disarm");
  await expect(card.dialog.locator("h2")).toHaveText("Disarm");
  await card.confirm();
  await expect.poll(async () => (await card.calls()).length).toBe(1);
  expect((await card.calls())[0]?.service).toBe("alarm_disarm");
  for (const state of ["pending", "arming", "disarming", "triggered", "armed_home"]) {
    await card.show(as(state));
    await expect(card.button("Disarm"), state).toBeVisible();
    await expect(card.surface.locator(".btn"), state).toHaveCount(1);
  }
});

test("arming, pending and disarming are never shown as armed", async ({ page, baseURL }) => {
  const card = await openCodeCard(page, baseURL, as("arming"));
  for (const [state, word] of [
    ["arming", "Arming"],
    ["pending", "Pending"],
    ["disarming", "Disarming"],
  ] as const) {
    await card.show(as(state));
    await expect(card.surface).toContainText(word);
    await expect(card.surface).not.toContainText(/Armed/);
    await expect(card.surface.locator(".pill")).toHaveText(new RegExp(word));
  }
  await card.show(as("armed_away"));
  await expect(card.surface).toContainText("Armed, away");
});

test("triggered is an alarm in words, icon and tone", async ({ page, baseURL }) => {
  const card = await openCodeCard(page, baseURL, as("triggered"));
  await expect(card.surface).toHaveAttribute("data-tone", "alarm");
  await expect(card.surface.locator(".pill")).toHaveText(/Triggered/);
  expect(await card.surface.locator(".pill svg").count()).toBe(1);
});

test("an unknown state is 'Not reporting', never disarmed, and has no control", async ({
  page,
  baseURL,
}) => {
  for (const state of ["unavailable", "unknown", "Disarmed", "off", "", null]) {
    const card = await openCodeCard(page, baseURL, as(state as string));
    await expect(card.surface, String(state)).toContainText("Not reporting");
    await expect(card.surface).not.toContainText(/Disarmed|Armed/);
    await expect(card.surface.locator(".btn")).toHaveCount(0);
    await page.unroute(`${baseURL}/__card/code.html`);
  }
});

test("after an accepted call it says 'Sent' until the state changes, and never the new state", async ({
  page,
  baseURL,
}) => {
  const card = await openCodeCard(page, baseURL, PANEL);
  await expect(card.surface).not.toContainText("Sent");
  await card.press("Arm, away");
  await card.confirm();
  await expect(card.surface.locator(".controls .message")).toHaveText("Sent");
  await expect(card.surface).not.toContainText(/Armed/);
  // twenty seconds pass in the shared message line, "Sent" stays: the panel has said nothing
  await page.waitForTimeout(500);
  await expect(card.surface).toContainText("Sent");
  await card.show(as("arming"));
  await expect(card.surface).not.toContainText("Sent");
  await expect(card.surface).toContainText("Arming");
});

test("a call that was refused or had no answer does not say 'Sent'", async ({ page, baseURL }) => {
  const card = await openCodeCard(page, baseURL, PANEL);
  await card.answer("rejected");
  await card.press("Arm, away");
  await card.confirm();
  await expect(card.surface).toContainText("Did not work");
  await expect(card.surface).not.toContainText("Sent");
  await card.answer("no_answer");
  await card.press("Arm, away");
  await card.confirm();
  await expect(card.surface).toContainText("No answer");
  await expect(card.surface).not.toContainText("Sent");
});

test("cancelled sends nothing and says nothing", async ({ page, baseURL }) => {
  const card = await openCodeCard(page, baseURL, PANEL);
  await card.press("Arm, away");
  await card.cancel();
  await expect.poll(() => card.isOpen()).toBe(false);
  expect(await card.calls()).toEqual([]);
  await expect(card.surface).not.toContainText("Sent");
});

test("old, offline and loading: nothing is sent", async ({ page, baseURL }) => {
  const card = await openCodeCard(page, baseURL, PANEL, {
    freshness: "stale",
    connection: "offline",
  });
  await expect(card.button("Arm, away")).toHaveAttribute("aria-disabled", "true");
  await card.button("Arm, away").click({ force: true });
  await card.show(PANEL, { freshness: "loading" });
  await expect(card.dialog).toBeHidden();
  expect(await card.calls()).toEqual([]);
});

test("busy: a second tap does nothing", async ({ page, baseURL }) => {
  const card = await openCodeCard(page, baseURL, PANEL);
  await card.answer("hang");
  await card.press("Arm, away");
  await card.confirm();
  await expect.poll(async () => (await card.calls()).length).toBe(1);
  await card.button("Arm, home").click({ force: true });
  await page.waitForTimeout(150);
  expect(await card.calls()).toHaveLength(1);
  await card.release();
});

test("a number code: asked for disarm, and for arm unless the panel says it is not needed", async ({
  page,
  baseURL,
}) => {
  const required = as("disarmed", { code_format: "number", code_arm_required: true });
  const card = await openCodeCard(page, baseURL, required);
  await card.press("Arm, away");
  await expect(card.field).toHaveAttribute("inputmode", "numeric");
  await card.field.click();
  await page.keyboard.type(CANARY);
  await card.confirm();
  await expect.poll(async () => (await card.calls()).length).toBe(1);
  expect((await card.calls())[0]?.data).toEqual({ code: CANARY });
  expect(await card.find(CANARY)).toEqual([]);
  await expect(card.surface).toContainText("Sent");

  await card.show(as("armed_away", { code_format: "text" }));
  await card.press("Disarm");
  await expect(card.field).toHaveAttribute("inputmode", "text");
  await card.field.click();
  await page.keyboard.type(CANARY);
  await card.confirm();
  await expect.poll(async () => (await card.calls()).length).toBe(2);
  expect((await card.calls())[1]?.service).toBe("alarm_disarm");
  expect((await card.calls())[1]?.data).toEqual({ code: CANARY });
  expect(await card.find(CANARY)).toEqual([]);

  await card.show(as("disarmed", { code_format: "number", code_arm_required: false }));
  await card.press("Arm, away");
  await expect(card.dialog).toBeVisible();
  expect(await card.dialog.locator("input").count()).toBe(0);
  await card.cancel();
  await card.show(as("disarmed", { code_format: "pin" }));
  await card.press("Arm, away");
  await expect(card.dialog).toBeVisible();
  expect(await card.dialog.locator("input").count()).toBe(0);
});

test("the keyboard opens the dialog, and a hostile name stays text", async ({ page, baseURL }) => {
  const card = await openCodeCard(page, baseURL, {
    ...PANEL,
    name: '<img src=x onerror="document.title=1"> Alarm\u202e',
  });
  await card.button("Arm, away").focus();
  await page.keyboard.press("Enter");
  await expect(card.dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(card.button("Arm, away")).toBeFocused();
  expect(await card.surface.locator("img").count()).toBe(0);
  expect(await page.title()).toBe("Card");
  expect(await card.calls()).toEqual([]);
});

test("a panel that changed days ago says when, never that it is fine", async ({
  page,
  baseURL,
}) => {
  const card = await openCodeCard(page, baseURL, { ...PANEL, changedAgo: 3 * 24 * 3600 * 1000 });
  await expect(card.surface).toContainText("Last changed 3 days ago");
});

for (const theme of THEMES) {
  for (const state of ["disarmed", "armed_away", "arming", "triggered", "unavailable"]) {
    test(`axe: no violations in ${theme}, state ${state}`, async ({ page, baseURL }) => {
      const card = await openCodeCard(page, baseURL, as(state), { theme });
      await card.axe();
    });
  }
}

for (const language of ["en", "nl"]) {
  test(`150 px wide, and with text at 200 %, in ${language}`, async ({ page, baseURL }) => {
    const card = await openCodeCard(
      page,
      baseURL,
      { ...PANEL, name: "Home alarm of the long wall" },
      { language },
    );
    await card.fitsNarrow();
    await card.doubleText();
    await expect(card.surface).toContainText(language === "nl" ? "Uit" : "Disarmed");
  });
}

test("the tree of a screen reader", async ({ page, baseURL }) => {
  const card = await openCodeCard(page, baseURL, PANEL);
  const tree = await card.surface.ariaSnapshot();
  for (const part of ["Home alarm", "Disarmed", 'button "Arm, home"', 'button "Arm, away"']) {
    expect(tree).toContain(part);
  }
});

test("a new action ends 'Sent', so it never stands next to 'Did not work'", async ({
  page,
  baseURL,
}) => {
  const card = await openCodeCard(page, baseURL, PANEL);
  await card.press("Arm, away");
  await card.confirm();
  await expect(card.surface).toContainText("Sent");
  await card.answer("rejected");
  await card.press("Arm, home");
  await expect(card.surface).not.toContainText("Sent");
  await card.confirm();
  await expect(card.surface).toContainText("Did not work");
  await expect(card.surface).not.toContainText("Sent");
});

test("'Sent' ends on old data, and does not come back after the reconnect", async ({
  page,
  baseURL,
}) => {
  const card = await openCodeCard(page, baseURL, PANEL);
  await card.press("Arm, away");
  await card.confirm();
  await expect(card.surface).toContainText("Sent");
  // Only the connection changes: the same panel, in the same state, since the same moment.
  const setHome = (over: Record<string, string>) =>
    page.evaluate((change) => {
      const shell = document
        .querySelector("snugboard-code-preview")
        ?.shadowRoot?.querySelector("snugboard-card") as HTMLElement & { home: object };
      shell.home = { ...shell.home, ...change };
    }, over);
  await setHome({ freshness: "stale", connection: "offline" });
  await expect(card.surface).toContainText("Offline");
  await expect(card.surface).not.toContainText("Sent");
  await setHome({ freshness: "live", connection: "connected" });
  await expect(card.surface).toContainText("Disarmed");
  await expect(card.surface).not.toContainText("Sent");
});
