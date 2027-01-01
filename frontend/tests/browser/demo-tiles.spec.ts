// The first view of the demo page: one room tile per area, grouped by floor, driven by the live
// demo source. Proof at phone, tablet and desktop: axe in all four themes, a real Tab test, the
// four networks on the tiles, a tap that switches lights and never a lock, and the huge house.
// Screenshots go to the test output folder (never committed).
import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { createDefaultHouse } from "../../demo/houses/default.ts";
import { openDemo, problems } from "./demo-page.ts";
import { expect, test } from "./fixtures.ts";

const THEMES = ["black", "grey", "white", "pastel"] as const;

declare global {
  interface Window {
    __demoCalls: { entityId: string; service: string; deliberate?: unknown }[];
  }
}

const tiles = (page: Page) => page.locator("snugboard-room-tile");
const states = (page: Page) =>
  page.evaluate(() =>
    Array.from(
      document
        .querySelector("snugboard-demo-root")
        ?.shadowRoot?.querySelectorAll("snugboard-room-tile") ?? [],
    ).map((tile) => tile.shadowRoot?.querySelector(".tile")?.getAttribute("data-state") ?? "none"),
  );

async function liveTiles(page: Page): Promise<void> {
  await expect
    .poll(async () => (await states(page)).filter((s) => s !== "loading" && s !== "none").length, {
      timeout: 10_000,
    })
    .toBeGreaterThan(0);
}

async function recordCalls(page: Page): Promise<void> {
  await page.evaluate(() => {
    window.__demoCalls = [];
    window.addEventListener("demo-call", (event) => {
      window.__demoCalls.push((event as CustomEvent).detail);
    });
  });
}

/**
 * So high that nothing lies half under the navigation. On a lower screen a person scrolls it free, and axe
 * does not know that.
 */
const wholePage = async (page: Page) =>
  page.setViewportSize({ width: page.viewportSize()?.width ?? 390, height: 2400 });

const AREAS = createDefaultHouse().areas.length;

for (const theme of THEMES) {
  test(`the default house has no accessibility violations in ${theme}`, async ({ page }, info) => {
    await wholePage(page);
    await openDemo(page, `?house=default&theme=${theme}`);
    await liveTiles(page);
    await expect(tiles(page)).toHaveCount(AREAS);
    await page.screenshot({
      path: info.outputPath(`demo-default-${theme}-${info.project.name}.png`),
      fullPage: true,
    });
    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"])
      .analyze();
    const text = results.violations
      .map(
        (v) =>
          `${v.id}: ${v.help} | ${v.nodes.map((n) => n.target.map(String).join(" ")).join(", ")}`,
      )
      .join("\n");
    expect(results.violations, text).toEqual([]);
  });
}

test("rooms are grouped by floor and the page root alone owns the theme", async ({ page }) => {
  await openDemo(page, "?house=default&theme=grey");
  await liveTiles(page);
  const house = createDefaultHouse();
  const headings = await page.locator("snugboard-demo-root h2").allTextContents();
  // The floors by level, then the rooms that sit on no floor.
  const floors = [...house.floors].sort(
    (a, b) => (a.level ?? Number.POSITIVE_INFINITY) - (b.level ?? Number.POSITIVE_INFINITY),
  );
  expect(headings.map((h) => h.trim())).toEqual([...floors.map((f) => f.name), "Other rooms"]);
  const result = await page.evaluate(() => {
    const root = document.querySelector("snugboard-demo-root") as HTMLElement;
    const tile = document
      .querySelector("snugboard-demo-root")
      ?.shadowRoot?.querySelector("snugboard-room-tile") as HTMLElement;
    const sheets = Array.from(tile.shadowRoot?.adoptedStyleSheets ?? []).map((s) =>
      Array.from(s.cssRules)
        .map((r) => r.cssText)
        .join("\n"),
    );
    return {
      attribute: root.getAttribute("data-theme"),
      card: getComputedStyle(tile).getPropertyValue("--sb-surface-card").trim(),
      tileOwnsTheme: sheets.some((text) => text.includes("--sb-surface-card:")),
    };
  });
  expect(result).toEqual({ attribute: "grey", card: "#3a3a3d", tileOwnsTheme: false });
});

