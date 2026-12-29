// The helper of the security page tests (browser side): mounts the page on a house that the test
// gives, and reads what the page shows. Bundled for the floor of the product, served from memory.
import { fileURLToPath } from "node:url";
import AxeBuilder from "@axe-core/playwright";
import type { Locator, Page } from "@playwright/test";
import { openPreview } from "../cards/card-page.ts";
import { expect } from "../fixtures.ts";
import type { HouseOptions, ThingSpec } from "./security-preview.ts";

export type { HouseOptions, ThingSpec };

const PAGE = "/__security/preview.html";
export const THEMES = ["black", "grey", "white", "pastel"] as const;

export interface SecurityHandle {
  readonly page: Page;
  readonly summary: Locator;
  show(things: readonly ThingSpec[], options?: HouseOptions): Promise<void>;
  change(thing: ThingSpec): Promise<void>;
  /** The headings of the groups, in order. */
  sections(): Promise<string[]>;
  /** The item ids of the cards of one section, in order. */
  cards(section: string): Promise<string[]>;
  /** Draws every lazy cell now, so a test can read all the cards. */
  drawAll(): Promise<void>;
  axe(): Promise<void>;
  /** Nothing scrolls sideways and nothing sticks out of the page. */
  fits(): Promise<void>;
}

export async function openSecurity(
  page: Page,
  baseURL: string | undefined,
  things: readonly ThingSpec[],
  options: HouseOptions & { theme?: string } = {},
): Promise<SecurityHandle> {
  await openPreview(page, baseURL, {
    entry: fileURLToPath(new URL("./security-preview.ts", import.meta.url)),
    path: PAGE,
    element: "snugboard-security-preview",
    theme: options.theme ?? "black",
    language: options.language ?? "en",
  });
  await page.waitForFunction(() => window.__security !== undefined);
  await page.evaluate(([t, o]) => window.__security.show(t as ThingSpec[], o as HouseOptions), [
    things,
    options,
  ] as const);
  const summary = page.locator("snugboard-security-page .summary");
  await expect(summary).toBeVisible();

  const handle: SecurityHandle = {
    page,
    summary,
    show: (next, shown) =>
      page.evaluate(([t, o]) => window.__security.show(t as ThingSpec[], o as HouseOptions), [
        next,
        shown ?? {},
      ] as const),
    change: (thing) => page.evaluate((t) => window.__security.change(t as ThingSpec), thing),
    sections: () =>
      page
        .locator("snugboard-security-page h2")
        .evaluateAll((nodes) => nodes.map((n) => n.textContent ?? "")),
    cards: (section) =>
      page
        .locator(`snugboard-security-page section[data-section="${section}"] snugboard-card`)
        .evaluateAll((nodes) => nodes.map((n) => n.getAttribute("item-id") ?? "")),
    drawAll: () =>
      page.evaluate(
        () =>
          new Promise<void>((done) =>
            // Two frames, so the page has drawn what the last change made.
            requestAnimationFrame(() =>
              requestAnimationFrame(() => {
                for (const cell of document.querySelectorAll(
                  "snugboard-security-page snugboard-lazy-cell",
                )) {
                  (cell as unknown as { drawNow(): void }).drawNow();
                }
                done();
              }),
            ),
          ),
      ),
    async axe() {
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
    },
    async fits() {
      const problems = await page.evaluate(() => {
        const out: string[] = [];
        const root = document.documentElement;
        if (root.scrollWidth > root.clientWidth + 1) out.push("the page scrolls sideways");
        const walk = (node: Element) => {
          const el = node as HTMLElement;
          if (el.matches?.(".summary, h2, .plain, .notice")) {
            if (el.scrollWidth > el.clientWidth + 1)
              out.push(`${el.className || el.localName} is cut`);
          }
          for (const child of Array.from(el.children)) walk(child);
          if (el.shadowRoot) for (const child of Array.from(el.shadowRoot.children)) walk(child);
        };
        walk(document.body);
        return out;
      });
      expect(problems).toEqual([]);
    },
  };
  return handle;
}

/** A calm house with one thing of every group. */
export const CALM_HOUSE: readonly ThingSpec[] = [
  { id: "lock.front", state: "locked", name: "Front lock" },
  { id: "alarm_control_panel.main", state: "disarmed", name: "Main panel" },
  { id: "cover.garage", state: "closed", attributes: { device_class: "garage" }, name: "Garage" },
  {
    id: "binary_sensor.door",
    state: "off",
    attributes: { device_class: "door" },
    name: "Back door",
  },
  {
    id: "binary_sensor.smoke",
    state: "off",
    attributes: { device_class: "smoke" },
    name: "Hall smoke",
  },
  { id: "valve.water", state: "open", name: "Water valve" },
];
