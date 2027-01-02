// A press that waits its moment is not lost in silence (contract 1.4 to 1.7, "Wanted value"): it is sent, also when
// the thing reports in between or the person leaves the page, and when it cannot be sent the card says so.
import type { Page } from "@playwright/test";
import { expect, test } from "../fixtures.ts";
import { idOf, listen, report, sent, timesOf } from "./house.ts";

const ROOM = "/demo.html?house=default&settings=controls&room=living-room&lang=en";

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

test("a plus is not for the next thing that the card shows", async ({ page }) => {
  await page.goto(ROOM);
  const card = page.locator("snugboard-control-card").filter({ hasText: "Evening temperature" });
  await expect(card.getByRole("textbox")).toHaveValue("19.5 \u00b0C");
  await listen(card);
  await card.evaluate((element) => {
    type Home = { entities: ReadonlyMap<string, object> };
    const one = element as unknown as { home: Home; itemId: string };
    const same = one.home.entities.get(one.itemId);
    const entities = new Map(one.home.entities).set("input_number.next", {
      ...same,
      id: "input_number.next",
    });
    one.home = { ...one.home, entities };
  });
  await card.getByRole("button").last().click();
  await card.evaluate((element) => {
    (element as unknown as { itemId: string }).itemId = "input_number.next";
  });
  await page.waitForTimeout(900);
  expect(await sent(page)).toEqual([]);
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

test("a target for heating is not sent when it cools in between", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 1000 });
  await page.goto("/demo.html?house=family&settings=modules&lang=en");
  const card = page.locator("snugboard-climate-card");
  await listen(card);
  const id = await idOf(card);
  await report(page, id, { value: "heat", attributes: { hvac_modes: ["off", "heat", "cool"] } });
  await card.getByRole("button", { name: "Warmer" }).click();
  await expect(card.locator(".wanted")).toBeVisible();
  await report(page, id, { value: "cool" });
  await expect(card.getByText("It changed, check and try again")).toBeVisible();
  await expect(card.locator(".wanted")).toHaveCount(0);
  await page.waitForTimeout(900);
  expect(await sent(page)).toEqual([]);
  // The next press is for what it does now.
  await card.getByRole("button", { name: "Warmer" }).click();
  await expect.poll(async () => (await sent(page)).length).toBe(1);
});

test.describe("the slider of a group", () => {
  const SMALL = "media_player.demo_s_small";
  /** The first key is on its way for half a second, and the second one waits. */
  const start = async (page: Page, code?: string) => {
    await page.goto("/demo.html?house=default&settings=media&page=media&lang=en");
    const card = page.locator('snugboard-speaker-card[item-id="media_player.demo_s_big"]');
    const slider = card.getByRole("slider", { name: "Whole group" });
    await expect(slider).toHaveValue("40");
    await listen(card, 500, code);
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

  test("does not send what waits when the connection is back", async ({ page }) => {
    const card = await start(page);
    // Away and back before the first answer is there.
    await report(page, SMALL, { lost: true });
    await page.waitForTimeout(20);
    await report(page, SMALL, { lost: false });
    await page.waitForTimeout(1200);
    expect(await sent(page)).toHaveLength(2);
    await expect(card.getByText("Whole group \u2013 Not possible now")).toBeVisible();
  });

  test("does not send what waits when no answer came", async ({ page }) => {
    const card = await start(page, "no_answer");
    await expect(card.getByText(/^Whole group \u2013 No answer/)).toBeVisible();
    await page.waitForTimeout(600);
    expect(await sent(page)).toHaveLength(2);
  });

  test("sends at most one round in 0.3 seconds", async ({ page }) => {
    await page.goto("/demo.html?house=default&settings=media&page=media&lang=en");
    const card = page.locator('snugboard-speaker-card[item-id="media_player.demo_s_big"]');
    const slider = card.getByRole("slider", { name: "Whole group" });
    await expect(slider).toHaveValue("40");
    await listen(card);
    await slider.focus();
    for (let at = 0; at < 12; at += 1) {
      await slider.press("ArrowRight");
      await page.waitForTimeout(60);
    }
    await expect(slider).toHaveValue("52");
    const rounds = (await timesOf(page)).filter((_, at) => at % 2 === 0);
    expect(rounds.length).toBeGreaterThan(1);
    const between = rounds.slice(1).map((time, at) => time - (rounds[at] ?? 0));
    expect(Math.min(...between)).toBeGreaterThanOrEqual(290);
  });

  test("says so when what waits cannot be sent", async ({ page }) => {
    const card = await start(page);
    await report(page, SMALL, { lost: true });
    await expect(card.getByText("Whole group \u2013 Not possible now")).toBeVisible();
    expect(await sent(page)).toHaveLength(2);
  });
});