test("Tab visits the choices, the pencil, the gear, the line on top, every tile followed by its lamp, and the navigation", async ({
  page,
}) => {
  await openDemo(page, "?house=default");
  await liveTiles(page);
  const active = () =>
    page.evaluate(() => {
      let element: Element | null = document.activeElement;
      while (element?.shadowRoot?.activeElement) element = element.shadowRoot.activeElement;
      const tile = (element?.getRootNode() as ShadowRoot | undefined)?.host;
      return {
        tag: element?.tagName ?? "none",
        id: element?.id ?? "",
        kind: element?.classList.contains("main")
          ? "main"
          : element?.classList.contains("lamp")
            ? "lamp"
            : "other",
        ring: element ? getComputedStyle(element).outlineStyle : "",
        width: element ? getComputedStyle(element).outlineWidth : "",
        area: tile?.getAttribute("area-id") ?? "",
      };
    });
  const order: string[] = [];
  for (let i = 0; i < 6; i += 1) {
    await page.keyboard.press("Tab");
    const now = await active();
    expect(now.tag).toBe("SELECT");
    expect(now.ring, `focus ring on ${now.id}`).toBe("solid");
    order.push(now.id);
  }
  expect(order).toEqual(["house", "network", "theme", "lang", "view", "screen"]);
  // The pencil and the gear next to the title, then the line on top. The navigation is at the bottom, so after
  // the page (decision 0025).
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Change the dashboard" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Settings" })).toBeFocused();
  await page.keyboard.press("Tab");
  expect((await active()).ring).toBe("solid");
  // The controls of the tiles in the order of the page: the tile, then its lamp when it has one.
  const expected = await page.evaluate(() => {
    const out: string[] = [];
    document
      .querySelector("snugboard-demo-root")
      ?.shadowRoot?.querySelectorAll("snugboard-room-tile")
      .forEach((tile) => {
        tile.shadowRoot?.querySelectorAll(".main, .lamp").forEach((control) => {
          out.push(
            `${tile.getAttribute("area-id")}:${control.classList.contains("main") ? "main" : "lamp"}`,
          );
        });
      });
    return out;
  });
  expect(expected.filter((entry) => entry.endsWith(":main")).length).toBe(AREAS);
  expect(expected.filter((entry) => entry.endsWith(":lamp")).length).toBeGreaterThan(0);
  const seen: string[] = [];
  for (let i = 0; i < expected.length; i += 1) {
    await page.keyboard.press("Tab");
    const now = await active();
    expect(now.tag).toBe("BUTTON");
    expect(now.ring).toBe("solid");
    expect(now.width).toBe("2px");
    seen.push(`${now.area}:${now.kind}`);
  }
  expect(seen).toEqual(expected);
  // The things without a room stand under the last floor.
  await page.keyboard.press("Tab");
  const pages: string[] = [];
  for (let i = 0; i < 4; i += 1) {
    await page.keyboard.press("Tab");
    pages.push(
      await page.evaluate(
        () =>
          document
            .querySelector("snugboard-demo-root")
            ?.shadowRoot?.activeElement?.getAttribute("data-page") ?? "",
      ),
    );
  }
  expect(pages).toEqual(["home", "lamps", "climate", "security"]);
});

