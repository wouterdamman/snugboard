// The vacuum card in a real browser: the controls follow the state and `supported_features`,
// `error` stands out, and the shared proofs.
import { expect, test } from "../fixtures.ts";
import { openCard } from "./card-page.ts";
import { reopen, sharedChecks } from "./new-cards.ts";

// pause 4, stop 8, return home 16, locate 512, start 8192
const ALL = 4 | 8 | 16 | 512 | 8192;
const VAC = {
  id: "vacuum.robot",
  state: "docked",
  name: "Robot vacuum",
  attributes: { supported_features: ALL, battery_level: 80 },
} as const;

const labels = (card: Awaited<ReturnType<typeof openCard>>) =>
  card.surface.locator("button.btn").allTextContents();

test("docked: start and find it, and the battery is the detail", async ({ page, baseURL }) => {
  const card = await openCard(page, baseURL, VAC);
  await expect(card.surface.locator(".detail")).toHaveText("Battery 80%");
  expect((await labels(card)).map((text) => text.trim())).toEqual(["Start", "Find it"]);
  await card.press("Start");
  await expect.poll(() => card.calls()).toEqual([{ entityId: "vacuum.robot", service: "start" }]);
  await card.press("Find it");
  await expect
    .poll(async () => (await card.calls())[1])
    .toEqual({ entityId: "vacuum.robot", service: "locate" });
});

test("cleaning: pause, stop and to dock, each with its own service", async ({ page, baseURL }) => {
  const card = await openCard(page, baseURL, { ...VAC, state: "cleaning" });
  await expect(card.surface).toContainText("Cleaning");
  expect((await labels(card)).map((text) => text.trim())).toEqual([
    "Pause",
    "Stop",
    "To dock",
    "Find it",
  ]);
  for (const [name, service] of [
    ["Pause", "pause"],
    ["Stop", "stop"],
    ["To dock", "return_to_base"],
  ] as const) {
    const before = (await card.calls()).length;
    await card.press(name);
    await expect.poll(async () => (await card.calls()).length).toBe(before + 1);
    expect((await card.calls())[before]).toEqual({ entityId: "vacuum.robot", service });
  }
});

test("paused and returning offer what makes sense", async ({ page, baseURL }) => {
  const paused = await openCard(page, baseURL, { ...VAC, state: "paused" });
  expect((await labels(paused)).map((text) => text.trim())).toEqual([
    "Start",
    "Stop",
    "To dock",
    "Find it",
  ]);
  const back = await reopen(page, baseURL, { ...VAC, state: "returning" });
  expect((await labels(back)).map((text) => text.trim())).toEqual(["Start", "Stop", "Find it"]);
});

test("a control that the device does not have is not there", async ({ page, baseURL }) => {
  const card = await openCard(page, baseURL, { ...VAC, attributes: { supported_features: 8192 } });
  expect((await labels(card)).map((text) => text.trim())).toEqual(["Start"]);
  for (const bad of ["8192", 8192.5, -1, null, {}, true]) {
    const odd = await reopen(page, baseURL, { ...VAC, attributes: { supported_features: bad } });
    await expect(odd.surface.locator("button.btn")).toHaveCount(0);
  }
});

test("error stands out: attention tone, its own word and icon, never idle", async ({
  page,
  baseURL,
}) => {
  const card = await openCard(page, baseURL, { ...VAC, state: "error" });
  await expect(card.surface).toHaveAttribute("data-tone", "attention");
  await expect(card.surface).toContainText("Error");
  const errorIcon = await card.surface.locator(".pill path").getAttribute("d");
  await card.show({ ...VAC, state: "idle" });
  await expect(card.surface).toHaveAttribute("data-tone", "idle");
  await expect(card.surface).toContainText("Idle");
  expect(await card.surface.locator(".pill path").getAttribute("d")).not.toBe(errorIcon);
});

test("busy: a second tap does nothing, and the answer is said", async ({ page, baseURL }) => {
  const card = await openCard(page, baseURL, VAC);
  await card.answer("hang");
  await card.press("Start");
  await expect(card.surface.getByRole("status")).toHaveText("Sending");
  await card.button("Find it").click({ force: true });
  expect(await card.calls()).toHaveLength(1);
  await card.release();
  await card.answer("no_answer");
  await card.press("Find it");
  await expect(card.surface.getByRole("status")).toHaveText("No answer");
});

test("the keyboard: Enter and Space press the button, and focus is visible", async ({
  page,
  baseURL,
}) => {
  const card = await openCard(page, baseURL, VAC);
  await card.button("Start").focus();
  const outline = await card.button("Start").evaluate((el) => getComputedStyle(el).outlineStyle);
  expect(outline).not.toBe("none");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Space");
  await expect.poll(async () => (await card.calls()).length).toBe(2);
});

sharedChecks({
  label: "vacuum",
  spec: VAC,
  control: "Start",
  notReported: ["ON", "on", "ERROR"],
  axeStates: ["docked", "cleaning", "error"],
  history: false,
  words: { en: "Docked", nl: "In dock" },
  neverWhenSilent: /Docked|Cleaning|Error|Battery/,
  tree: ['button "Start"', 'button "Find it"', "Docked"],
});
