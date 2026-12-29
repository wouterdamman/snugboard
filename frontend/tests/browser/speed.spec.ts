// The speed budget on a slowed-down browser, on every pull request (PROJECT.md section 5.4).
// Usable means: every room tile shows live data. Every number is the middle one of three loads, so
// one hiccup of a shared machine does not decide. The demo page is measured, not the panel inside
// Home Assistant: the panel has no pages yet.
import type { Page } from "@playwright/test";
import { openDemo } from "./demo-page.ts";
import { expect, test } from "./fixtures.ts";
import { SPEED_BUDGET, SPEED_PROFILE, slowDown } from "./speed-profile.ts";

const LOADS = 3;

function middle(values: number[]): number {
  return [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] as number;
}

/** Milliseconds from the start of the navigation until every tile is live and drawn. */
const usableAfter = (page: Page) =>
  page.evaluate(async () => {
    const live = () => {
      const tiles = Array.from(
        document
          .querySelector("snugboard-demo-root")
          ?.shadowRoot?.querySelectorAll("snugboard-room-tile") ?? [],
      );
      return (
        tiles.length > 0 &&
        tiles.every((tile) => {
          const state = tile.shadowRoot?.querySelector(".tile")?.getAttribute("data-state");
          return state != null && state !== "loading";
        })
      );
    };
    while (!live()) await new Promise((resolve) => requestAnimationFrame(resolve));
    return performance.now();
  });

/** Milliseconds from a click until `done` is true in a drawn frame. */
const reactionTo = (page: Page, selector: string, done: "switching" | "room") =>
  page.evaluate(
    async ({ sel, what }) => {
      const root = document.querySelector("snugboard-demo-root")?.shadowRoot as ShadowRoot;
      const tile = root.querySelector('snugboard-room-tile[area-id="living-room"]') as Element;
      const target = tile.shadowRoot?.querySelector<HTMLElement>(sel);
      if (!target) throw new Error(`no ${sel} on the tile`);
      const shown = () =>
        what === "room"
          ? root.querySelector(".room-title") !== null
          : tile.shadowRoot?.querySelector(".lamp")?.getAttribute("aria-busy") === "true" &&
            tile.shadowRoot?.querySelector(".meta")?.textContent?.trim() === "Switching";
      const start = performance.now();
      target.click();
      while (!shown() && performance.now() - start < 5000) {
        await new Promise((resolve) => requestAnimationFrame(resolve));
      }
      return performance.now() - start;
    },
    { sel: selector, what: done },
  );

test.describe("the speed budget on a slowed-down browser", () => {
  test.skip(({ viewport }) => viewport?.width !== 820, "measured at the size of a tablet");

  for (const house of ["default", "huge"]) {
    test(`the ${house} house is usable in time`, async ({ page }) => {
      test.setTimeout(60_000);
      await slowDown(page);
      const usable: number[] = [];
      const download: number[] = [];
      for (let i = 0; i < LOADS; i += 1) {
        await page.goto("about:blank");
        await openDemo(page, `?house=${house}`);
        usable.push(await usableAfter(page));
        download.push(
          await page.evaluate(
            () =>
              performance
                .getEntriesByType("resource")
                .find((entry) => entry.name.endsWith("/demo.js"))?.duration ?? 0,
          ),
        );
      }
      console.log(
        `speed, ${house} house: usable after ${usable.map(Math.round).join(", ")} ms; ` +
          `the script took ${download.map(Math.round).join(", ")} ms`,
      );
      // The brake is really on: without it the script arrives in a few milliseconds.
      expect(Math.min(...download)).toBeGreaterThan(SPEED_PROFILE.latencyMs * 2);
      expect(middle(usable)).toBeLessThan(SPEED_BUDGET.usableMs);
    });
  }

  test("a tap shows a reaction in time, also when the home itself is slow", async ({ page }) => {
    test.setTimeout(60_000);
    await slowDown(page);
    const lamp: number[] = [];
    const room: number[] = [];
    for (let i = 0; i < LOADS; i += 1) {
      await page.goto("about:blank");
      await openDemo(page, "?house=default&network=slow");
      await usableAfter(page);
      lamp.push(await reactionTo(page, ".lamp", "switching"));
      room.push(await reactionTo(page, ".main", "room"));
    }
    console.log(
      `speed, reaction: lamp ${lamp.map(Math.round).join(", ")} ms, room page ${room.map(Math.round).join(", ")} ms`,
    );
    expect(middle(lamp)).toBeLessThan(SPEED_BUDGET.reactionMs);
    expect(middle(room)).toBeLessThan(SPEED_BUDGET.reactionMs);
  });
});
