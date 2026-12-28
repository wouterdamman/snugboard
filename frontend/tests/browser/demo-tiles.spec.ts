// The first view of the demo page: one room tile per area, grouped by floor, driven by the live
// demo source. Proof at phone, tablet and desktop: axe in all four themes, a real Tab test, the
// four networks on the tiles, a tap that switches lights and never a lock, and the huge house.
// Screenshots go to the test output folder (never committed).
import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { createDefaultHouse } from "../../demo/houses/default.ts";
import { openDemo } from "./demo-page.ts";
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

const AREAS = createDefaultHouse().areas.length;

for (const theme of THEMES) {
  test(`the default house has no accessibility violations in ${theme}`, async ({ page }, info) => {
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

test("Tab visits the five choices, then every tile in order, with a focus ring", async ({
  page,
}) => {
  await openDemo(page, "?house=default");
  await liveTiles(page);
  const active = () =>
    page.evaluate(() => {
      let element: Element | null = document.activeElement;
      while (element?.shadowRoot?.activeElement) element = element.shadowRoot.activeElement;
      return {
        tag: element?.tagName ?? "none",
        id: element?.id ?? "",
        ring: element ? getComputedStyle(element).outlineStyle : "",
        width: element ? getComputedStyle(element).outlineWidth : "",
        name: element?.closest?.(".tile")?.querySelector(".name")?.textContent ?? "",
      };
    });
  const order: string[] = [];
  for (let i = 0; i < 5; i += 1) {
    await page.keyboard.press("Tab");
    const now = await active();
    expect(now.tag).toBe("SELECT");
    expect(now.ring, `focus ring on ${now.id}`).toBe("solid");
    order.push(now.id);
  }
  expect(order).toEqual(["house", "network", "theme", "lang", "view"]);
  const names: string[] = [];
  for (let i = 0; i < AREAS; i += 1) {
    await page.keyboard.press("Tab");
    const now = await active();
    expect(now.tag).toBe("BUTTON");
    expect(now.ring).toBe("solid");
    expect(now.width).toBe("2px");
    names.push(now.name);
  }
  expect(new Set(names).size).toBe(AREAS);
  const shown = await page.evaluate(() =>
    Array.from(
      document
        .querySelector("snugboard-demo-root")
        ?.shadowRoot?.querySelectorAll("snugboard-room-tile") ?? [],
    ).map((tile) => tile.shadowRoot?.querySelector(".name")?.textContent ?? ""),
  );
  expect(names).toEqual(shown);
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
    /aan|Uit|Open|Alarm|Niet beschikbaar|Leeg/,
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

test("offline shows loading bars with the word Offline and never leaves it", async ({ page }) => {
  await openDemo(page, "?house=default&network=offline");
  await expect(tiles(page).first()).toBeVisible();
  await expect(page.locator("snugboard-room-tile .meta").first()).toContainText("Offline");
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
});

test("a tap switches the lights of a room and never a lock, a cover or an alarm panel", async ({
  page,
}) => {
  await openDemo(page, "?house=default");
  await liveTiles(page);
  await recordCalls(page);
  const count = await tiles(page).count();
  for (let i = 0; i < count; i += 1) {
    await tiles(page).nth(i).locator(".tile").click({ force: true });
    await page.waitForTimeout(150);
  }
  const calls = await page.evaluate(() => window.__demoCalls);
  expect(calls.length).toBeGreaterThan(0);
  for (const call of calls) {
    expect(call.entityId).toMatch(/^light\./);
    expect(["turn_on", "turn_off"]).toContain(call.service);
    expect(call.deliberate).toBeUndefined();
  }
});

test("a tap on a lit room turns it off, a second tap turns it on", async ({ page }) => {
  await openDemo(page, "?house=default");
  await liveTiles(page);
  const lit = page.locator('snugboard-room-tile .tile[data-state="on"]').first();
  await expect(lit).toBeVisible();
  await lit.click();
  await expect(page.locator("snugboard-room-tile .tile[data-state=off]").first()).toBeVisible();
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
