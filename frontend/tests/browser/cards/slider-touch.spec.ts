// A finger on the thick slider of a lamp (decision 0025): scrolling over it changes nothing, sliding
// sends one call on release, and what cannot be used takes nothing. With real touch events, so the
// browser decides itself what is a scroll.
import type { CDPSession, Page } from "@playwright/test";
import { expect, test } from "../fixtures.ts";
import { openCard } from "./card-page.ts";
import type { EntitySpec } from "./card-preview.ts";

test.use({ hasTouch: true });
test.beforeEach(({ page: _page }, info) => {
  test.skip(info.project.name !== "phone", "a finger, once is enough");
});

const LAMP: EntitySpec = {
  id: "light.desk",
  state: "on",
  name: "Desk lamp",
  attributes: { supported_color_modes: ["brightness"], brightness: 128 },
};
const OFF: EntitySpec = {
  ...LAMP,
  state: "off",
  attributes: { supported_color_modes: ["brightness"] },
};

interface Point {
  readonly x: number;
  readonly y: number;
}

/** Moves a finger over the points, a few milliseconds each, and lifts it. */
async function swipe(page: Page, points: readonly Point[], lift = true): Promise<CDPSession> {
  const session = await page.context().newCDPSession(page);
  const [first, ...rest] = points as [Point, ...Point[]];
  const send = (type: "touchStart" | "touchMove" | "touchEnd", at: readonly Point[]) =>
    session.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: at.map(({ x, y }) => ({ x, y })),
    });
  await send("touchStart", [first]);
  let from = first;
  for (const to of rest) {
    for (let step = 1; step <= 10; step += 1) {
      const at = {
        x: from.x + ((to.x - from.x) * step) / 10,
        y: from.y + ((to.y - from.y) * step) / 10,
      };
      await send("touchMove", [at]);
      await page.waitForTimeout(16);
    }
    from = to;
  }
  if (lift) await send("touchEnd", []);
  return session;
}

async function open(page: Page, baseURL: string | undefined, spec: EntitySpec, options = {}) {
  const card = await openCard(page, baseURL, spec, options);
  await page.evaluate(() => {
    document.body.style.paddingBottom = "3000px";
  });
  const input = card.surface.locator("snugboard-slider input").first();
  const box = await input.boundingBox();
  if (box === null) throw new Error("no slider");
  /** A point on the slider, as a share of its width. */
  const at = (share: number, dy = 0): Point => ({
    x: box.x + box.width * share,
    y: box.y + box.height / 2 + dy,
  });
  return { card, input, at };
}

const scrolled = (page: Page) => page.evaluate(() => window.scrollY);
const settled = (page: Page) => page.waitForTimeout(700);

for (const [name, spec] of [
  ["on", LAMP],
  ["off", OFF],
] as const)
  test(`a finger that scrolls over the slider of a lamp that is ${name} sends nothing`, async ({
    page,
    baseURL,
  }) => {
    const { card, input, at } = await open(page, baseURL, spec);
    const before = await input.inputValue();
    // Straight up, a bit askew, and up with a turn to the side at the end.
    for (const path of [
      [at(0.7), at(0.7, -100)],
      [at(0.3), at(0.42, -100)],
      [at(0.5), at(0.5, -60), at(0.95, -70)],
    ]) {
      await page.evaluate(() => window.scrollTo(0, 0));
      await swipe(page, path);
      await settled(page);
      expect(await scrolled(page)).toBeGreaterThan(20);
      expect(await card.calls()).toEqual([]);
      expect(await input.inputValue()).toBe(before);
    }
  });

test("a finger that moves sideways slides, and sends one call when it lets go", async ({
  page,
  baseURL,
}) => {
  const { card, input, at } = await open(page, baseURL, LAMP);
  const session = await swipe(page, [at(0.5), at(0.8, 3)], false);
  expect(await card.calls()).toEqual([]);
  const held = Number(await input.inputValue());
  expect(held).toBeGreaterThan(70);
  await expect(card.surface.getByRole("switch")).toContainText(`${held}%`);
  await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await settled(page);
  expect(await card.calls()).toEqual([
    { entityId: "light.desk", service: "turn_on", data: { brightness_pct: held } },
  ]);
  expect(await scrolled(page)).toBe(0);
  // The card shows what Home Assistant reports, never what was asked for.
  await expect(card.surface.getByRole("switch")).toContainText("50%");
  expect(await input.inputValue()).toBe("50");
});

