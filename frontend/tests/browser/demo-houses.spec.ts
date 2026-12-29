// The hostile and the small house are files of their own, fetched when they are asked for.
import { expect, test } from "./fixtures.ts";

const HOUSE_FILE = /chunk-[A-Z0-9]{8}\.js$/;

test("a normal visit does not download the houses for tests", async ({ page }) => {
  const texts: Promise<string>[] = [];
  page.on("response", (response) => {
    if (response.url().endsWith(".js")) texts.push(response.text());
  });
  await page.goto("/demo.html");
  await expect(page.locator("snugboard-room-tile").first()).toBeVisible();
  // The other pages are fetched in the first idle moment: wait until they are here too.
  await page.waitForLoadState("networkidle");
  const all = (await Promise.all(texts)).join("\n");
  expect(all.length).toBeGreaterThan(1000);
  expect(all).not.toContain("__pwned");
});

test("a house whose file does not arrive says so, and trying again or another house works", async ({
  page,
}) => {
  let refuse = true;
  await page.route(HOUSE_FILE, async (route) => {
    if (!refuse) return route.continue();
    const answer = await route.fetch();
    return (await answer.text()).includes("__pwned")
      ? route.abort()
      : route.fulfill({ response: answer });
  });
  await page.goto("/demo.html?house=hostile");
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(page.getByRole("button", { name: "Reload the page" })).toBeVisible();
  refuse = false;
  await page.getByRole("button", { name: "Reload the page" }).click();
  await expect(page.locator("snugboard-room-tile").first()).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
});
