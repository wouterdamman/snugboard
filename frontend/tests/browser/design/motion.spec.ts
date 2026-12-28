// Proof that the motion guard works in a real browser: with the device setting "no-preference"
// the motion runs, with "reduce" nothing moves.
import type { Page } from "@playwright/test";
import { motionOnlyText } from "../../../src/design/motion.ts";
import { expect, test } from "../fixtures.ts";

const MOTION_CSS = motionOnlyText(
  ".t { transition: opacity 200ms; } .a { animation: pulse 1s infinite; } @keyframes pulse { from { opacity: 0.5 } to { opacity: 1 } }",
);

async function addMotionPage(page: Page): Promise<void> {
  await page.goto("/");
  await page.addStyleTag({ content: MOTION_CSS });
  await page.evaluate(() => {
    for (const name of ["t", "a"]) {
      const element = document.createElement("div");
      element.className = name;
      document.body.append(element);
    }
  });
}

test("with no-preference the transition and the animation run", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await addMotionPage(page);
  const duration = await page
    .locator(".t")
    .evaluate((el) => getComputedStyle(el).transitionDuration);
  expect(duration).toBe("0.2s");
  const running = await page.evaluate(() => document.getAnimations().length);
  expect(running).toBeGreaterThanOrEqual(1);
});

test("with reduce nothing moves", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await addMotionPage(page);
  const duration = await page
    .locator(".t")
    .evaluate((el) => getComputedStyle(el).transitionDuration);
  expect(duration).toBe("0s");
  const animating = await page.evaluate(() => {
    const target = document.querySelector(".a");
    return document
      .getAnimations()
      .filter((animation) => (animation.effect as KeyframeEffect | null)?.target === target).length;
  });
  expect(animating).toBe(0);
});