test("the choices only change the address, and they work with the keyboard and in Dutch", async ({
  page,
}) => {
  await openDemo(page, "?house=default&lang=en");
  await liveTiles(page);
  await expect(page.getByLabel("Theme")).toBeVisible();
  await page.getByLabel("Theme").selectOption("pastel");
  await expect(page).toHaveURL(/theme=pastel/);
  await expect(page).toHaveURL(/house=default/);
  await liveTiles(page);
  await expect(page.locator("snugboard-demo-root")).toHaveAttribute("data-theme", "pastel");
  await page.getByLabel("Language").selectOption("nl");
  await expect(page).toHaveURL(/lang=nl/);
  await expect(page.getByLabel("Thema")).toBeVisible();
  await expect(page.getByLabel("Netwerk")).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "nl");
  await liveTiles(page);
  // Words of the tile follow the language too.
  await expect(page.locator("snugboard-room-tile .state-pill").first()).toContainText(
    /aan|Uit|Open|Alarm|Geen data|Leeg/,
  );
  await page.getByLabel("Weergave").selectOption("list");
  await expect(page).toHaveURL(/view=list/);
  await expect(page.locator("[data-status]")).toBeVisible();
  // The plain list has no bar; the way back is the address.
  await page.goBack();
  await liveTiles(page);
  await expect(page.getByLabel("Netwerk")).toBeVisible();
});

test("slow shows loading and then the rooms", async ({ page }) => {
  await openDemo(page, "?house=default&network=slow");
  await expect.poll(async () => (await states(page)).length).toBeGreaterThan(0);
  expect(new Set(await states(page))).toEqual(new Set(["loading"]));
  await expect(page.locator("snugboard-room-tile .meta")).toHaveCount(0);
  await liveTiles(page);
  await expect(tiles(page)).toHaveCount(AREAS, { timeout: 10_000 });
});

/** What a screen reader says for each tile. */
const labels = async (page: Page) => {
  const all = await page
    .locator("snugboard-room-tile .main")
    .evaluateAll((mains) => mains.map((main) => main.getAttribute("aria-label") ?? ""));
  expect(all.length).toBeGreaterThan(0);
  return all;
};

test("offline shows loading bars with the word Offline and never leaves it", async ({ page }) => {
  await openDemo(page, "?house=default&network=offline");
  await expect(tiles(page).first()).toBeVisible();
  await expect(page.locator("snugboard-room-tile .meta").first()).toContainText("Offline");
  // Who hears the tile hears it too.
  for (const label of await labels(page)) expect(label).toContain("Offline");
  await page.waitForTimeout(1000);
  expect(new Set(await states(page))).toEqual(new Set(["loading"]));
});

test("dropping shows live rooms and then the word Old data on every tile", async ({ page }) => {
  test.setTimeout(40_000);
  await openDemo(page, "?house=default&network=dropping");
  await liveTiles(page);
  await expect(tiles(page)).toHaveCount(AREAS);
  await expect(page.locator("snugboard-room-tile .meta", { hasText: "Old data" })).toHaveCount(
    AREAS,
    { timeout: 20_000 },
  );
  for (const label of await labels(page)) expect(label).toContain("Old data");
});

/** The corner of a tile belongs to the lamp: a tap on the tile goes to its top left. */
const CORNER = { position: { x: 12, y: 12 } };

const mainOf = (page: Page, area: string) =>
  page.locator(`snugboard-room-tile[area-id="${area}"] .main`);
const lampOf = (page: Page, area: string) =>
  page.locator(`snugboard-room-tile[area-id="${area}"] .lamp`);

async function recordNavigation(page: Page): Promise<void> {
  await page.evaluate(() => {
    (window as unknown as { __nav: unknown[] }).__nav = [];
    document.addEventListener("snugboard-navigate", (event) => {
      (window as unknown as { __nav: unknown[] }).__nav.push((event as CustomEvent).detail);
    });
  });
}
const navigations = (page: Page) =>
  page.evaluate(() => (window as unknown as { __nav: unknown[] }).__nav);

