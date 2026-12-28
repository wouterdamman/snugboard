// Browser proof of the sample tile (0.6.3, 0.6.5): all states on phone, tablet and desktop in all
// four themes, a real Tab test, an axe scan, reduced motion, hostile names, and the rule that only
// the root sets the theme. Screenshots go to the test output folder (never committed).

import { fileURLToPath } from "node:url";
import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { build } from "esbuild";
import { expect, test } from "../fixtures.ts";

const THEMES = ["black", "grey", "white", "pastel"] as const;
const PREVIEW = "/__design/preview.html";
const ENTRY = fileURLToPath(new URL("./preview.ts", import.meta.url));
// Same floor as the product build (decision 0008).
const TARGETS = ["chrome67", "edge79", "firefox98", "safari15.4"];

let bundle: Promise<string> | undefined;
function bundled(): Promise<string> {
  bundle ??= build({
    entryPoints: [ENTRY],
    bundle: true,
    write: false,
    format: "esm",
    target: TARGETS,
    minify: false,
    logLevel: "silent",
  }).then((result) => result.outputFiles[0]?.text ?? "");
  return bundle;
}

async function openPreview(page: Page, baseURL: string | undefined, theme: string): Promise<void> {
  const script = await bundled();
  await page.route(`${baseURL}${PREVIEW}`, (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Design preview</title></head><body style="margin:0"><main><h1 style="position:absolute;left:-9999px">Design preview</h1><snugboard-preview-root data-theme="${theme}"></snugboard-preview-root></main><script type="module">${script.replace(/<\/script/g, "<\\/script")}</script></body></html>`,
    }),
  );
  await page.goto(PREVIEW);
  await expect(page.locator("snugboard-room-tile")).toHaveCount(10);
  await page.evaluate(() => {
    const root = document.querySelector("snugboard-preview-root") as HTMLElement & {
      compact: boolean;
    };
    root.compact = window.innerWidth < 600;
  });
  await page.waitForFunction(() => {
    const ids = [
      "on",
      "off",
      "attention",
      "alarm",
      "unavailable",
      "loading",
      "empty",
      "stale",
      "offline",
      "hostile",
    ];
    return ids.every((id) => window.__tile(id)?.shadowRoot?.querySelector(".tile") != null);
  });
}

for (const theme of THEMES) {
  test(`all states render in ${theme} and nothing runs`, async ({ page, baseURL }, info) => {
    const failed: string[] = [];
    page.on("pageerror", (error) => failed.push(error.message));
    await openPreview(page, baseURL, theme);
    await page.screenshot({
      path: info.outputPath(`tiles-${theme}-${info.project.name}.png`),
      fullPage: true,
    });
    expect(failed).toEqual([]);
  });

  test(`no accessibility violations in ${theme}`, async ({ page, baseURL }) => {
    await openPreview(page, baseURL, theme);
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

test("every state differs by more than colour", async ({ page, baseURL }) => {
  await openPreview(page, baseURL, "black");
  const rows = await page.evaluate(() =>
    ["on", "off", "attention", "alarm", "unavailable", "loading", "empty"].map((id) => {
      const tile = window.__tile(id);
      const button = tile?.shadowRoot?.querySelector(".tile") as HTMLElement;
      const pill = button.querySelector(".state-pill") as HTMLElement;
      const style = getComputedStyle(button);
      return {
        id,
        word: pill.textContent?.trim() ?? "",
        icon: pill.querySelector("path")?.getAttribute("d")?.slice(0, 40) ?? "",
        border: style.borderTopStyle,
        shadow: style.boxShadow,
        bars: button.querySelectorAll(".bar").length,
      };
    }),
  );
  const signatures = rows.map((r) =>
    [r.word, r.icon, r.border, r.shadow === "none" ? "" : "ring", r.bars].join("|"),
  );
  expect(new Set(signatures).size, JSON.stringify(rows, null, 1)).toBe(rows.length);
  // Words and icons alone already tell the states apart.
  expect(new Set(rows.map((r) => `${r.word}|${r.icon}`)).size).toBe(rows.length);
});

test("Tab visits every tile in order, shows the shared focus ring, and a key press switches a light", async ({
  page,
  baseURL,
}) => {
  await openPreview(page, baseURL, "black");
  const order: string[] = [];
  for (let i = 0; i < 10; i += 1) {
    await page.keyboard.press("Tab");
    order.push(
      await page.evaluate(() => {
        const host = document.querySelector("snugboard-preview-root")?.shadowRoot?.activeElement;
        return host?.getAttribute("data-scene") ?? "none";
      }),
    );
  }
  expect(order).toEqual([
    "on",
    "off",
    "attention",
    "alarm",
    "unavailable",
    "loading",
    "empty",
    "stale",
    "offline",
    "hostile",
  ]);
  // Keyboard focus shows a ring.
  const ring = await page.evaluate(() => {
    const tile = window.__tile("on")?.shadowRoot?.querySelector(".tile") as HTMLElement;
    tile.focus();
    const style = getComputedStyle(tile);
    return { style: style.outlineStyle, width: style.outlineWidth };
  });
  expect(ring).toEqual({ style: "solid", width: "2px" });
  // Space on the lit room turns its light off. A room that is unavailable does nothing.
  await page.locator('snugboard-room-tile[data-scene="on"] .tile').focus();
  await page.keyboard.press("Space");
  const calls = await page.evaluate(() => window.__calls);
  expect(calls.length).toBeGreaterThan(0);
  for (const call of calls) {
    expect(call.entityId).toMatch(/^light\./);
    expect(call.service).toBe("turn_off");
  }
  await page.evaluate(() => {
    window.__calls.length = 0;
  });
  await page.locator('snugboard-room-tile[data-scene="unavailable"] .tile').click({ force: true });
  expect(await page.evaluate(() => window.__calls.length)).toBe(0);
});

test("only the root sets the theme: a tile in a grey root gets the grey card", async ({
  page,
  baseURL,
}) => {
  await openPreview(page, baseURL, "grey");
  const result = await page.evaluate(() => {
    const tile = window.__tile("off") as HTMLElement;
    const button = tile.shadowRoot?.querySelector(".tile") as HTMLElement;
    const sheets = Array.from(tile.shadowRoot?.adoptedStyleSheets ?? []).map((s) =>
      Array.from(s.cssRules)
        .map((r) => r.cssText)
        .join("\n"),
    );
    return {
      variable: getComputedStyle(tile).getPropertyValue("--sb-surface-card").trim(),
      background: getComputedStyle(button).backgroundColor,
      tileOwnsTheme: sheets.some((text) => text.includes("--sb-surface-card:")),
    };
  });
  expect(result.variable).toBe("#3a3a3d");
  expect(result.background).toBe("rgb(58, 58, 61)");
  expect(result.tileOwnsTheme).toBe(false);
});

test("with reduced motion nothing animates, without it the loading bars pulse", async ({
  page,
  baseURL,
}) => {
  await openPreview(page, baseURL, "black");
  // Document.getAnimations does not reach into shadow roots in Chromium, so ask the bars.
  const count = () =>
    page.evaluate(() => {
      const bars = window.__tile("loading")?.shadowRoot?.querySelectorAll(".bar");
      return Array.from(bars ?? []).reduce((sum, bar) => sum + bar.getAnimations().length, 0);
    });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  expect(await count()).toBeGreaterThan(0);
  await page.emulateMedia({ reducedMotion: "reduce" });
  expect(await count()).toBe(0);
});

test("a hostile room name stays text", async ({ page, baseURL }) => {
  await openPreview(page, baseURL, "black");
  const result = await page.evaluate(() => {
    const tile = window.__tile("hostile") as HTMLElement;
    const name = tile.shadowRoot?.querySelector(".name") as HTMLElement;
    const button = tile.shadowRoot?.querySelector(".tile") as HTMLElement;
    return {
      images: tile.shadowRoot?.querySelectorAll("img").length ?? -1,
      title: document.title,
      text: name.textContent ?? "",
      overflows:
        button.scrollWidth > button.clientWidth + 1 ||
        name.getBoundingClientRect().bottom > button.getBoundingClientRect().bottom,
    };
  });
  expect(result.images).toBe(0);
  expect(result.title).toBe("Design preview");
  expect(result.text).toContain("<img");
  expect(result.overflows).toBe(false);
});
