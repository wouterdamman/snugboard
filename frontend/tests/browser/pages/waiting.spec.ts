// A press that waits its moment is not lost in silence (contract 1.4 to 1.7, "Wanted value"): it is sent, also when
// the thing reports in between or the person leaves the page, and when it cannot be sent the card says so.
import type { Locator, Page } from "@playwright/test";
import { expect, test } from "../fixtures.ts";

const ROOM = "/demo.html?house=default&settings=controls&room=living-room&lang=en";

/** Writes down every call, and gives it to the demo. With a time it only answers, after that time: nothing is reported. */
const listen = (card: Locator, ms = 0) =>
  card.evaluate((element, ms) => {
    type Action = { entityId: string; service: string; data?: object };
    type Source = { call(action: Action): Promise<void> };
    const { source } = element as unknown as { source: Source };
    const sent: string[] = [];
    Object.assign(window, { sent });
    const call = source.call.bind(source);
    source.call = async (action) => {
      sent.push(`${action.service} ${JSON.stringify(action.data ?? null)}`);
      if (ms > 0) return new Promise((resolve) => setTimeout(resolve, ms));
      return call(action);
    };
  }, ms);
const sent = (page: Page) => page.evaluate(() => (window as never as { sent: string[] }).sent);

/** What Home Assistant reports about one thing, that the line with it is gone, or that nobody knows what asks first. */
const report = (
  page: Page,
  id: string,
  next: { value?: string; attributes?: object; lost?: boolean; safety?: null },
) =>
  page.locator("snugboard-demo-root").evaluate(
    (root, [id, to]) => {
      type State = { value: string; attributes: ReadonlyMap<string, unknown> };
      type Home = { entities: ReadonlyMap<string, { state: State }>; settings: object };
      const page = root as unknown as { home: Home };
      const entity = page.home.entities.get(id);
      if (entity === undefined) throw new Error(id);
      const { state } = entity;
      const attributes = new Map([
        ...Array.from(state.attributes),
        ...Object.entries(to.attributes ?? {}),
      ]);
      const entities = new Map(page.home.entities).set(id, {
        ...entity,
        state: { ...state, value: to.value ?? state.value, attributes },
      });
      page.home = {
        ...page.home,
        entities,
        ...(to.safety === null ? { settings: { ...page.home.settings, safety: null } } : {}),
        ...(to.lost ? { connection: "reconnecting", freshness: "stale" } : {}),
      };
    },
    [id, next] as const,
  );
const idOf = async (card: Locator) => (await card.getAttribute("item-id")) ?? "";

test.describe("a choice", () => {
  const start = async (page: Page) => {
    await page.goto(ROOM);
    const card = page.locator("snugboard-control-card").filter({ hasText: "House mode" });
    await expect(card.locator(".open")).toHaveAccessibleName("House mode: At home");
    await listen(card);
    const id = await idOf(card);
    await card.locator(".open").click();
    await card.getByRole("radio", { name: "Holiday" }).click();
    return { card, id };
  };

  test("is sent when the same thing reports something else in between", async ({ page }) => {
    const { card, id } = await start(page);
    await report(page, id, { attributes: { icon: "mdi:home" } });
    await expect(card.locator(".open")).toHaveAttribute("data-wanted", "true");
    await expect.poll(() => sent(page)).toEqual(['select_option {"option":"Holiday"}']);
    await expect(card.locator(".open")).toHaveText("Holiday");
  });

  test("stays the same choice when the list gets another order", async ({ page }) => {
    const { card, id } = await start(page);
    await report(page, id, { attributes: { options: ["Holiday", "Night", "At home"] } });
    await expect(card.locator(".open")).toHaveText("Holiday");
    await expect.poll(() => sent(page)).toEqual(['select_option {"option":"Holiday"}']);
  });

  test("that is gone from the list is not sent, and never another one", async ({ page }) => {
    const { card, id } = await start(page);
    await report(page, id, { attributes: { options: ["At home", "One", "Two", "Three"] } });
    await expect(card.getByRole("status")).toHaveText("It changed, check and try again");
    // It stays there when the thing goes on reporting.
    await report(page, id, { attributes: { icon: "mdi:home" } });
    await page.waitForTimeout(900);
    await expect(card.getByRole("status")).toHaveText("It changed, check and try again");
    await expect(card.locator(".open")).toHaveText("At home");
    expect(await sent(page)).toEqual([]);
  });

  test("is not sent without a connection, and the card says so", async ({ page }) => {
    const { card, id } = await start(page);
    await report(page, id, { lost: true });
    await expect(card.getByRole("status")).toHaveText("Not possible now");
    await page.waitForTimeout(900);
    expect(await sent(page)).toEqual([]);
  });

  test("is sent when the person leaves the page right after it", async ({ page }) => {
    await start(page);
    await page.locator('.nav-item[data-page="climate"]').click();
    await expect.poll(() => sent(page)).toEqual(['select_option {"option":"Holiday"}']);
  });

  test("that asks first is not sent by leaving, and no question stays behind", async ({ page }) => {
    const { id } = await start(page);
    await report(page, id, { safety: null });
    await page.locator('.nav-item[data-page="climate"]').click();
    await page.waitForTimeout(900);
    await expect(page.locator("snugboard-deliberate-dialog dialog")).toBeHidden();
    expect(await sent(page)).toEqual([]);
  });
});

