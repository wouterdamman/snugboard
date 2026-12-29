// The first screen needs no card, so the card code is a separate file that is fetched on demand
// (speed first, 1.4). A file that fails to load shows a clear state with a way to try again.
import type { Page } from "@playwright/test";
import { expect, test } from "../fixtures.ts";

/** The files of the first screen, as the page names them. The rest follows in an idle moment. */
async function firstChunks(page: Page): Promise<string[]> {
  const response = await page.request.get("/demo.html");
  const names = (await response.text()).match(/rel="modulepreload" href="\/chunk-[A-Z0-9]{8}\.js/g);
  return (names ?? []).map((tag) => new URL(tag.split('href="')[1] ?? "", response.url()).href);
}

const chunks = (urls: string[]) => urls.filter((url) => /\/chunk-[A-Za-z0-9_-]+\.js$/.test(url));

test("the tiles view fetches no card code, the Cards view does", async ({ page }) => {
  const urls: string[] = [];
  page.on("request", (request) => urls.push(request.url()));
  await page.goto("/demo.html");
  await expect(page.locator("snugboard-demo-root snugboard-room-tile").first()).toBeVisible();
  // The first screen may use a small shared file; the card code is not part of it.
  const first = await firstChunks(page);
  await page.goto("/demo.html?view=cards");
  await expect(page.locator("snugboard-card").first()).toBeVisible();
  const later = chunks(urls).filter((url) => !first.includes(url));
  const textOf = (list: string[]) =>
    page.evaluate(
      async (all) =>
        (await Promise.all(all.map((url) => fetch(url).then((r) => r.text())))).join("\n"),
      list,
    );
  // A name that only the card code holds, so a build that moves it to the first load fails here.
  expect(await textOf(later)).toContain("snugboard-slider");
  expect(await textOf(["/demo.js", ...first])).not.toContain("snugboard-slider");
});

test("while the card code loads the shared loading state shows", async ({ page }) => {
  await page.route(/\/chunk-.*\.js$/, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 800));
    await route.fallback();
  });
  await page.goto("/demo.html?view=cards");
  await expect(page.getByText("Loading").first()).toBeVisible();
  await expect(page.locator("snugboard-card").first()).toBeVisible();
});

test("a chunk that fails to load shows a clear state, and Try again works", async ({ page }) => {
  // The files of the first screen load; the ones that only the cards need do not.
  const first = await firstChunks(page);
  let fail = true;
  await page.route(/\/chunk-.*\.js$/, (route) =>
    fail && !first.includes(route.request().url()) ? route.abort("failed") : route.fallback(),
  );
  await page.goto("/demo.html?view=cards");
  const alert = page.getByRole("alert");
  await expect(alert).toContainText("could not be loaded");
  fail = false;
  await alert.getByRole("button", { name: "Try again" }).click();
  await expect(page.locator("snugboard-card").first()).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("the history dialog is fetched at the first history event, not before", async ({ page }) => {
  const urls: string[] = [];
  page.on("request", (request) => urls.push(request.url()));
  await page.goto("/demo.html?view=cards");
  const plug = page.locator('snugboard-card[item-id="switch.kitchen_plug"]');
  await expect(plug).toBeVisible();
  const before = chunks(urls).length;
  await plug.getByRole("button", { name: /History of/ }).click();
  await expect(page.locator("snugboard-history-dialog dialog[open]")).toBeVisible();
  expect(chunks(urls).length).toBeGreaterThan(before);
});

test("after an upgrade the old file is gone: Try again stays clear, and Reload helps", async ({
  page,
}) => {
  const first = await firstChunks(page);
  let gone = true;
  await page.route(/\/chunk-.*\.js$/, (route) =>
    gone && !first.includes(route.request().url())
      ? route.fulfill({ status: 404, body: "not found" })
      : route.fallback(),
  );
  await page.goto("/demo.html?view=cards&lang=nl");
  const alert = page.getByRole("alert");
  await expect(alert).toContainText("kon niet worden geladen");
  await alert.getByRole("button", { name: "Opnieuw proberen" }).click();
  await expect(alert).toContainText("kon niet worden geladen");
  gone = false;
  await alert.getByRole("button", { name: "Pagina opnieuw laden" }).click();
  await expect(page.locator("snugboard-card").first()).toBeVisible();
  await expect(alert).toHaveCount(0);
});

test("a history file that does not arrive says so next to working cards", async ({ page }) => {
  await page.goto("/demo.html?view=cards");
  const plug = page.locator('snugboard-card[item-id="switch.kitchen_plug"]');
  await expect(plug).toBeVisible();
  // The files of the cards further down come after the first cards.
  await page.waitForLoadState("networkidle");
  let fail = true;
  await page.route(/\/chunk-.*\.js$/, (route) => (fail ? route.abort("failed") : route.fallback()));
  await plug.getByRole("button", { name: /History of/ }).click();
  const alert = page.getByRole("alert");
  await expect(alert).toContainText("could not be loaded");
  await expect(plug).toBeVisible();
  fail = false;
  await alert.getByRole("button", { name: "Try again" }).click();
  await expect(page.locator("snugboard-history-dialog dialog[open]")).toBeVisible();
});

test("once loaded, the cards need no network any more", async ({ page, context }) => {
  await page.goto("/demo.html?view=cards");
  await expect(page.locator("snugboard-card").first()).toBeVisible();
  // The files of the cards further down come after the first cards.
  await page.waitForLoadState("networkidle");
  await context.setOffline(true);
  await page.getByLabel("View", { exact: true }).selectOption("tiles");
  await expect(page.locator("snugboard-room-tile").first()).toBeVisible();
  await page.getByLabel("View", { exact: true }).selectOption("cards");
  await expect(page.locator("snugboard-card").first()).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
});
