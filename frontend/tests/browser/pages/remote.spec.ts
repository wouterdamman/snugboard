// The remote of a TV (docs/contracts/3.3b-remote.md) in the demo. The invented TV changes its volume with every
// press, so the volume counts how often something was sent.
import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { doubleText } from "../double-text.ts";
import { expect, test } from "../fixtures.ts";

const SETTINGS = "/demo.html?house=default&settings=remote";
const remote = (key: string) => `${SETTINGS}&tv=media_player.demo_${key}&lang=en`;
const page_ = (page: Page) => page.locator("snugboard-remote-page");
const button = (page: Page, name: string) => page_(page).getByRole("button", { name, exact: true });
const volume = async (page: Page) =>
  Number(/Volume (\d+)/.exec((await page_(page).locator(".status").textContent()) ?? "")?.[1]);
const axe = async (page: Page) =>
  expect((await new AxeBuilder({ page }).analyze()).violations.map(({ id }) => id)).toEqual([]);

async function fits(page: Page): Promise<void> {
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ),
  ).toBeLessThanOrEqual(0);
  const boxes = await page_(page)
    .locator("button")
    .evaluateAll((all) =>
      all.map((one) => {
        const { left, right, top, bottom } = one.getBoundingClientRect();
        return { name: one.getAttribute("aria-label"), left, right, top, bottom };
      }),
    );
  for (const [index, a] of boxes.entries()) {
    expect(a.right - a.left, `${a.name}`).toBeGreaterThanOrEqual(43.9);
    expect(a.bottom - a.top, `${a.name}`).toBeGreaterThanOrEqual(43.9);
    for (const b of boxes.slice(index + 1))
      expect(
        a.left < b.right - 0.5 &&
          b.left < a.right - 0.5 &&
          a.top < b.bottom - 0.5 &&
          b.top < a.bottom - 0.5,
        `${a.name} over ${b.name}`,
      ).toBe(false);
  }
}

for (const [width, theme, lang] of [
  [320, "pastel", "nl"],
  [390, "black", "nl"],
  [820, "pastel", "en"],
  [1280, "black", "en"],
] as const)
  for (const size of [100, 200])
    test(`the remote at ${width} px, ${theme}, ${size} % text`, async ({ page }, info) => {
      test.skip(info.project.name !== "phone", "sets its own width");
      await page.setViewportSize({ width, height: 900 });
      for (const key of ["lg", "tv", "off", "asks"]) {
        await page.goto(`${remote(key)}&theme=${theme}`.replace("lang=en", `lang=${lang}`));
        await expect(page_(page)).toBeVisible();
        if (key !== "asks") await expect(page_(page).locator("[data-key=ok]")).toBeVisible();
        if (size === 200) await doubleText(page, "snugboard-demo-root");
        await fits(page);
        await axe(page);
      }
    });

