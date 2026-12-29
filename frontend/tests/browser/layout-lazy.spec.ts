// The lazy cells of the card grid (<snugboard-lazy-cell>, contract 1.4 to 1.7, section 9), tried in
// the Cards view of the demo with the huge house, which has about 890 cards. The page draws the
// cells on the screen and a margin around it first, and the rest in portions when it is idle.
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";

const VIEW = "/demo.html?house=huge&view=cards";

/** How many cells exist, and how many are drawn, counted through the shadow roots. */
const counts = (page: Page) =>
  page.evaluate(() => {
    const cells = Array.from(
      document
        .querySelector("snugboard-demo-root")
        ?.shadowRoot?.querySelector("snugboard-demo-cards")
        ?.shadowRoot?.querySelectorAll("snugboard-lazy-cell") ?? [],
    );
    return {
      total: cells.length,
      drawn: cells.filter((cell) => cell.hasAttribute("drawn")).length,
      busy: cells.filter((cell) => cell.getAttribute("aria-busy") === "true").length,
    };
  });

/** The browser does nothing while idle: only the screen, a Tab stop or print draws a cell. */
const noIdle = (page: Page) =>
  page.addInitScript(() => {
    (window as unknown as { requestIdleCallback: () => number }).requestIdleCallback = () => 0;
    (window as unknown as { cancelIdleCallback: () => void }).cancelIdleCallback = () => undefined;
  });

