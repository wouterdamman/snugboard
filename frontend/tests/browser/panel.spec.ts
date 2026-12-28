import { expect, test } from "./fixtures.ts";

test("the panel registers and shows its title", async ({ page }) => {
  const failed: string[] = [];
  page.on("pageerror", (error) => failed.push(error.message));
  await page.goto("/");
  await expect(page.locator("snugboard-panel h1")).toHaveText("Snugboard");
  expect(failed).toEqual([]);
});

test("the panel follows the narrow property", async ({ page }) => {
  await page.goto("/");
  const main = page.locator("snugboard-panel main");
  await expect(main).toHaveAttribute("data-narrow", "false");
  await page.evaluate(() => {
    (document.querySelector("snugboard-panel") as HTMLElement & { narrow: boolean }).narrow = true;
  });
  await expect(main).toHaveAttribute("data-narrow", "true");
});

test("a page that already uses the element name makes the panel fail loudly", async ({ page }) => {
  const failed: string[] = [];
  page.on("pageerror", (error) => failed.push(error.message));
  await page.addInitScript(() => {
    customElements.define("snugboard-panel", class extends HTMLElement {});
  });
  await page.goto("/");
  await expect.poll(() => failed.length).toBeGreaterThan(0);
  expect(failed.join("\n")).toContain('the custom element "snugboard-panel" is already defined');
  // Not Snugboard's panel: its title is not rendered.
  await expect(page.locator("snugboard-panel h1")).toHaveCount(0);
});
