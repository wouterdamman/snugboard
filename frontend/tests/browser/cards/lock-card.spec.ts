// The lock card in a real browser (contract 1.4 to 1.7, sections 4 and 8): what is sent for each
// control after confirming, and that nothing is sent before, when cancelled, busy, old, offline or
// silent.
import { expect, test } from "../fixtures.ts";
import { CANARY, openCodeCard, THEMES } from "./code-page.ts";

const LOCKED = { id: "lock.door", state: "locked", name: "Front door" } as const;
const UNLOCKED = { ...LOCKED, state: "unlocked" } as const;

test("unlock: nothing is sent until the person confirms, then exactly one call", async ({
  page,
  baseURL,
}) => {
  const card = await openCodeCard(page, baseURL, LOCKED);
  await expect(card.surface).toContainText("Locked");
  await card.press("Unlock");
  await expect(card.dialog).toBeVisible();
  await expect(card.dialog.locator(".kind")).toHaveText("Lock");
  await expect(card.dialog.locator("h2")).toHaveText("Unlock");
  expect(await card.calls()).toEqual([]);
  await card.confirm();
  await expect.poll(async () => (await card.calls()).length).toBe(1);
  const [call] = await card.calls();
  expect(call?.entityId).toBe("lock.door");
  expect(call?.service).toBe("unlock");
  expect("data" in (call ?? {})).toBe(false);
  expect(call?.deliberate?.service).toBe("unlock");
  // the card never draws the state that it expects
  await expect(card.surface).toContainText("Locked");
  await expect(card.surface).not.toContainText("Unlocked");
  await card.show(UNLOCKED);
  await expect(card.surface).toContainText("Unlocked");
});

test("lock: sends 'lock' and no other service", async ({ page, baseURL }) => {
  const card = await openCodeCard(page, baseURL, UNLOCKED);
  await expect(card.button("Unlock")).toHaveCount(0);
  await card.press("Lock");
  await card.confirm();
  await expect.poll(async () => (await card.calls()).length).toBe(1);
  expect((await card.calls())[0]?.service).toBe("lock");
});

test("cancelled, Escape and the backdrop send nothing", async ({ page, baseURL }) => {
  const card = await openCodeCard(page, baseURL, LOCKED);
  await card.press("Unlock");
  await card.cancel();
  await expect.poll(() => card.isOpen()).toBe(false);
  await card.press("Unlock");
  await page.keyboard.press("Escape");
  await expect.poll(() => card.isOpen()).toBe(false);
  await card.press("Unlock");
  await card.armed();
  await page.mouse.click(2, 2);
  await expect.poll(() => card.isOpen()).toBe(false);
  expect(await card.calls()).toEqual([]);
  await expect(card.surface.getByRole("status")).toHaveText("");
});

test("'open the latch' is a control of its own, and only when the lock can", async ({
  page,
  baseURL,
}) => {
  const plain = await openCodeCard(page, baseURL, LOCKED);
  await expect(plain.button("Open the latch")).toHaveCount(0);
  await page.unroute(`${baseURL}/__card/code.html`);
  for (const features of [1, 3, 5]) {
    const card = await openCodeCard(page, baseURL, {
      ...LOCKED,
      attributes: { supported_features: features },
    });
    await expect(card.button("Open the latch")).toBeVisible();
    await expect(card.button("Unlock")).toBeVisible();
    await card.press("Open the latch");
    await expect(card.dialog.locator("h2")).toHaveText("Open the latch");
    await card.confirm();
    await expect.poll(async () => (await card.calls()).length).toBe(1);
    expect((await card.calls())[0]?.service).toBe("open");
    await page.unroute(`${baseURL}/__card/code.html`);
  }
  // wrong types for the flags: not supported
  for (const features of ["1", null, 1.5, -1, [1], {}, true, Number.NaN, 2]) {
    const card = await openCodeCard(page, baseURL, {
      ...LOCKED,
      attributes: { supported_features: features },
    });
    await expect(card.button("Open the latch"), String(features)).toHaveCount(0);
    await page.unroute(`${baseURL}/__card/code.html`);
  }
});

test("jammed has the alarm tone and offers both ways, each through the dialog", async ({
  page,
  baseURL,
}) => {
  const card = await openCodeCard(page, baseURL, { ...LOCKED, state: "jammed" });
  await expect(card.surface).toHaveAttribute("data-tone", "alarm");
  await expect(card.surface).toContainText("Jammed");
  await expect(card.button(/^Lock$/)).toBeVisible();
  await expect(card.button("Unlock")).toBeVisible();
  await card.press(/^Lock$/);
  await expect(card.dialog).toBeVisible();
  expect(await card.calls()).toEqual([]);
});

test("locking and unlocking are shown as they are", async ({ page, baseURL }) => {
  const card = await openCodeCard(page, baseURL, { ...LOCKED, state: "unlocking" });
  await expect(card.surface).toContainText("Unlocking");
  await expect(card.surface).not.toContainText(/^Locked/);
  await card.show({ ...LOCKED, state: "locking" });
  await expect(card.surface).toContainText("Locking");
});

test("a silent lock never looks locked, and has no control", async ({ page, baseURL }) => {
  for (const state of ["unavailable", "unknown", null]) {
    const card = await openCodeCard(page, baseURL, { ...LOCKED, state });
    await expect(card.surface).toContainText("Not reporting");
    await expect(card.surface).toHaveAttribute("data-tone", "attention");
    await expect(card.surface).not.toContainText(/Locked|Unlocked/);
    await expect(card.surface.locator(".btn")).toHaveCount(0);
    expect(await card.calls()).toEqual([]);
    await page.unroute(`${baseURL}/__card/code.html`);
  }
});