test("from the card of the TV to its remote, and back to the room", async ({ page }) => {
  await page.goto(`${SETTINGS}&room=living-room&lang=en`);
  const card = page.locator("snugboard-media-card").filter({ hasText: "Television" });
  await card.getByRole("button", { name: "Remote" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Television" })).toBeFocused();
  await expect(button(page, "OK")).toBeVisible();
  // A TV that nobody chose has no button.
  await page.locator(".round.back").click();
  await expect(page.getByRole("heading", { level: 1, name: "Living room" })).toBeVisible();
  await expect(
    page
      .locator("snugboard-media-card")
      .filter({ hasText: "Living room TV" })
      .getByRole("button", { name: "Remote" }),
  ).toHaveCount(0);
});

test("a tap is one press, and a held key goes on until the release", async ({ page }) => {
  await page.goto(remote("lg"));
  await expect.poll(() => volume(page)).toBe(30);
  await button(page, "Louder").click();
  await expect.poll(() => volume(page)).toBe(32);
  await page.waitForTimeout(900);
  expect(await volume(page)).toBe(32);
  await button(page, "Louder").hover();
  await page.mouse.down();
  await expect.poll(() => volume(page)).toBeGreaterThanOrEqual(38);
  await page.mouse.up();
  await page.waitForTimeout(300);
  const then = await volume(page);
  await page.waitForTimeout(900);
  expect(await volume(page)).toBe(then);
});

test("a held key stops when the finger is taken away by the browser, and when the window loses the focus", async ({
  page,
}) => {
  for (const end of ["blur", "pointercancel", "pagehide"]) {
    await page.goto(remote("lg"));
    await button(page, "Softer").hover();
    await page.mouse.down();
    await expect.poll(() => volume(page)).toBeLessThanOrEqual(26);
    await page.evaluate((name) => window.dispatchEvent(new Event(name)), end);
    await page.waitForTimeout(300);
    const then = await volume(page);
    await page.waitForTimeout(900);
    expect(await volume(page), end).toBe(then);
    await page.mouse.up();
  }
});

test("a held key stops when another page opens", async ({ page }) => {
  await page.goto(remote("lg"));
  await button(page, "Louder").hover();
  await page.mouse.down();
  await expect.poll(() => volume(page)).toBeGreaterThanOrEqual(34);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.locator(".nav-item[data-page=lamps]").evaluate((one) => (one as HTMLElement).click());
  await expect(page_(page)).toHaveCount(0);
  await page.mouse.up();
  await page.waitForTimeout(600);
  expect(errors).toEqual([]);
});

test("the keyboard: Enter and Space press, and the order is as a person sees it", async ({
  page,
}) => {
  await page.goto(remote("lg"));
  await expect.poll(() => volume(page)).toBe(30);
  await button(page, "Louder").focus();
  await page.keyboard.press("Enter");
  await expect.poll(() => volume(page)).toBe(32);
  await page.waitForTimeout(300);
  await page.keyboard.press("Space");
  await expect.poll(() => volume(page)).toBe(34);
  await button(page, "Back").focus();
  const order: (string | null)[] = [];
  for (let index = 0; index < 10; index += 1) {
    order.push(
      await page.evaluate(() => {
        let at = document.activeElement;
        while (at?.shadowRoot?.activeElement) at = at.shadowRoot.activeElement;
        return at?.getAttribute("aria-label") ?? null;
      }),
    );
    await page.keyboard.press("Tab");
  }
  expect(order).toEqual([
    "Back",
    "Home screen of the TV",
    "Up",
    "Left",
    "OK",
    "Right",
    "Down",
    "Louder",
    "Mute",
    "Softer",
  ]);
});

test("mute, a source and power say what the TV reports", async ({ page }) => {
  await page.goto(remote("lg"));
  // The page has an arrow back of its own, so the key of the TV has its word.
  await expect(button(page, "Back")).toHaveText("Back");
  const mute = page_(page).locator('[aria-label^="Mute"]');
  const sign = () => mute.locator("path").getAttribute("d");
  const crossed = await sign();
  await mute.click();
  await expect(page_(page).locator(".status")).toContainText("Muted");
  await expect(mute).toHaveAccessibleName("Mute, Muted");
  expect(await sign()).toBe(crossed);
  const source = page_(page).getByRole("button", { name: "Source: HDMI 1" });
  await source.click();
  await page_(page).getByRole("radio", { name: "Live TV" }).click();
  await expect(page_(page).getByRole("button", { name: "Source: Live TV" })).toBeVisible();
  // What the TV lists is text and nothing else.
  await page_(page).getByRole("button", { name: "Source: Live TV" }).click();
  await expect(page_(page).getByText("<img src=x>")).toBeVisible();
  await button(page, "Turn off").click();
  await expect(page_(page).locator(".status")).toHaveText("Off");
  await expect(page_(page).getByRole("status")).toContainText("The TV is off");
  await expect(button(page, "OK")).toHaveAttribute("aria-disabled", "true");
  await button(page, "Turn on").click();
  await expect(button(page, "OK")).toHaveAttribute("aria-disabled", "false");
});

test("a TV that is silent, asks first, has no remote or was not chosen has no keys that work", async ({
  page,
}) => {
  await page.goto(remote("silent"));
  await expect(page_(page).getByRole("status")).toContainText("does not report");
  await expect(button(page, "OK")).toHaveAttribute("aria-disabled", "true");
  await page.goto(remote("asks"));
  await expect(page_(page)).toContainText("Ask first");
  await expect(page_(page).getByRole("button")).toHaveCount(0);
  await page.goto(remote("other"));
  await expect(page_(page)).toContainText("has no remote for this TV");
  for (const strange of ["media_player.living_room_tv", "__proto__", "light.x", "%3Cimg%3E"]) {
    await page.goto(`${SETTINGS}&tv=${strange}&lang=en`);
    await expect(page.getByRole("heading", { level: 1, name: "Page not found" })).toBeVisible();
    await expect(page_(page)).toHaveCount(0);
  }
});

test("without data the page says so, and with old data no key works", async ({ page }) => {
  await page.goto(`${remote("lg")}&network=offline`);
  await expect(page_(page)).toContainText(/Loading|Offline/);
  await expect(page_(page).getByRole("button")).toHaveCount(0);
  await page.goto(`${remote("lg")}&network=dropping`);
  await expect(button(page, "OK")).toHaveAttribute("aria-disabled", "false");
  await expect(page.locator(".page-notice")).toHaveText("Old data", { timeout: 15_000 });
  await expect(page_(page).locator('button[aria-disabled="false"]')).toHaveCount(0);
});

test("Home and a room fetch nothing of it, and the remote does", async ({ page }) => {
  const scripts: string[] = [];
  page.on("response", async (response) => {
    if (response.url().endsWith(".js")) scripts.push(await response.text().catch(() => ""));
  });
  // A name of a key that only the file of the remote has.
  const here = () => scripts.some((text) => text.includes("CursorUp"));
  await page.goto(`${SETTINGS}&room=living-room&lang=en`);
  await expect(page.locator("snugboard-media-card").first()).toBeVisible();
  await page.waitForTimeout(1500);
  expect(here()).toBe(false);
  await page
    .locator("snugboard-media-card")
    .filter({ hasText: "Television" })
    .getByRole("button", { name: "Remote" })
    .click();
  await expect(button(page, "OK")).toBeVisible();
  await expect.poll(here).toBe(true);
});

test("Extras offers only what can have a remote", async ({ page }) => {
  await page.goto(`${SETTINGS}&lang=en`);
  await page.locator(".round.gear").click();
  await page.locator("snugboard-edit-look .modules").click();
  const extras = page.locator("snugboard-edit-modules");
  await extras.locator('[data-part="remote"] .part').first().click();
  const list = extras.locator("snugboard-pick-list");
  await expect(list.getByText("Television", { exact: true })).toBeVisible();
  await expect(list.getByText("TV with sources", { exact: true })).toBeVisible();
  await expect(list.getByText("Living room TV", { exact: true })).toHaveCount(0);
  await axe(page);
});

test("a person chooses in Extras which TV gets a remote", async ({ page }) => {
  await page.goto(`${SETTINGS}&lang=en`);
  const list = page.locator(
    'snugboard-edit-modules section[data-part="remote"] snugboard-pick-list',
  );
  const tv = list.getByRole("switch", { name: /^Television/ });
  const choose = async (on: boolean) => {
    await page.locator('.nav-item[data-page="home"]').click();
    await page.locator(".round.gear").click();
    await page.locator("snugboard-edit-look .modules").click();
    await page.locator('snugboard-edit-modules section[data-part="remote"] .part').first().click();
    await tv.setChecked(on);
    await page.locator("snugboard-edit-bar .main").click();
    await expect(page.locator("snugboard-edit-bar")).toHaveCount(0);
    await page.locator("snugboard-room-tile").filter({ hasText: "Living room" }).first().click();
  };
  const key = page
    .locator("snugboard-media-card")
    .filter({ hasText: "Television" })
    .getByRole("button", { name: "Remote" });
  await choose(false);
  await expect(page.locator("snugboard-media-card").first()).toBeVisible();
  await expect(key).toHaveCount(0);
  await choose(true);
  await key.click();
  await expect(button(page, "OK")).toBeVisible();
});