test("a tap on a tile sends the event, opens the room page and calls no service", async ({
  page,
}) => {
  await openDemo(page, "?house=default");
  await liveTiles(page);
  await recordCalls(page);
  await recordNavigation(page);
  await mainOf(page, "living-room").click(CORNER);
  expect(await navigations(page)).toEqual([{ page: "room", id: "living-room" }]);
  expect(await page.evaluate(() => window.__demoCalls)).toEqual([]);
  await expect(page).toHaveURL(/room=living-room/);
  const heading = page.locator("snugboard-demo-root .page-title");
  await expect(heading).toHaveText("Living room");
  // Focus moves to the heading on opening.
  await expect(heading).toBeFocused();
  await expect(page.locator("snugboard-room-page snugboard-lamp-card").first()).toBeVisible();
  // The back button of the page returns to the tiles and puts the focus on the tile.
  await page.getByRole("button", { name: "Back to the rooms" }).click();
  await expect(page).not.toHaveURL(/room=/);
  await expect(mainOf(page, "living-room")).toBeFocused();
  await expect(heading).toHaveText("Home");
});

test("the back button of the browser closes and reopens the room page", async ({ page }) => {
  await openDemo(page, "?house=default");
  await liveTiles(page);
  await mainOf(page, "kitchen").click(CORNER);
  await expect(page.locator("snugboard-demo-root .page-title")).toHaveText("Kitchen");
  await page.goBack();
  await expect(page.locator("snugboard-demo-root .page-title")).toHaveText("Home");
  await expect(mainOf(page, "kitchen")).toBeFocused();
  await page.goForward();
  await expect(page.locator("snugboard-demo-root .page-title")).toHaveText("Kitchen");
  await expect(page.locator("snugboard-demo-root .page-title")).toBeFocused();
});

test("an unknown or hostile ?room= shows not found", async ({ page }) => {
  for (const room of [
    "nope",
    "__proto__",
    "constructor",
    "%3Cimg%20src%3Dx%20onerror%3Dalert(1)%3E",
  ]) {
    const seen = await openDemo(page, `?house=default&room=${room}`);
    await expect(page.locator("snugboard-demo-root .page-title")).toHaveText("Room not found");
    expect(await problems(page, seen, false)).toEqual([]);
  }
  await openDemo(page, "?house=default&room=nope&lang=nl");
  await expect(page.locator("snugboard-demo-root .page-title")).toHaveText("Kamer niet gevonden");
});

test("a tap on the lamp switches only lights and does not open the page", async ({ page }) => {
  await openDemo(page, "?house=default");
  await liveTiles(page);
  await recordCalls(page);
  await recordNavigation(page);
  const lit = page.locator('snugboard-room-tile .tile[data-state="on"]').first();
  await expect(lit).toBeVisible();
  await lit.locator(".lamp").click();
  await expect(page.locator("snugboard-room-tile .tile[data-state=off]").first()).toBeVisible();
  await expect(page).not.toHaveURL(/room=/);
  expect(await navigations(page)).toEqual([]);
  const calls = await page.evaluate(() => window.__demoCalls);
  expect(calls.length).toBeGreaterThan(0);
  for (const call of calls) {
    expect(call.entityId).toMatch(/^light\./);
    expect(call.service).toBe("turn_off");
  }
  // A second tap on the lamp turns the room on again.
  await page.locator("snugboard-room-tile .tile[data-state=off] .lamp").first().click();
  await expect(page.locator('snugboard-room-tile .tile[data-state="on"]').first()).toBeVisible();
});

test("every lamp of the default house switches only lights, never a lock, a cover or an alarm", async ({
  page,
}) => {
  await openDemo(page, "?house=default");
  await liveTiles(page);
  await recordCalls(page);
  const lamps = page.locator("snugboard-room-tile .lamp");
  const count = await lamps.count();
  expect(count).toBeGreaterThan(0);
  for (let i = 0; i < count; i += 1) {
    // To the middle of the screen: the navigation of a phone floats over the bottom.
    await lamps.nth(i).evaluate((lamp) => lamp.scrollIntoView({ block: "center" }));
    await lamps.nth(i).click({ force: true });
    await page.waitForTimeout(100);
  }
  const calls = await page.evaluate(() => window.__demoCalls);
  expect(calls.length).toBeGreaterThan(0);
  for (const call of calls) {
    expect(call.entityId).toMatch(/^light\./);
    expect(["turn_on", "turn_off"]).toContain(call.service);
    expect(call.deliberate).toBeUndefined();
  }
});

