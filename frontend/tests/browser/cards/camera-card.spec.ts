// The camera card in a real browser: a still picture through localUrl, only with live data, the
// token of the address that changes without a reload, a tap that uses the newest address, no
// address in any text, and a failed picture that leaves an icon and a word.
import type { Page } from "@playwright/test";
import { expect, test } from "../fixtures.ts";
import { openCard } from "./card-page.ts";
import { reopen, sharedChecks } from "./new-cards.ts";

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
  "base64",
);
const address = (token: string) => `/api/camera_proxy/camera.yard?token=${token}`;
const CAM = (token = "tokenone") =>
  ({
    id: "camera.yard",
    state: "idle",
    name: "Yard camera",
    attributes: { entity_picture: address(token) },
  }) as const;

/** Every request to the picture address, with its query. */
function watch(page: Page): string[] {
  const seen: string[] = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.pathname.startsWith("/api/")) seen.push(url.pathname + url.search);
  });
  return seen;
}

test.beforeEach(async ({ page }) => {
  await page.route("**/api/camera_proxy/**", (route) =>
    route.fulfill({ contentType: "image/png", body: PNG }),
  );
});

const shownSrc = (card: Awaited<ReturnType<typeof openCard>>) =>
  card.surface.locator("img").getAttribute("src");

test("a still picture with its words and the time it was loaded, never the word live", async ({
  page,
  baseURL,
}) => {
  const card = await openCard(page, baseURL, CAM());
  const image = card.surface.locator("img");
  await expect(image).toHaveAttribute("alt", "");
  await expect(image).toHaveAttribute("referrerpolicy", "no-referrer");
  await expect(card.surface.locator(".still")).toContainText("Still picture");
  await expect(card.surface.locator(".still")).toContainText(/Loaded at \d{1,2}[:.]\d{2}/);
  await expect(card.surface).not.toContainText(/\blive\b/i);
  expect(await card.surface.getByRole("img").count()).toBe(0);
});

test("a changed token alone does not load the picture again, and a tap uses the newest address", async ({
  page,
  baseURL,
}) => {
  const seen = watch(page);
  const card = await openCard(page, baseURL, CAM("tokenone"));
  await expect.poll(() => seen.length).toBe(1);
  expect(seen[0]).toBe(address("tokenone"));
  await card.show(CAM("tokentwo"));
  await card.show(CAM("tokenthree"));
  await page.waitForTimeout(500);
  expect(seen).toHaveLength(1);
  expect(await shownSrc(card)).toBe(address("tokenone"));
  await card.press("New picture");
  await expect.poll(() => seen.length).toBe(2);
  expect(seen[1]).toBe(address("tokenthree"));
  // The same address again: the browser is asked again, not served from memory.
  await card.press("New picture");
  await expect.poll(() => seen.length).toBe(3);
  expect(seen[2]).not.toBe(seen[1]);
  expect(seen[2]).toContain("token=tokenthree");
  expect(await card.calls()).toEqual([]);
});

test("another camera loads at once", async ({ page, baseURL }) => {
  const seen = watch(page);
  const card = await openCard(page, baseURL, CAM());
  await expect.poll(() => seen.length).toBe(1);
  await card.show({
    id: "camera.gate",
    state: "idle",
    name: "Gate camera",
    attributes: { entity_picture: "/api/camera_proxy/camera.gate?token=x" },
  });
  await expect.poll(() => seen.length).toBe(2);
  expect(seen[1]).toBe("/api/camera_proxy/camera.gate?token=x");
});

test("only live data shows a picture: old data and no connection draw none and ask for none", async ({
  page,
  baseURL,
}) => {
  const seen = watch(page);
  const card = await openCard(page, baseURL, CAM());
  await expect.poll(() => seen.length).toBe(1);
  await card.show(CAM("tokentwo"), { freshness: "stale", connection: "reconnecting" });
  await expect(card.surface).toContainText("Old data");
  await expect(card.surface.locator("img")).toHaveCount(0);
  await expect(card.surface).not.toContainText("Still picture");
  await card.show(CAM("tokentwo"), { freshness: "stale", connection: "offline" });
  await expect(card.surface.locator("img")).toHaveCount(0);
  await page.waitForTimeout(300);
  expect(seen).toHaveLength(1);
  // Live again: the newest address, once.
  await card.show(CAM("tokenfour"));
  await expect.poll(() => seen.length).toBe(2);
  expect(seen[1]).toBe(address("tokenfour"));
});

