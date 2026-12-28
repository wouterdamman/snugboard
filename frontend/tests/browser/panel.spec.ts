import { expect, test } from "@playwright/test";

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
