// The helper that the tests of the history pop-up use (browser side): mounts the preview page of
// `history-preview.ts`, serves it from memory, and gives short ways to open the pop-up, to answer or
// hold its requests, and to build the answers of a source.
import { fileURLToPath } from "node:url";
import AxeBuilder from "@axe-core/playwright";
import type { Locator, Page } from "@playwright/test";
import { build } from "esbuild";
import { expect } from "../fixtures.ts";
import type { Recorded, Reply } from "./history-preview.ts";

export type { Recorded, Reply };

const PAGE = "/__history/preview.html";
const ENTRY = fileURLToPath(new URL("./history-preview.ts", import.meta.url));
const TARGETS = ["chrome67", "edge79", "firefox98", "safari15.4"];

let bundle: Promise<string> | undefined;
function bundled(): Promise<string> {
  bundle ??= build({
    entryPoints: [ENTRY],
    bundle: true,
    write: false,
    // Nobody chooses a font here.
    loader: { ".woff2": "empty" },
    format: "esm",
    target: TARGETS,
    minify: false,
    logLevel: "silent",
  }).then((result) => result.outputFiles[0]?.text ?? "");
  return bundle;
}

export const HOUR = 3_600_000;
export const THEMES = ["black", "grey", "white", "pastel"] as const;

/** Buckets that touch, over `periodMs` ending at `clock`. `mean` gives the average of bucket i. */
export function numericReply(
  clock: number,
  periodMs: number,
  options: {
    count?: number;
    mean?: (i: number) => number;
    min?: (i: number) => number;
    max?: (i: number) => number;
    holes?: number[];
    unit?: string | null;
  } = {},
): Reply {
  const count = options.count ?? 24;
  const start = clock - periodMs;
  const buckets = [];
  for (let i = 0; i < count; i += 1) {
    if (options.holes?.includes(i)) continue;
    const mean = options.mean?.(i) ?? 20 + (i % 4);
    buckets.push({
      from: start + Math.floor((i * periodMs) / count),
      to: start + Math.floor(((i + 1) * periodMs) / count),
      mean,
      min: options.min?.(i) ?? mean - 1,
      max: options.max?.(i) ?? mean + 1,
      count: 4,
    });
  }
  return { kind: "numeric", buckets, unit: options.unit === undefined ? "\u00b0C" : options.unit };
}

export interface Piece {
  /** Hours before the opening. */
  readonly fromAgo: number;
  readonly toAgo: number;
  readonly value: string;
  readonly availability?: "available" | "unavailable" | "unknown";
}

export function spansReply(clock: number, pieces: readonly Piece[]): Reply {
  return {
    kind: "spans",
    spans: pieces.map((p) => ({
      from: clock - p.fromAgo * HOUR,
      to: clock - p.toAgo * HOUR,
      value: p.value,
      availability: p.availability ?? "available",
    })),
  };
}

export interface HistoryHandle {
  readonly page: Page;
  readonly dialog: Locator;
  /** The clock of the pop-up: the end of every period. */
  readonly clock: number;
  trigger(): Locator;
  open(entityId?: string): Promise<void>;
  reply(reply: Reply): Promise<void>;
  hold(): Promise<void>;
  resolve(index: number, reply: Reply): Promise<void>;
  requests(): Promise<Recorded[]>;
  period(name: string | RegExp): Promise<void>;
  setHome(options?: { connection?: string; without?: string[] }): Promise<void>;
  axe(): Promise<void>;
  /** The element that has the focus, through shadow roots, as a short text. */
  focused(): Promise<string>;
}

export async function openHistoryPage(
  page: Page,
  baseURL: string | undefined,
  options: { theme?: string; language?: string; clock?: number } = {},
): Promise<HistoryHandle> {
  const script = await bundled();
  const language = options.language ?? "en";
  await page.route(`${baseURL}${PAGE}`, (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<!doctype html><html lang="${language}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>History</title></head><body style="margin:0"><main><h1 style="position:absolute;left:-9999px">History</h1><snugboard-history-preview data-theme="${options.theme ?? "black"}" language="${language}"></snugboard-history-preview></main><script type="module">${script.replace(/<\/script/g, "<\\/script")}</script></body></html>`,
    }),
  );
  await page.goto(PAGE);
  await page.waitForFunction(() => window.__history !== undefined);
  const clock = options.clock ?? Date.now();
  await page.evaluate((c) => {
    window.__history.clock = c;
  }, clock);
  const dialog = page.locator("snugboard-history-preview snugboard-history-dialog dialog");
  const handle: HistoryHandle = {
    page,
    dialog,
    clock,
    trigger: () => page.locator("snugboard-history-preview button.open"),
    async open(entityId) {
      if (entityId !== undefined) {
        await page.evaluate((id) => {
          window.__history.target = id;
        }, entityId);
      }
      await handle.trigger().click();
      await expect(dialog).toBeVisible();
    },
    reply: (reply) =>
      page.evaluate((r) => {
        window.__history.reply = r;
        window.__history.mode = "now";
      }, reply),
    hold: () =>
      page.evaluate(() => {
        window.__history.mode = "hold";
      }),
    resolve: (index, reply) =>
      page.evaluate(([i, r]) => window.__history.resolve(i as number, r as Reply), [
        index,
        reply,
      ] as const),
    requests: () => page.evaluate(() => JSON.parse(JSON.stringify(window.__history.requests))),
    period: (name) => dialog.getByRole("button", { name }).click(),
    setHome: (home) => page.evaluate((h) => window.__history.setHome(h as never), home ?? {}),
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
    focused: () =>
      page.evaluate(() => {
        let active: Element | null = document.activeElement;
        let last = "";
        while (active) {
          last = `${active.localName}:${(active.getAttribute("aria-label") ?? active.textContent ?? "").trim().slice(0, 30)}`;
          active = active.shadowRoot?.activeElement ?? null;
        }
        return last;
      }),
  };
  return handle;
}

/** Nothing of the dialog reaches outside the sheet, no text is cut, and every control is 44 by 44. */
export async function fitsSheet(page: Page): Promise<void> {
  const problems = await page.evaluate(() => {
    const out: string[] = [];
    const dialog = document
      .querySelector("snugboard-history-preview")
      ?.shadowRoot?.querySelector("snugboard-history-dialog")
      ?.shadowRoot?.querySelector("dialog");
    const sheet = dialog?.querySelector<HTMLElement>(".sheet");
    if (!dialog || !sheet) return ["no dialog"];
    const box = dialog.getBoundingClientRect();
    if (sheet.scrollWidth > sheet.clientWidth + 1) out.push("the sheet scrolls sideways");
    const walk = (element: Element) => {
      const rect = element.getBoundingClientRect();
      if (rect.width > 0 && (rect.right > box.right + 1 || rect.left < box.left - 1)) {
        out.push(`${element.className || element.localName} sticks out`);
      }
      if (element.localName === "button" && (rect.width < 43.5 || rect.height < 43.5)) {
        out.push(`button ${element.textContent?.trim()} is ${rect.width}x${rect.height}`);
      }
      for (const child of Array.from(element.children)) walk(child);
    };
    walk(sheet);
    return out;
  });
  expect(problems).toEqual([]);
}
