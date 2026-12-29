// The helper that every card test of 1.4 to 1.7 uses (browser side): mount one card with one item,
// record what is sent, run axe, and check 150 px and 200 % text. The page is bundled for the floor
// of the product (decision 0008) and served from memory, so nothing is built to disk.
//
//   const card = await openCard(page, baseURL, { id: "switch.a", state: "on" });
//   await card.press("Turn off");
//   expect(await card.calls()).toEqual([{ entityId: "switch.a", service: "turn_off" }]);
import { fileURLToPath } from "node:url";
import AxeBuilder from "@axe-core/playwright";
import type { Locator, Page } from "@playwright/test";
import { build } from "esbuild";
import { expect } from "../fixtures.ts";
import type { Answer, EntitySpec, ShowOptions } from "./card-preview.ts";

const PAGE = "/__card/preview.html";
const TARGETS = ["chrome67", "edge79", "firefox98", "safari15.4"];

const bundles = new Map<string, Promise<string>>();
function bundled(entry: string): Promise<string> {
  let bundle = bundles.get(entry);
  if (bundle === undefined) {
    bundle = build({
      entryPoints: [entry],
      bundle: true,
      write: false,
      format: "esm",
      target: TARGETS,
      minify: false,
      logLevel: "silent",
    }).then((result) => result.outputFiles[0]?.text ?? "");
    bundles.set(entry, bundle);
  }
  return bundle;
}

/**
 * Serves a test page that holds one element, bundled for the floor of the product (decision 0008),
 * from memory at `path`, and opens it. Shared by the card page and the controls page.
 */
export async function openPreview(
  page: Page,
  baseURL: string | undefined,
  options: { entry: string; path: string; element: string; theme: string; language: string },
): Promise<void> {
  const script = await bundled(options.entry);
  const body = `<!doctype html><html lang="${options.language}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Card</title></head><body style="margin:0"><main><h1 style="position:absolute;left:-9999px">Card</h1><${options.element} data-theme="${options.theme}"></${options.element}></main><script type="module">${script.replace(/<\/script/g, "<\\/script")}</script></body></html>`;
  await page.route(`${baseURL}${options.path}`, (route) =>
    route.fulfill({ contentType: "text/html", body }),
  );
  await page.goto(options.path);
}

export const THEMES = ["black", "grey", "white", "pastel"] as const;

export interface CardHandle {
  readonly page: Page;
  /** The card surface. */
  readonly surface: Locator;
  /** Shows another item or another state in the same card. */
  show(spec: EntitySpec, options?: ShowOptions): Promise<void>;
  /** Every call that reached the source. */
  calls(): Promise<{ entityId: string; service: string; data?: unknown; deliberate?: unknown }[]>;
  /** The entity ids of the history events the card sent. */
  history(): Promise<string[]>;
  /** How the source answers the next calls. */
  answer(mode: Answer): Promise<void>;
  release(): Promise<void>;
  /** The button with this name. */
  button(name: string | RegExp): Locator;
  press(name: string | RegExp): Promise<void>;
  /** Fails on any violation of the rules of WCAG 2.2 AA and best practice. */
  axe(): Promise<void>;
  /** No part of the card reaches outside a column of 150 px, and every control is 44 by 44 px. */
  fitsNarrow(): Promise<void>;
  /** Doubles every font size token: the card must still hold and cut nothing. */
  doubleText(): Promise<void>;
}

export async function openCard(
  page: Page,
  baseURL: string | undefined,
  spec: EntitySpec,
  options: ShowOptions & { theme?: string } = {},
): Promise<CardHandle> {
  const theme = options.theme ?? "black";
  const language = options.language ?? "en";
  await openPreview(page, baseURL, {
    entry: fileURLToPath(new URL("./card-preview.ts", import.meta.url)),
    path: PAGE,
    element: "snugboard-card-preview",
    theme,
    language,
  });
  await page.waitForFunction(() => window.__card !== undefined);
  await page.evaluate(([s, o]) => window.__card.show(s as EntitySpec, o as ShowOptions), [
    spec,
    options,
  ] as const);
  const surface = page.locator("snugboard-card-preview .slot .card");
  await expect(surface).toBeVisible();

  const handle: CardHandle = {
    page,
    surface,
    show: (next, shown) =>
      page.evaluate(([s, o]) => window.__card.show(s as EntitySpec, o as ShowOptions), [
        next,
        shown ?? {},
      ] as const),
    calls: () => page.evaluate(() => JSON.parse(JSON.stringify(window.__card.calls))),
    history: () => page.evaluate(() => [...window.__card.history]),
    answer: (mode) =>
      page.evaluate((m) => {
        window.__card.answer = m;
      }, mode),
    release: () => page.evaluate(() => window.__card.release()),
    button: (name) => surface.getByRole("button", { name }),
    press: (name) => handle.button(name).click(),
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
    async fitsNarrow() {
      await page.evaluate(() => {
        const slot = document
          .querySelector("snugboard-card-preview")
          ?.shadowRoot?.querySelector<HTMLElement>(".slot");
        if (slot) slot.style.maxWidth = "150px";
      });
      await settle(page);
      await checkFit(page);
    },
    async doubleText() {
      await page.evaluate(() => {
        const host = document.querySelector("snugboard-card-preview") as HTMLElement;
        const style = getComputedStyle(host);
        for (const name of ["label", "meta", "body", "row-title", "number-small"]) {
          const value = Number.parseFloat(style.getPropertyValue(`--sb-font-size-${name}`));
          if (value > 0) host.style.setProperty(`--sb-font-size-${name}`, `${value * 2}px`);
        }
      });
      await settle(page);
      await checkFit(page);
    },
  };
  return handle;
}

/** Two frames: a card that measures its own width (the wide form) has seen the new size. */
export async function settle(page: Page): Promise<void> {
  await page.evaluate(
    () =>
      new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
  );
}

/** Nothing sticks out of the card, and no text is cut by its box. */
async function checkFit(page: Page): Promise<void> {
  const problems = await page.evaluate(() => {
    const out: string[] = [];
    const slot = document
      .querySelector("snugboard-card-preview")
      ?.shadowRoot?.querySelector(".slot");
    const inner = slot?.querySelector("snugboard-card")?.shadowRoot?.firstElementChild;
    const surface = inner?.shadowRoot?.querySelector<HTMLElement>(".card");
    const root = surface ?? null;
    if (root === null) return ["no card found"];
    const box = root.getBoundingClientRect();
    const walk = (node: Element) => {
      const element = node as HTMLElement;
      const rect = element.getBoundingClientRect();
      if (rect.width > 0 && (rect.right > box.right + 1 || rect.left < box.left - 1)) {
        out.push(`${element.className || element.localName} sticks out`);
      }
      if (element.matches(".btn, .history, input") && (rect.width < 43.5 || rect.height < 43.5)) {
        out.push(`${element.className || element.localName} is ${rect.width}x${rect.height}`);
      }
      if (
        element.scrollWidth > element.clientWidth + 1 &&
        getComputedStyle(element).overflowX !== "visible"
      ) {
        out.push(`${element.className || element.localName} cuts its content`);
      }
      for (const child of Array.from(element.children)) walk(child);
      if (element.shadowRoot)
        for (const child of Array.from(element.shadowRoot.children)) walk(child);
    };
    walk(root);
    return out;
  });
  expect(problems).toEqual([]);
}