test("old data, offline and loading: nothing can be pressed, nothing is sent", async ({
  page,
  baseURL,
}) => {
  const card = await openCodeCard(page, baseURL, LOCKED, {
    freshness: "stale",
    connection: "reconnecting",
  });
  await expect(card.surface).toContainText("Old data");
  await expect(card.button("Unlock")).toHaveAttribute("aria-disabled", "true");
  await card.button("Unlock").click({ force: true });
  await card.show(LOCKED, { freshness: "stale", connection: "offline" });
  await expect(card.surface).toContainText("Offline");
  await card.button("Unlock").click({ force: true });
  await card.show(LOCKED, { freshness: "loading" });
  await expect(card.surface).toHaveAttribute("aria-busy", "true");
  await expect(card.dialog).toBeHidden();
  expect(await card.calls()).toEqual([]);
});

test("busy: 'Sending', a second tap does nothing", async ({ page, baseURL }) => {
  const card = await openCodeCard(page, baseURL, LOCKED);
  await card.answer("hang");
  await card.press("Unlock");
  await card.confirm();
  await expect.poll(async () => (await card.calls()).length).toBe(1);
  await card.button("Unlock").click({ force: true });
  await page.waitForTimeout(150);
  expect(await card.calls()).toHaveLength(1);
  await card.release();
  await expect(card.surface).toHaveAttribute("aria-busy", "false");
});

test("a call that is refused and one with no answer have their own words", async ({
  page,
  baseURL,
}) => {
  const card = await openCodeCard(page, baseURL, LOCKED);
  await card.answer("rejected");
  await card.press("Unlock");
  await card.confirm();
  await expect(card.surface.getByRole("status")).toHaveText("Did not work");
  await card.answer("no_answer");
  await card.press("Unlock");
  await card.confirm();
  await expect(card.surface.getByRole("status")).toHaveText("No answer");
});

test("a lock that asks for a code gets the field, and the canary goes into the call only", async ({
  page,
  baseURL,
}) => {
  const card = await openCodeCard(page, baseURL, {
    ...LOCKED,
    attributes: { code_format: "^\\d{4}$", supported_features: 1 },
  });
  for (const [name, service] of [
    ["Unlock", "unlock"],
    ["Open the latch", "open"],
  ] as const) {
    await card.press(name);
    await card.field.click();
    await page.keyboard.type(CANARY);
    await card.confirm();
    await expect.poll(async () => (await card.calls()).length).toBeGreaterThan(0);
    const last = (await card.calls()).at(-1);
    expect(last?.service).toBe(service);
    expect(last?.data).toEqual({ code: CANARY });
    expect(await card.find(CANARY)).toEqual([]);
  }
});

test("the keyboard: Enter and Space open the dialog, and the focus comes back", async ({
  page,
  baseURL,
}) => {
  const card = await openCodeCard(page, baseURL, LOCKED);
  await card.button("Unlock").focus();
  await page.keyboard.press("Enter");
  await expect(card.dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect.poll(() => card.isOpen()).toBe(false);
  await expect(card.button("Unlock")).toBeFocused();
  await page.keyboard.press("Space");
  await expect(card.dialog).toBeVisible();
  await page.keyboard.press("Escape");
  expect(await card.calls()).toEqual([]);
  const outline = await card.button("Unlock").evaluate((el) => getComputedStyle(el).outlineStyle);
  expect(outline).not.toBe("none");
});

test("a lock that changed days ago says when, never that it is fine", async ({ page, baseURL }) => {
  const card = await openCodeCard(page, baseURL, { ...LOCKED, changedAgo: 3 * 24 * 3600 * 1000 });
  await expect(card.surface).toContainText("Last changed 3 days ago");
  await expect(card.surface).not.toContainText(/fine|safe|secure/i);
});

test("a hostile name stays text", async ({ page, baseURL }) => {
  const card = await openCodeCard(page, baseURL, {
    ...LOCKED,
    name: '<img src=x onerror="document.title=1"> Locked\u202e',
  });
  await expect(card.surface.locator(".name")).toContainText("<img src=x");
  expect(await card.surface.locator("img").count()).toBe(0);
  expect(await page.title()).toBe("Card");
});

for (const theme of THEMES) {
  for (const state of ["locked", "unlocked", "jammed", "unlocking", "unavailable"]) {
    test(`axe: no violations in ${theme}, state ${state}`, async ({ page, baseURL }) => {
      const card = await openCodeCard(
        page,
        baseURL,
        { ...LOCKED, state, attributes: { supported_features: 1 } },
        { theme },
      );
      await card.axe();
    });
  }
}

for (const language of ["en", "nl"]) {
  test(`150 px wide, and with text at 200 %, in ${language}`, async ({ page, baseURL }) => {
    const card = await openCodeCard(
      page,
      baseURL,
      { ...LOCKED, name: "Front door of the long wall", attributes: { supported_features: 1 } },
      { language },
    );
    await card.fitsNarrow();
    await card.doubleText();
    await expect(card.surface).toContainText(language === "nl" ? "Vergrendeld" : "Locked");
  });
}

test("the tree of a screen reader names the card, its state and its buttons", async ({
  page,
  baseURL,
}) => {
  const card = await openCodeCard(page, baseURL, {
    ...LOCKED,
    attributes: { supported_features: 1 },
  });
  const tree = await card.surface.ariaSnapshot();
  expect(tree).toContain("Front door");
  expect(tree).toContain("Locked");
  expect(tree).toContain('button "Unlock"');
  expect(tree).toContain('button "Open the latch"');
  expect(tree).toContain('button "History of Front door"');
});