test("Enter and Space work on the tile and on the lamp", async ({ page }) => {
  await openDemo(page, "?house=default");
  await liveTiles(page);
  await recordCalls(page);
  await recordNavigation(page);
  await lampOf(page, "living-room").focus();
  await page.keyboard.press("Enter");
  await expect(page.locator('snugboard-room-tile[area-id="living-room"] .tile')).toHaveAttribute(
    "data-state",
    "off",
  );
  await page.keyboard.press("Space");
  await expect(page.locator('snugboard-room-tile[area-id="living-room"] .tile')).toHaveAttribute(
    "data-state",
    "on",
  );
  expect(await navigations(page)).toEqual([]);
  expect((await page.evaluate(() => window.__demoCalls)).length).toBeGreaterThan(0);
  await page.evaluate(() => {
    window.__demoCalls.length = 0;
  });
  await mainOf(page, "kitchen").focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("snugboard-demo-root .page-title")).toHaveText("Kitchen");
  await page.getByRole("button", { name: "Back to the rooms" }).focus();
  await page.keyboard.press("Space");
  await expect(mainOf(page, "kitchen")).toBeFocused();
  await page.keyboard.press("Space");
  await expect(page.locator("snugboard-demo-root .page-title")).toHaveText("Kitchen");
  expect(await page.evaluate(() => window.__demoCalls)).toEqual([]);
  expect((await navigations(page)).length).toBe(2);
});

test("accessible names say the room, the state and the temperature, and what the lamp does", async ({
  page,
}) => {
  await openDemo(page, "?house=default&lang=en");
  await liveTiles(page);
  await expect(page.getByRole("button", { name: /^Living room 2 on 21\.4°/ })).toBeVisible();
  await expect(
    page.getByRole("button", { name: "2 on, Turn off the lights in Living room", exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: /Turn on the lights in Kitchen/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Kitchen Off 22\.8°/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Living room .* Humidity \d+%$/ })).toBeVisible();
  // A room without a thermometer has nothing to say about it (contract 2.5a).
  const hall = page.getByRole("button", { name: /^Hall / });
  await expect(hall).not.toHaveAccessibleName(/No temperature/);
  await expect(hall).not.toHaveAccessibleName(/\u2013/);
  await openDemo(page, "?house=default&lang=nl");
  await liveTiles(page);
  await expect(page.getByRole("button", { name: /^Living room 2 aan 21,4°/ })).toBeVisible();
  await expect(
    page.getByRole("button", { name: /Zet de lampen in Living room uit/ }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: /Zet de lampen in Kitchen aan/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "Terug naar de kamers" })).toHaveCount(0);
});

test("the controls are at least 44 by 44 px and the main control covers the tile", async ({
  page,
}) => {
  await openDemo(page, "?house=default");
  await liveTiles(page);
  const boxes = await page.evaluate(() => {
    const out: {
      kind: string;
      w: number;
      h: number;
      tw: number;
      th: number;
      dx: number;
      dy: number;
    }[] = [];
    document
      .querySelector("snugboard-demo-root")
      ?.shadowRoot?.querySelectorAll("snugboard-room-tile")
      .forEach((tile) => {
        const box = tile.shadowRoot?.querySelector(".tile")?.getBoundingClientRect();
        tile.shadowRoot?.querySelectorAll(".main, .lamp").forEach((control) => {
          const rect = control.getBoundingClientRect();
          if (!box) return;
          out.push({
            kind: control.classList.contains("main") ? "main" : "lamp",
            w: rect.width,
            h: rect.height,
            tw: box.width,
            th: box.height,
            dx: Math.abs(rect.left - box.left),
            dy: Math.abs(rect.top - box.top),
          });
        });
      });
    return out;
  });
  expect(boxes.length).toBeGreaterThan(AREAS);
  for (const box of boxes) {
    expect(box.w).toBeGreaterThanOrEqual(44);
    expect(box.h).toBeGreaterThanOrEqual(44);
    if (box.kind === "main") {
      // The border of the tile is the only difference between the two boxes.
      expect(Math.abs(box.tw - box.w)).toBeLessThanOrEqual(2);
      expect(Math.abs(box.th - box.h)).toBeLessThanOrEqual(2);
    }
  }
});