test("a finger that drags a lamp that is off turns it on at that brightness", async ({
  page,
  baseURL,
}) => {
  const { card, at } = await open(page, baseURL, OFF);
  await swipe(page, [at(0.1), at(0.5)]);
  await settled(page);
  const calls = await card.calls();
  expect(calls).toHaveLength(1);
  expect(calls[0]).toMatchObject({ entityId: "light.desk", service: "turn_on" });
  const asked = Number((calls[0]?.data as { brightness_pct?: number } | undefined)?.brightness_pct);
  expect(asked).toBeGreaterThan(40);
  expect(asked).toBeLessThan(60);
  await expect(card.surface.getByRole("switch")).toHaveAttribute("aria-checked", "false");
  await expect(card.surface.getByRole("switch")).toContainText("Off");
});

test("a tap on the slider sets the value there, once", async ({ page, baseURL }) => {
  const { card, at } = await open(page, baseURL, LAMP);
  const { x, y } = at(0.25);
  await page.touchscreen.tap(x, y);
  await settled(page);
  const calls = await card.calls();
  expect(calls).toHaveLength(1);
  const asked = Number((calls[0]?.data as { brightness_pct?: number } | undefined)?.brightness_pct);
  expect(asked).toBeGreaterThan(18);
  expect(asked).toBeLessThan(32);
});

test("a mouse sends one call, also when the browser reports the same press itself", async ({
  page,
  baseURL,
}) => {
  const { card, input, at } = await open(page, baseURL, LAMP);
  const [from, to] = [at(0.5), at(0.8)];
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 5 });
  await page.mouse.up();
  await expect.poll(async () => (await card.calls()).length).toBe(1);
  // The Chromium of this test does not report the press after we handled it. A browser that does
  // sends these two events; they are sent by hand here, just after the answer has come.
  await input.evaluate((el: HTMLInputElement) => {
    el.value = "80";
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await settled(page);
  expect(await card.calls()).toHaveLength(1);
  expect(await input.inputValue()).toBe("50");
});

test("the brightness of a group is one call to the group", async ({ page, baseURL }) => {
  const { card, at } = await open(page, baseURL, {
    ...LAMP,
    id: "light.all",
    name: "All lamps",
    attributes: { ...LAMP.attributes, entity_id: ["light.a", "light.b"] },
    others: [
      { id: "light.a", state: "on", name: "Lamp A" },
      { id: "light.b", state: "off", name: "Lamp B" },
    ],
  });
  await swipe(page, [at(0.5), at(0.9)]);
  await settled(page);
  const calls = await card.calls();
  expect(calls.map((call) => [call.entityId, call.service])).toEqual([["light.all", "turn_on"]]);
});

for (const options of [
  { freshness: "stale" },
  { freshness: "stale", connection: "offline" },
] as const)
  test(`old data takes no finger: ${JSON.stringify(options)}`, async ({ page, baseURL }) => {
    const { card, input, at } = await open(page, baseURL, LAMP, options);
    await expect(input).toBeDisabled();
    await expect(card.surface.locator("snugboard-slider")).not.toHaveAttribute("tone");
    await swipe(page, [at(0.5), at(0.9)]);
    const { x, y } = at(0.2);
    await page.touchscreen.tap(x, y);
    await settled(page);
    expect(await card.calls()).toEqual([]);
    expect(await input.inputValue()).toBe("50");
  });

test("data that turns old under the finger sends nothing", async ({ page, baseURL }) => {
  const { card, input, at } = await open(page, baseURL, LAMP);
  const session = await swipe(page, [at(0.5), at(0.9)], false);
  await card.show(LAMP, { freshness: "stale" });
  await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await settled(page);
  expect(await card.calls()).toEqual([]);
  expect(await input.inputValue()).toBe("50");
});

for (const [answer, words] of [
  ["rejected", "Did not work"],
  ["no_answer", "No answer"],
] as const)
  test(`after ${answer} the card says so and the slider shows what is reported`, async ({
    page,
    baseURL,
  }) => {
    const { card, input, at } = await open(page, baseURL, LAMP);
    await card.answer(answer);
    await swipe(page, [at(0.5), at(0.9)]);
    await expect(card.surface.getByRole("status")).toHaveText(words);
    expect(await card.calls()).toHaveLength(1);
    expect(await input.inputValue()).toBe("50");
  });
