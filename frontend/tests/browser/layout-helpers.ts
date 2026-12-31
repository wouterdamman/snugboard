// Shared by the browser tests of the layouts (1.8): the test page with a frame, a navigation and a
// grid, built from layout-page.ts, and the screen choices.
import { fileURLToPath } from "node:url";
import type { Page } from "@playwright/test";
import { build } from "esbuild";

export const CHOICES = ["auto", "phone", "tablet", "desktop"] as const;
export const KEY = "snugboard.screen";

const ENTRY = fileURLToPath(new URL("./layout-page.ts", import.meta.url));
// Same floor as the product build (decision 0008).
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

/** Opens the layout test page. `search` is for example `?nav=1&header=1&persist=1`. */
export async function openLayout(page: Page, search: string): Promise<void> {
  const script = await bundled();
  await page.route("**/__fixture/layout.html*", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Layout test</title><link rel="icon" href="data:,"></head><body style="margin:0"><script type="module">${script.replace(/<\/script/g, "<\\/script")}</script></body></html>`,
    }),
  );
  await page.goto(`/__fixture/layout.html${search}`);
  await page.waitForFunction(
    () =>
      document
        .querySelector("layout-test-host")
        ?.shadowRoot?.querySelector("snugboard-frame")
        ?.shadowRoot?.querySelector(".body") != null,
  );
}

/** The screen type the frame was given. */
export function screenOf(page: Page): Promise<string | null> {
  return page.evaluate(
    () =>
      document
        .querySelector("layout-test-host")
        ?.shadowRoot?.querySelector("snugboard-frame")
        ?.getAttribute("screen") ?? null,
  );
}

/** Two animation frames: layout, observers and updates have settled. */
export function settled(page: Page): Promise<void> {
  return page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(resolve, 50))),
      ),
  );
}