for (const theme of THEMES) {
  test(`the room page has no accessibility violations in ${theme}`, async ({ page }, info) => {
    await openDemo(page, `?house=default&theme=${theme}&room=living-room`);
    await expect(page.locator("snugboard-demo-root .page-title")).toHaveText("Living room");
    await page.screenshot({
      path: info.outputPath(`demo-room-${theme}-${info.project.name}.png`),
      fullPage: true,
    });
    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"])
      .analyze();
    const text = results.violations
      .map(
        (v) =>
          `${v.id}: ${v.help} | ${v.nodes.map((n) => n.target.map(String).join(" ")).join(", ")}`,
      )
      .join("\n");
    expect(results.violations, text).toEqual([]);
  });
}

test("a room page for a hostile room name shows it as text", async ({ page }) => {
  const seen = await openDemo(page, "?house=hostile");
  await expect(page.locator("snugboard-room-tile .tile").first()).toBeVisible();
  const count = await page.locator("snugboard-room-tile").count();
  for (let i = 0; i < count; i += 1) {
    const tile = page.locator("snugboard-room-tile .main").nth(i);
    // Away from the navigation of a phone, which floats over the bottom.
    await tile.evaluate((main) => main.scrollIntoView({ block: "center" }));
    await tile.click({ ...CORNER, force: true });
    await expect(page.locator("snugboard-room-page")).toBeVisible();
    expect(await problems(page, seen, false)).toEqual([]);
    await page.getByRole("button", { name: "Back to the rooms" }).click();
    await expect(page.locator("snugboard-demo-root .page-title")).toHaveText("Home");
  }
  expect(count).toBeGreaterThan(0);
});

test("a load makes no failed request and logs no error (no favicon 404)", async ({ page }) => {
  const failed: string[] = [];
  page.on("requestfailed", (request) =>
    failed.push(`${request.failure()?.errorText} ${request.url()}`),
  );
  page.on("response", (response) => {
    if (response.status() >= 400) failed.push(`${response.status()} ${response.url()}`);
  });
  const seen = await openDemo(page, "?house=default");
  await liveTiles(page);
  await page.waitForTimeout(500);
  expect(failed).toEqual([]);
  expect(seen.errors).toEqual([]);
  // Headless Chromium does not ask for a favicon, so also check what stops the request in Chrome:
  // an empty icon of our own, which needs no outside request and no file.
  const icon = () => page.locator('head link[rel="icon"]').getAttribute("href");
  expect(await icon()).toBe("data:,");
  await page.goto("/");
  expect(await icon()).toBe("data:,");
  await page.waitForTimeout(500);
  expect(failed).toEqual([]);
});

test("the huge house renders its rooms; the time to the first tiles is recorded", async ({
  page,
}, info) => {
  const seen = await openDemo(page, "?house=huge");
  await liveTiles(page);
  const first = await page.evaluate(() => performance.now());
  await expect(tiles(page)).toHaveCount(60);
  const all = await page.evaluate(() => performance.now());
  await expect(page.locator("snugboard-demo-root h2")).toHaveCount(6);
  info.annotations.push({
    type: "time to first tiles",
    description: `${Math.round(first)} ms to the first live tile, ${Math.round(all)} ms to all 60`,
  });
  console.log(
    `huge house [${info.project.name}]: first live tile after ${Math.round(first)} ms, all 60 tiles after ${Math.round(all)} ms`,
  );
  await page.screenshot({ path: info.outputPath(`demo-huge-${info.project.name}.png`) });
  expect(seen.errors).toEqual([]);
});