test.describe("lazy cells in the Cards view", () => {
  test("the first screen is drawn first, the rest follows in portions, and in the end every card is there", async ({
    page,
  }) => {
    await noIdle(page);
    await page.goto(VIEW);
    await expect(page.locator("snugboard-card").first()).toBeVisible();
    const first = await counts(page);
    expect(first.total).toBeGreaterThan(500);
    expect(first.drawn).toBeGreaterThan(0);
    expect(first.drawn).toBeLessThan(first.total / 4);
    // An undrawn cell says that it is busy to a screen reader; a drawn one does not.
    expect(first.busy).toBe(first.total - first.drawn);

    // The same page with a browser that has idle moments: every card comes.
    const idle = await page.context().newPage();
    await idle.goto(VIEW);
    // Before the cards have arrived there is no cell at all, and so no busy one either.
    await expect
      .poll(
        async () => {
          const now = await counts(idle);
          return now.total > 0 && now.busy === 0;
        },
        { timeout: 30_000 },
      )
      .toBe(true);
    const done = await counts(idle);
    expect(done.drawn).toBe(done.total);
    await expect(idle.locator("snugboard-card")).toHaveCount(done.total);
  });

  test("an undrawn cell keeps room, so the page does not jump", async ({ page }) => {
    await noIdle(page);
    await page.goto(VIEW);
    await expect(page.locator("snugboard-card").first()).toBeVisible();
    const heights = await page.evaluate(() => {
      const cells = Array.from(
        document
          .querySelector("snugboard-demo-root")
          ?.shadowRoot?.querySelector("snugboard-demo-cards")
          ?.shadowRoot?.querySelectorAll("snugboard-lazy-cell:not([drawn])") ?? [],
      );
      return cells.map((cell) => cell.getBoundingClientRect().height);
    });
    expect(heights.length).toBeGreaterThan(100);
    expect(Math.min(...heights)).toBeGreaterThanOrEqual(100);
  });

  test("a drawn cell stays: scrolling away and back keeps the card, its focus and its state", async ({
    page,
  }) => {
    await noIdle(page);
    await page.goto(VIEW);
    const card = page.locator("snugboard-card").first();
    await expect(card).toBeVisible();
    const button = card.getByRole("button").first();
    await button.focus();
    await card.evaluate((element) => {
      (element as HTMLElement & { marker?: string }).marker = "the same card";
    });
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await expect.poll(async () => (await counts(page)).drawn).toBeGreaterThan(30);
    await page.evaluate(() => window.scrollTo(0, 0));
    expect(
      await card.evaluate((element) => (element as HTMLElement & { marker?: string }).marker),
    ).toBe("the same card");
    await expect(button).toBeFocused();
  });

  test("Tab goes on to the next card, also past the last one that was drawn", async ({ page }) => {
    await noIdle(page);
    await page.goto(VIEW);
    await expect(page.locator("snugboard-card").first()).toBeVisible();
    // Take the last cell that is drawn, put the focus in it and press Tab for a long way.
    const start = await counts(page);
    const lastDrawn = page.locator("snugboard-lazy-cell[drawn]").last();
    await lastDrawn.getByRole("button").first().focus();
    const kinds = new Set<string>();
    for (let i = 0; i < 120; i += 1) {
      await page.keyboard.press("Tab");
      const where = await page.evaluate(() => {
        let active: Element | null = document.activeElement;
        while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
        const card = active?.getRootNode() instanceof ShadowRoot ? active : null;
        return card === null ? "outside" : "inside";
      });
      kinds.add(where);
    }
    // The focus never fell out to the end of the page, and more cells were drawn on the way.
    const end = await counts(page);
    expect(end.drawn).toBeGreaterThan(start.drawn);
    expect(kinds.has("outside")).toBe(false);
  });

  test("printing draws every card", async ({ page }) => {
    await noIdle(page);
    await page.goto(VIEW);
    await expect(page.locator("snugboard-card").first()).toBeVisible();
    expect((await counts(page)).busy).toBeGreaterThan(100);
    await page.evaluate(() => window.dispatchEvent(new Event("beforeprint")));
    const after = await counts(page);
    expect(after.busy).toBe(0);
    await expect(page.locator("snugboard-card")).toHaveCount(after.total);
  });

  test("a jump to a cell far below draws it", async ({ page }) => {
    await noIdle(page);
    await page.goto(VIEW);
    await expect(page.locator("snugboard-card").first()).toBeVisible();
    const last = page.locator("snugboard-lazy-cell").last();
    await expect(last).not.toHaveAttribute("drawn", /.*/);
    await last.evaluate((cell) => cell.scrollIntoView());
    await expect(last).toHaveAttribute("drawn", "");
    await expect(last.locator("snugboard-card")).toBeVisible();
  });

  test("the order in the page is the order on the screen", async ({ page }) => {
    await page.goto(VIEW);
    await expect.poll(async () => (await counts(page)).busy, { timeout: 30_000 }).toBe(0);
    const ordered = await page.evaluate(() => {
      const grids = Array.from(
        document
          .querySelector("snugboard-demo-root")
          ?.shadowRoot?.querySelector("snugboard-demo-cards")
          ?.shadowRoot?.querySelectorAll("snugboard-grid") ?? [],
      );
      return grids.every((grid) => {
        const boxes = Array.from(grid.querySelectorAll("snugboard-lazy-cell")).map((cell) =>
          cell.getBoundingClientRect(),
        );
        return boxes.every((box, index) => {
          const before = boxes[index - 1];
          return before === undefined || box.top > before.top - 1 || box.left > before.left - 1;
        });
      });
    });
    expect(ordered).toBe(true);
  });

  test("nothing is drawn while the page is hidden, and it goes on when the page is shown again", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      const state = { hidden: true };
      (window as unknown as { __page: typeof state }).__page = state;
      Object.defineProperty(document, "hidden", { get: () => state.hidden });
    });
    await page.goto(VIEW);
    await expect(page.locator("snugboard-card").first()).toBeVisible();
    // What is on the screen is drawn first, card by card.
    await page.waitForTimeout(500);
    const before = await counts(page);
    await page.waitForTimeout(1500);
    expect((await counts(page)).drawn).toBe(before.drawn);
    await page.evaluate(() => {
      (window as unknown as { __page: { hidden: boolean } }).__page.hidden = false;
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await expect.poll(async () => (await counts(page)).busy, { timeout: 30_000 }).toBe(0);
  });

  test("without IntersectionObserver the portions alone draw every card", async ({ page }) => {
    await page.addInitScript(() => {
      (window as unknown as { IntersectionObserver?: unknown }).IntersectionObserver = undefined;
    });
    await page.goto(VIEW);
    await expect(page.locator("snugboard-card").first()).toBeVisible();
    await expect.poll(async () => (await counts(page)).busy, { timeout: 30_000 }).toBe(0);
    const done = await counts(page);
    await expect(page.locator("snugboard-card")).toHaveCount(done.total);
  });
});
