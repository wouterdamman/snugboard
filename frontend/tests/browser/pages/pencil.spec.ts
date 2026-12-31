// Dragging rooms on the home (docs/contracts/2.4-pencil.md), with a mouse and with real touch events:
// the browser decides itself what is a scroll.
import type { CDPSession, Locator, Page } from "@playwright/test";
import { openDemo, problems } from "../demo-page.ts";
import { expect, test } from "../fixtures.ts";

const room = (page: Page, id: string) => page.locator(`snugboard-edit-home [data-room="${id}"]`);
const status = (page: Page) => page.locator("snugboard-edit-bar").getByRole("status");
const order = (page: Page) =>
  page
    .locator("snugboard-edit-home .room")
    .evaluateAll((all) => all.map((one) => one.getAttribute("data-room")));
const GROUND = ["living-room", "kitchen", "hall"];
const ground = async (page: Page) => (await order(page)).slice(0, 3);

interface Point {
  readonly x: number;
  readonly y: number;
}

/** The middle of the picture of a room, where no button is. */
async function face(thing: Locator): Promise<Point> {
  const box = await thing.boundingBox();
  if (box === null) throw new Error("no room");
  return { x: box.x + box.width / 2, y: box.y + box.height * 0.3 };
}

async function edit(page: Page, search = "") {
  const calls: unknown[] = [];
  await page.exposeFunction("called", (detail: unknown) => void calls.push(detail));
  await page.addInitScript(() =>
    window.addEventListener(
      "demo-call",
      () => void (window as never as { called(d: unknown): void }).called(1),
    ),
  );
  await openDemo(page, `?house=default${search}`);
  await page.locator(".pencil").click();
  await expect(room(page, "hall").locator(".hide")).not.toHaveAttribute("aria-disabled", "true");
  // Not under the bar at the bottom.
  await room(page, "living-room").evaluate((one) => one.scrollIntoView({ block: "center" }));
  // The shaking is over, or a box is measured askew.
  await page.waitForTimeout(100);
  return calls;
}

test.describe("with a mouse", () => {
  test("a room goes to another place on its floor, and nothing is switched or opened", async ({
    page,
  }) => {
    const calls = await edit(page);
    const [from, to] = [await face(room(page, "living-room")), await face(room(page, "hall"))];
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x + 10, from.y + 5, { steps: 3 });
    await expect(room(page, "living-room")).toHaveAttribute("data-held", "");
    await page.mouse.move(to.x, to.y, { steps: 8 });
    // The others make room; the page itself changes at the end only.
    expect(await ground(page)).toEqual(GROUND);
    expect(
      await room(page, "kitchen").evaluate((one) => (one as HTMLElement).style.transform),
    ).toMatch(/translate/);
    await page.mouse.up();
    await expect.poll(() => ground(page)).toEqual(["kitchen", "hall", "living-room"]);
    await expect(status(page)).toContainText("Living room is now 3 of 3 on Ground floor.");
    await expect(room(page, "living-room")).not.toHaveAttribute("data-held", "");
    await expect(page.locator("snugboard-edit-home")).toBeVisible();
    expect(calls).toEqual([]);
  });

  test("Escape puts it back", async ({ page }) => {
    await edit(page);
    const [from, to] = [await face(room(page, "living-room")), await face(room(page, "hall"))];
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 5 });
    await page.keyboard.press("Escape");
    await expect(room(page, "living-room")).not.toHaveAttribute("data-held", "");
    await page.mouse.up();
    expect(await ground(page)).toEqual(GROUND);
    await expect(page.locator("snugboard-edit-bar")).toHaveCount(1);
  });

  test("on another floor it goes back, and the bar says where a floor is chosen", async ({
    page,
  }) => {
    await edit(page);
    await room(page, "bedroom-1").scrollIntoViewIfNeeded();
    const from = await face(room(page, "hall"));
    const to = await face(room(page, "bedroom-1"));
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 8 });
    await expect(page.locator("snugboard-edit-home")).toHaveAttribute("data-strayed", "");
    const before = await order(page);
    await page.mouse.up();
    expect(await order(page)).toEqual(before);
    await expect(status(page)).toContainText("Hall stays on Ground floor.");
    await expect(status(page)).toContainText("in Home Assistant");
  });

  test("a click on a room, its lamp or its place does nothing", async ({ page }) => {
    const calls = await edit(page);
    const url = page.url();
    for (const id of ["living-room", "bedroom-1"]) {
      const box = await room(page, id).boundingBox();
      if (box === null) throw new Error("no room");
      for (const [x, y] of [
        [0.2, 0.2],
        [0.85, 0.15],
        [0.9, 0.6],
      ] as const)
        await page.mouse.click(box.x + box.width * x, box.y + box.height * y);
    }
    // Nor for a script or an assistive tool that presses the button itself.
    await page.locator("snugboard-still-tile button").evaluateAll((all) =>
      all.forEach((one) => {
        (one as HTMLElement).click();
      }),
    );
    await page.waitForTimeout(300);
    expect(page.url()).toBe(url);
    expect(calls).toEqual([]);
  });

  test("the picture of a room is not there for a screen reader, and its lamp switches nothing", async ({
    page,
  }) => {
    await edit(page);
    const tiles = page.locator("snugboard-still-tile");
    expect(await tiles.count()).toBeGreaterThan(3);
    const found = await tiles.evaluateAll(async (all) => {
      const calls: unknown[] = [];
      let lamps = 0;
      for (const tile of all) {
        // Also with a way to switch: the picture itself refuses.
        const real = tile as HTMLElement & { source: unknown; updateComplete: Promise<unknown> };
        real.source = { call: (action: unknown) => Promise.resolve(calls.push(action)) };
        await real.updateComplete;
        const lamp = tile.shadowRoot?.querySelector<HTMLElement>(".lamp");
        if (lamp?.getAttribute("aria-disabled") === "false") lamps += 1;
        lamp?.click();
      }
      await new Promise((go) => setTimeout(go, 50));
      return {
        calls: calls.length,
        lamps,
        hidden: all.every((tile) => tile.getAttribute("aria-hidden") === "true"),
        reached: all.flatMap((tile) =>
          Array.from(tile.shadowRoot?.querySelectorAll("button") ?? []).filter(
            (one) => one.tabIndex >= 0,
          ),
        ).length,
      };
    });
    expect(found.lamps).toBeGreaterThan(0);
    expect(found).toMatchObject({ calls: 0, hidden: true, reached: 0 });
  });

  test("a fast second click after an arrow does not move the room that came there", async ({
    page,
  }) => {
    await edit(page);
    const arrow = room(page, "living-room").locator(".later");
    const box = await arrow.boundingBox();
    if (box === null) throw new Error("no arrow");
    await page.mouse.dblclick(box.x + box.width / 2, box.y + box.height / 2);
    await expect.poll(() => ground(page)).toEqual(["kitchen", "living-room", "hall"]);
  });
});

