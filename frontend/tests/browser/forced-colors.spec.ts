// With the colours of the system (a contrast theme of Windows) every ground and shadow of ours is gone. What is
// chosen must still be another picture than what is not (docs/phases/phase-2.md, what the last check found).
import type { Locator } from "@playwright/test";
import { expect, test } from "./fixtures.ts";

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ forcedColors: "active" });
});

/** Whether a line under the word can be seen. The browser does not tell which colour it forces, so the picture does. */
const line = async (word: Locator) => {
  const before = await word.screenshot({ animations: "disabled" });
  await word.evaluate((el) => {
    (el as HTMLElement).style.textDecoration = "none";
  });
  return !before.equals(await word.screenshot({ animations: "disabled" }));
};

test("the current page in the bar", async ({ page }) => {
  await page.goto("/demo.html?house=default&page=climate&lang=en");
  const items = page.locator(".nav-item");
  await expect(items).toHaveCount(4);
  expect(await line(page.locator(".nav-item[aria-current]"))).toBe(true);
  expect(await line(items.first())).toBe(false);
});

test("a pressed button on a card", async ({ page }) => {
  await page.goto("/demo.html?house=default&page=climate&lang=en");
  const card = page.locator("snugboard-climate-card").first();
  expect(await line(card.locator('.btn[aria-pressed="true"]').first())).toBe(true);
  expect(await line(card.locator('.btn[aria-pressed="false"]').first())).toBe(false);
});

test("the filled part of a slider, its edge and its handle", async ({ page }) => {
  await page.goto("/demo.html?house=default&page=lamps&lang=en");
  const slider = page.locator("snugboard-slider:not([disabled]) input:not([data-empty])").first();
  await expect(slider).toBeVisible();
  const look = await slider.evaluate((el) => {
    const style = getComputedStyle(el);
    const real = (name: string) => {
      const probe = document.createElement("i");
      probe.style.cssText = `forced-color-adjust: none; color: ${style.getPropertyValue(name)}`;
      el.after(probe);
      const { color } = getComputedStyle(probe);
      probe.remove();
      return color;
    };
    return {
      edge: style.borderTopStyle,
      fill: real("--fill"),
      rest: real("--sb-surface-control"),
      handle: real("--bar"),
    };
  });
  expect(look.edge).toBe("solid");
  expect(look.fill).not.toBe(look.rest);
  expect(look.handle).not.toBe(look.fill);
});

test("without those colours there is no line", async ({ page }) => {
  await page.emulateMedia({ forcedColors: "none" });
  await page.goto("/demo.html?house=default&page=climate&lang=en");
  await expect(page.locator(".nav-item")).toHaveCount(4);
  expect(await line(page.locator(".nav-item[aria-current]"))).toBe(false);
});
