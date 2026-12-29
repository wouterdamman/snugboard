// Old data is never the main word of a calm safety state (threat T15): a card that cannot hear the
// home does not say "Clear", "Locked" or "Closed" in its largest words. It says that the state is
// not known now, and the last known state smaller. A state that warns keeps its warning look.
import { expect, test } from "../fixtures.ts";
import { openCodeCard, THEMES } from "./code-page.ts";

const sensor = (device_class: string, state: string) => ({
  id: "binary_sensor.thing",
  state,
  name: "Thing",
  attributes: { device_class },
});
const cover = (device_class: string, state: string) => ({
  id: "cover.thing",
  state,
  name: "Thing",
  attributes: { device_class, supported_features: 11 },
});
const lock = (state: string) => ({ id: "lock.thing", state, name: "Thing", attributes: {} });
const alarm = (state: string) => ({
  id: "alarm_control_panel.thing",
  state,
  name: "Thing",
  attributes: { supported_features: 63 },
});
const battery = (state: string) => ({
  id: "sensor.thing",
  state,
  name: "Thing",
  attributes: { device_class: "battery", unit_of_measurement: "%" },
});

const OLD = [
  { freshness: "stale" },
  { freshness: "stale", connection: "offline" },
  { connection: "reconnecting" },
] as const;

const CALM = [
  [sensor("smoke", "off"), "Clear"],
  [sensor("carbon_monoxide", "off"), "Clear"],
  [sensor("gas", "off"), "Clear"],
  [sensor("heat", "off"), "Clear"],
  [sensor("moisture", "off"), "Clear"],
  [sensor("door", "off"), "Closed"],
  [sensor("window", "off"), "Closed"],
  [sensor("garage_door", "off"), "Closed"],
  [sensor("motion", "off"), "No motion"],
  [sensor("battery", "off"), "Not low"],
  [battery("80"), "Not low, 80%"],
  [cover("garage", "closed"), "Closed"],
  [cover("gate", "closed"), "Closed"],
  [cover("door", "closed"), "Closed"],
  [lock("locked"), "Locked"],
  [alarm("disarmed"), "Disarmed"],
  [alarm("armed_away"), "Armed, away"],
] as const;

test("a calm safety state on old data: not known now, and the last known state smaller", async ({
  page,
  baseURL,
}) => {
  const card = await openCodeCard(page, baseURL, lock("locked"));
  for (const [spec, word] of CALM) {
    const what = `${spec.id} ${JSON.stringify(spec.attributes)}`;
    await card.show(spec);
    await expect(card.surface.locator(".pill"), what).toHaveText(word.replace(", 80%", ""));
    for (const options of OLD) {
      await card.show(spec, options);
      await expect(card.surface.locator(".pill"), what).toHaveText("Not known now");
      await expect(card.surface).toHaveAttribute("data-tone", "idle");
      await expect(card.surface.locator(".meta"), what).toContainText(`Last known: ${word}`);
      await expect(card.surface.locator(".meta .sb-age"), what).toContainText("Last changed");
      await expect(card.surface.locator(".meta .sb-notice")).toBeVisible();
    }
  }
});

test("a state that warns keeps its look on old data, and is marked as old", async ({
  page,
  baseURL,
}) => {
  const card = await openCodeCard(page, baseURL, lock("locked"));
  for (const [spec, word, tone] of [
    [sensor("smoke", "on"), "Detected", "alarm"],
    [alarm("triggered"), "Triggered", "alarm"],
    [lock("jammed"), "Jammed", "alarm"],
    [lock("unlocked"), "Unlocked", "active"],
    [sensor("door", "on"), "Open", "attention"],
    [cover("garage", "open"), "Open", "active"],
    [battery("9"), "Low", "attention"],
    [sensor("motion", "on"), "Motion", "active"],
  ] as const) {
    await card.show(spec);
    await expect(card.surface).toHaveAttribute("data-tone", tone);
    for (const options of OLD) {
      await card.show(spec, options);
      await expect(card.surface.locator(".pill"), word).toHaveText(word);
      await expect(card.surface, word).toHaveAttribute("data-tone", tone);
      await expect(card.surface.locator(".meta .sb-notice")).toBeVisible();
      await expect(card.surface.getByText("Last known")).toHaveCount(0);
    }
  }
});

test("things that are no safety state keep their last word, quiet", async ({ page, baseURL }) => {
  const plug = { id: "switch.plug", state: "on", name: "Plug", attributes: {} };
  const card = await openCodeCard(page, baseURL, plug, { freshness: "stale" });
  await expect(card.surface.locator(".pill")).toHaveText("On");
  await expect(card.surface).toHaveAttribute("data-tone", "idle");
});

test("old data in Dutch, narrow, large and in every theme", async ({ page, baseURL }) => {
  for (const theme of THEMES) {
    const card = await openCodeCard(page, baseURL, lock("locked"), {
      theme,
      language: "nl",
      freshness: "stale",
    });
    await expect(card.surface.locator(".pill")).toHaveText("Nu niet bekend");
    await expect(card.surface.locator(".meta")).toContainText("Laatst bekend: Vergrendeld");
    await card.axe();
    await card.fitsNarrow();
    await page.unroute(`${baseURL}/__code/code.html`);
  }
});