test.describe("with a finger", () => {
  test.use({ hasTouch: true, isMobile: true });
  test.beforeEach(({ page: _page }, info) => {
    test.skip(info.project.name === "desktop", "a phone and a tablet have a touch screen");
  });

  type Kind = "touchStart" | "touchMove" | "touchEnd";
  class Finger {
    private at: Point = { x: 0, y: 0 };
    private readonly page: Page;
    private readonly session: CDPSession;
    constructor(page: Page, session: CDPSession) {
      this.page = page;
      this.session = session;
    }
    private send(type: Kind, touchPoints: Point[]) {
      return this.session.send("Input.dispatchTouchEvent", { type, touchPoints });
    }
    async down(at: Point) {
      this.at = at;
      await this.send("touchStart", [at]);
    }
    async to(to: Point) {
      const from = this.at;
      for (let step = 1; step <= 10; step += 1) {
        this.at = {
          x: from.x + ((to.x - from.x) * step) / 10,
          y: from.y + ((to.y - from.y) * step) / 10,
        };
        await this.send("touchMove", [this.at]);
        await this.page.waitForTimeout(16);
      }
    }
    up() {
      return this.send("touchEnd", []);
    }
  }
  const finger = async (page: Page) => new Finger(page, await page.context().newCDPSession(page));
  const scrolled = (page: Page) => page.evaluate(() => document.scrollingElement?.scrollTop ?? 0);

  test("a swipe that starts on a room scrolls, and moves no room", async ({ page }) => {
    await page.setViewportSize({ width: page.viewportSize()?.width ?? 390, height: 600 });
    const calls = await edit(page);
    const before = await scrolled(page);
    const from = await face(room(page, "kitchen"));
    const touch = await finger(page);
    await touch.down(from);
    await touch.to({ x: from.x + 8, y: from.y - 200 });
    await expect(page.locator("[data-held]")).toHaveCount(0);
    await touch.up();
    await expect.poll(() => scrolled(page)).toBeGreaterThan(before + 100);
    expect(await ground(page)).toEqual(GROUND);
    expect(calls).toEqual([]);
  });

  test("a finger that rests shorter than a quarter of a second still scrolls", async ({ page }) => {
    await page.setViewportSize({ width: page.viewportSize()?.width ?? 390, height: 600 });
    await edit(page);
    const before = await scrolled(page);
    const from = await face(room(page, "kitchen"));
    const touch = await finger(page);
    // The time is measured on the page: a slow machine must not turn it into a hold.
    await page.evaluate(() => {
      const w = window as never as { rested: number };
      window.addEventListener(
        "pointerdown",
        (down) =>
          window.addEventListener(
            "pointermove",
            (move) => {
              w.rested = move.timeStamp - down.timeStamp;
            },
            { once: true, capture: true },
          ),
        { once: true, capture: true },
      );
    });
    await touch.down(from);
    await page.waitForTimeout(100);
    await touch.to({ x: from.x + 4, y: from.y - 200 });
    const rested = await page.evaluate(() => (window as never as { rested: number }).rested);
    expect(rested).toBeGreaterThanOrEqual(90);
    test.skip(rested >= 240, "this machine was too slow to rest shorter than a hold");
    await expect(page.locator("[data-held]")).toHaveCount(0);
    await touch.up();
    await expect.poll(() => scrolled(page)).toBeGreaterThan(before + 100);
    expect(await ground(page)).toEqual(GROUND);
  });

  test("a room that is held for a moment follows the finger, and the page stays still", async ({
    page,
  }) => {
    const calls = await edit(page);
    const before = await scrolled(page);
    const [from, to] = [await face(room(page, "living-room")), await face(room(page, "kitchen"))];
    const touch = await finger(page);
    await touch.down(from);
    await expect(room(page, "living-room")).toHaveAttribute("data-held", "");
    await touch.to(to);
    expect(await scrolled(page)).toBe(before);
    await touch.up();
    await expect.poll(() => ground(page)).toEqual(["kitchen", "living-room", "hall"]);
    await expect(status(page)).toContainText("Living room is now 2 of 3");
    expect(calls).toEqual([]);
  });

  test("a short tap on a room does nothing, and says nothing", async ({ page }) => {
    const calls = await edit(page);
    const at = await face(room(page, "living-room"));
    await page.touchscreen.tap(at.x, at.y);
    await page.waitForTimeout(400);
    await expect(page.locator("[data-held]")).toHaveCount(0);
    await expect(page.locator(".edit-note")).toContainText("Hold a room for a moment");
    expect(calls).toEqual([]);
  });

  test("near the edge of the screen the page scrolls along", async ({ page }) => {
    await page.setViewportSize({ width: page.viewportSize()?.width ?? 390, height: 560 });
    await edit(page);
    const before = await scrolled(page);
    const from = await face(room(page, "living-room"));
    const touch = await finger(page);
    await touch.down(from);
    await expect(room(page, "living-room")).toHaveAttribute("data-held", "");
    await touch.to({ x: from.x, y: 540 });
    await expect.poll(() => scrolled(page)).toBeGreaterThan(before + 60);
    await touch.up();
    await expect(page.locator("[data-held]")).toHaveCount(0);
  });
});