test("the address is nowhere in the text, the tree, a message, an event or the console", async ({
  page,
  baseURL,
}) => {
  const logged: string[] = [];
  page.on("console", (message) => logged.push(message.text()));
  page.on("pageerror", (error) => logged.push(error.message));
  const card = await openCard(page, baseURL, CAM("SECRETTOKEN"));
  await expect(card.surface.locator("img")).toHaveCount(1);
  await card.press("New picture");
  const text = await card.surface.evaluate((el) => el.textContent ?? "");
  expect(text).not.toMatch(/SECRETTOKEN|camera_proxy/);
  expect(await card.surface.ariaSnapshot()).not.toMatch(/SECRETTOKEN|camera_proxy/);
  expect(JSON.stringify(await card.calls())).not.toMatch(/SECRETTOKEN/);
  expect(await card.history()).toEqual([]);
  expect(await card.surface.getByRole("status").textContent()).toBe("");
  expect(logged.join("\n")).not.toMatch(/SECRETTOKEN|camera_proxy/);
});

test("a hostile address gives an icon and a word, and no request", async ({ page, baseURL }) => {
  const seen = watch(page);
  const outside: string[] = [];
  page.on("request", (request) => {
    if (!request.url().startsWith(`${baseURL}/`) && !request.url().startsWith("data:")) {
      outside.push(request.url());
    }
  });
  for (const value of [
    "https://evil.example/x.png",
    "//evil.example/x.png",
    "javascript:alert(1)",
    "data:image/png;base64,AAAA",
    "/api/webhook/secret",
    "/api/camera_proxy/../webhook/x",
    "/api/camera_proxy/camera.yard?token=a b",
    '/api/camera_proxy/x"onerror="alert(1)',
    7,
    null,
    {},
  ]) {
    const card = await reopen(page, baseURL, { ...CAM(), attributes: { entity_picture: value } });
    await expect(card.surface.locator("img")).toHaveCount(0);
    await expect(card.surface.locator(".nopicture")).toContainText("No picture");
    await expect(card.surface.locator(".nopicture svg")).toHaveCount(1);
    await expect(card.button("New picture")).toHaveCount(0);
  }
  expect(seen).toEqual([]);
  expect(outside).toEqual([]);
});

test("a picture that does not load: the icon and a word, and the tap tries again", async ({
  page,
  baseURL,
}) => {
  await page.unroute("**/api/camera_proxy/**");
  let fail = true;
  await page.route("**/api/camera_proxy/**", (route) =>
    fail
      ? route.fulfill({ status: 500, body: "no" })
      : route.fulfill({ contentType: "image/png", body: PNG }),
  );
  const card = await openCard(page, baseURL, CAM());
  await expect(card.surface.locator(".nopicture")).toContainText("No picture");
  await expect(card.surface.locator("img")).toHaveCount(0);
  await expect(card.surface.locator(".still")).not.toContainText("Loaded at");
  fail = false;
  await card.press("New picture");
  await expect(card.surface.locator("img")).toHaveCount(1);
  await expect(card.surface.locator(".still")).toContainText("Loaded at");
});

test("the state shows: recording and streaming are words of Home Assistant, not of the picture", async ({
  page,
  baseURL,
}) => {
  const card = await openCard(page, baseURL, { ...CAM(), state: "recording" });
  await expect(card.surface.locator(".pill")).toHaveText("Recording");
  await expect(card.surface.locator(".still")).toContainText("Still picture");
});

test("busy of the page: the button is real, 44 px, and the keyboard presses it", async ({
  page,
  baseURL,
}) => {
  const seen = watch(page);
  const card = await openCard(page, baseURL, CAM());
  await expect.poll(() => seen.length).toBe(1);
  await card.button("New picture").focus();
  const outline = await card
    .button("New picture")
    .evaluate((el) => getComputedStyle(el).outlineStyle);
  expect(outline).not.toBe("none");
  await page.keyboard.press("Enter");
  await expect.poll(() => seen.length).toBe(2);
  await page.keyboard.press("Space");
  await expect.poll(() => seen.length).toBe(3);
  await card.fitsNarrow();
});

test("the picture stays inside the card at 150 px and with text at 200 %", async ({
  page,
  baseURL,
}) => {
  const card = await openCard(page, baseURL, CAM());
  await expect(card.surface.locator("img")).toHaveCount(1);
  await card.fitsNarrow();
  await card.doubleText();
});

sharedChecks({
  label: "camera",
  spec: CAM(),
  control: "New picture",
  goneWhenOld: true,
  notReported: ["on", "LIVE"],
  axeStates: ["idle", "recording", "streaming"],
  history: false,
  words: { en: "Idle", nl: "Rust" },
  neverWhenSilent: /Idle|Recording|Streaming|Still picture|Loaded at/,
  tree: ['button "New picture"', "Still picture"],
});