test.describe("a plus", () => {
  const start = async (page: Page) => {
    await page.goto(ROOM);
    const card = page.locator("snugboard-control-card").filter({ hasText: "Evening temperature" });
    await expect(card.getByRole("textbox")).toHaveValue("19.5 °C");
    await listen(card);
    const id = await idOf(card);
    await card.getByRole("button").last().click();
    return { card, id };
  };

  test("is sent when the same thing reports something else in between", async ({ page }) => {
    const { id } = await start(page);
    await report(page, id, { attributes: { icon: "mdi:home" } });
    await expect.poll(() => sent(page)).toEqual(['set_value {"value":20}']);
  });

  test("past a limit that came in between is not sent, and the card says so", async ({ page }) => {
    const { card, id } = await start(page);
    await report(page, id, { attributes: { max: 19.5 } });
    await expect(card.locator(".message")).toHaveText("It changed, check and try again");
    await page.waitForTimeout(900);
    expect(await sent(page)).toEqual([]);
  });
});

test.describe("a thermostat", () => {
  const start = async (page: Page) => {
    await page.setViewportSize({ width: 1280, height: 1000 });
    await page.goto("/demo.html?house=family&settings=modules&lang=en");
    const card = page.locator("snugboard-climate-card");
    await expect(card.getByRole("button", { name: "Warmer" })).toBeVisible();
    await listen(card);
    const id = await idOf(card);
    await card.getByRole("button", { name: "Warmer" }).click();
    await expect(card.locator(".wanted")).toBeVisible();
    return { card, id };
  };

  test("gets the plus when it reports a temperature in between", async ({ page }) => {
    const { id } = await start(page);
    await report(page, id, { attributes: { current_temperature: 20.9 } });
    await expect.poll(async () => (await sent(page)).length).toBe(1);
    expect((await sent(page))[0]).toContain("set_temperature");
  });

  test("that somebody turned off in between says that it changed", async ({ page }) => {
    const { card, id } = await start(page);
    await report(page, id, { value: "off" });
    await expect(card.getByText("It changed, check and try again")).toBeVisible();
    await page.waitForTimeout(900);
    expect(await sent(page)).toEqual([]);
  });
});

test.describe("the slider of a group", () => {
  const SMALL = "media_player.demo_s_small";
  /** The first key is on its way for half a second, and the second one waits. */
  const start = async (page: Page) => {
    await page.goto("/demo.html?house=default&settings=media&page=media&lang=en");
    const card = page.locator('snugboard-speaker-card[item-id="media_player.demo_s_big"]');
    const slider = card.getByRole("slider", { name: "Whole group" });
    await expect(slider).toHaveValue("40");
    await listen(card, 500);
    await slider.focus();
    await slider.press("ArrowRight");
    await expect.poll(async () => (await sent(page)).length).toBe(2);
    await slider.press("End");
    return card;
  };

  test("goes on when somebody else changes a speaker in between", async ({ page }) => {
    await start(page);
    // The last answer of a speaker counts as its own for five seconds: after that it is somebody else.
    await page.evaluate(() => {
      const now = performance.now.bind(performance);
      performance.now = () => now() + 6000;
    });
    await report(page, SMALL, { attributes: { volume_level: 0.7 } });
    await expect
      .poll(async () => (await sent(page)).slice(2))
      .toEqual(['volume_set {"volume_level":1}', 'volume_set {"volume_level":1}']);
  });

  test("says so when what waits cannot be sent", async ({ page }) => {
    const card = await start(page);
    await report(page, SMALL, { lost: true });
    await expect(card.getByText("Whole group \u2013 Not possible now")).toBeVisible();
    expect(await sent(page)).toHaveLength(2);
  });
});