test("every button is large enough for a finger, and has a name with its room", async ({
  page,
}) => {
  await edit(page);
  for (const button of await page.locator("snugboard-edit-home .tools button").all()) {
    const box = await button.boundingBox();
    expect(box?.width).toBeGreaterThanOrEqual(44);
    expect(box?.height).toBeGreaterThanOrEqual(44);
  }
  await expect(page.getByRole("button", { name: "Move Kitchen forward" })).toHaveCount(1);
  await expect(page.getByRole("button", { name: "Hide Kitchen" })).toContainText("Hide");
});

const shaking = (page: Page) =>
  page
    .locator("snugboard-edit-home .face")
    .first()
    .evaluate((one) => {
      const style = getComputedStyle(one);
      return {
        name: style.animationName,
        times: Number(style.animationIterationCount),
        last: Number.parseFloat(style.animationDuration),
      };
    });

test("the rooms shake for a moment, less than five seconds", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await edit(page);
  const { name, times, last } = await shaking(page);
  expect(name).toBe("shake");
  expect(times * last).toBeLessThan(5);
});

test("less movement: nothing shakes, and nothing slides", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await edit(page);
  expect((await shaking(page)).name).toBe("none");
  const slides = await room(page, "hall").evaluate(
    (one) => getComputedStyle(one).transitionDuration,
  );
  expect(slides).toBe("0s");
});

test("hostile names: they are text in every button and in the bar", async ({ page }) => {
  const seen = await openDemo(page, "?house=hostile");
  await page.locator(".pencil").click();
  const hide = page.locator("snugboard-edit-home .hide");
  await expect(hide.first()).not.toHaveAttribute("aria-disabled", "true");
  for (let at = 0; at < Math.min(await hide.count(), 6); at += 1) await hide.nth(at).click();
  expect(await problems(page, seen, false)).toEqual([]);
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect(wide).toBeLessThanOrEqual(0);
});
