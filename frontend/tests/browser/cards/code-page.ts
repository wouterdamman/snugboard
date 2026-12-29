// The helper of the tests of a card that can ask for a code (browser side). It mounts one card on
// a page whose source calls itself live, so the confirmation dialog opens, and gives what the
// dialog needs: the buttons, the code field, a search for a canary code, and what the console said.
// Like card-page.ts, the page is bundled for the floor of the product and served from memory.
//
//   const card = await openCodeCard(page, baseURL, { id: "lock.a", state: "locked" });
//   await card.press("Unlock");
//   await card.confirm();
import { fileURLToPath } from "node:url";
import AxeBuilder from "@axe-core/playwright";
import type { ConsoleMessage, Locator, Page } from "@playwright/test";
import { build } from "esbuild";
import { expect } from "../fixtures.ts";
import type { EntitySpec, ShowOptions } from "./card-preview.ts";
import type { Answer } from "./code-preview.ts";

const PAGE = "/__code/code.html";
const ENTRY = fileURLToPath(new URL("./code-preview.ts", import.meta.url));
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

export const THEMES = ["black", "grey", "white", "pastel"] as const;

/** The invented code of the tests. Searched for everywhere, and allowed only in the call. */
export const CANARY = "7Qz-canary-41";

export interface Sent {
  entityId: string;
  service: string;
  data?: Record<string, unknown>;
  deliberate?: { entityId: string; service: string; data?: Record<string, unknown> };
}

export interface CodeCardHandle {
  readonly page: Page;
  readonly surface: Locator;
  /** Everything the page wrote to the console, and every error of the page. */
  readonly console: string[];
  show(spec: EntitySpec, options?: ShowOptions): Promise<void>;
  /** The calls that reached the source, as they were sent. */
  calls(): Promise<Sent[]>;
  /** The calls as one text, to search. */
  callsText(): Promise<string>;
  answer(mode: Answer): Promise<void>;
  release(): Promise<void>;
  late(on: boolean): Promise<void>;
  button(name: string | RegExp): Locator;
  press(name: string | RegExp): Promise<void>;
  /** The dialog, and its parts. */
  dialog: Locator;
  field: Locator;
  dialogButton(name: string | RegExp): Locator;
  /** Waits until the dialog is open, and until its confirm control is armed. */
  armed(): Promise<void>;
  /** Waits for the delay, and presses the confirm control. */
  confirm(): Promise<void>;
  cancel(): Promise<void>;
  isOpen(): Promise<boolean>;
  /** Every place where the text is in the page, the elements, the events, the storage or the address. */
  find(needle: string): Promise<string[]>;
  axe(): Promise<void>;
  fitsNarrow(): Promise<void>;
  doubleText(): Promise<void>;
}

export async function openCodeCard(
  page: Page,
  baseURL: string | undefined,
  spec: EntitySpec,
  options: ShowOptions & { theme?: string } = {},
): Promise<CodeCardHandle> {
  const script = await bundled();
  const theme = options.theme ?? "black";
  const language = options.language ?? "en";
  const log: string[] = [];
  page.on("console", (message: ConsoleMessage) => log.push(`${message.type()}: ${message.text()}`));
  page.on("pageerror", (error) => log.push(`pageerror: ${error.message}`));
  await page.route(`${baseURL}${PAGE}`, (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<!doctype html><html lang="${language}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Card</title></head><body style="margin:0"><main><h1 style="position:absolute;left:-9999px">Card</h1><snugboard-code-preview data-theme="${theme}"></snugboard-code-preview></main><script type="module">${script.replace(/<\/script/g, "<\\/script")}</script></body></html>`,
    }),
  );
  await page.goto(PAGE);
  await page.waitForFunction(() => window.__code !== undefined);
  await page.evaluate(([s, o]) => window.__code.show(s as EntitySpec, o as ShowOptions), [
    spec,
    options,
  ] as const);
  const surface = page.locator("snugboard-code-preview snugboard-card .card");
  await expect(surface).toBeVisible();
  const dialog = page.locator("snugboard-code-preview snugboard-deliberate-dialog dialog");

  const handle: CodeCardHandle = {
    page,
    surface,
    console: log,
    show: (next, shown) =>
      page.evaluate(([s, o]) => window.__code.show(s as EntitySpec, o as ShowOptions), [
        next,
        shown ?? {},
      ] as const),
    calls: () => page.evaluate(() => window.__code.calls().map((text) => JSON.parse(text))),
    callsText: () => page.evaluate(() => window.__code.calls().join("\n")),
    answer: (mode) =>
      page.evaluate((m) => {
        window.__code.answer = m;
      }, mode),
    release: () => page.evaluate(() => window.__code.release()),
    late: (on) => page.evaluate((v) => window.__code.late(v), on),
    button: (name) => surface.getByRole("button", { name }),
    press: (name) => handle.button(name).click(),
    dialog,
    field: dialog.locator("snugboard-code-field input"),
    dialogButton: (name) => dialog.getByRole("button", { name }),
    async armed() {
      await expect(dialog.locator(".confirm")).toHaveAttribute("aria-disabled", "false", {
        timeout: 3_000,
      });
    },
    async confirm() {
      await handle.armed();
      await dialog.locator(".confirm").click();
    },
    cancel: () => dialog.locator(".cancel").click(),
    isOpen: () =>
      page.evaluate(
        () => window.__code.dialog()?.shadowRoot?.querySelector("dialog")?.open ?? false,
      ),
    find: (needle) => page.evaluate((n) => window.__code.find(n), needle),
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
          .querySelector("snugboard-code-preview")
          ?.shadowRoot?.querySelector<HTMLElement>(".slot");
        if (slot) slot.style.maxWidth = "150px";
      });
      await checkFit(page);
    },
    async doubleText() {
      await page.evaluate(() => {
        const host = document.querySelector("snugboard-code-preview") as HTMLElement;
        const style = getComputedStyle(host);
        for (const name of ["label", "meta", "body", "row-title", "number-small"]) {
          const value = Number.parseFloat(style.getPropertyValue(`--sb-font-size-${name}`));
          if (value > 0) host.style.setProperty(`--sb-font-size-${name}`, `${value * 2}px`);
        }
      });
      await checkFit(page);
    },
  };
  return handle;
}

/** Nothing sticks out of the card, every control is 44 by 44 px, and no text is cut. */
async function checkFit(page: Page): Promise<void> {
  const problems = await page.evaluate(() => {
    const out: string[] = [];
    const slot = document
      .querySelector("snugboard-code-preview")
      ?.shadowRoot?.querySelector(".slot");
    const inner = slot?.querySelector("snugboard-card")?.shadowRoot?.firstElementChild;
    const root = inner?.shadowRoot?.querySelector<HTMLElement>(".card") ?? null;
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
