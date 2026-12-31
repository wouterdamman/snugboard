// Opens the card base preview page in a browser. The page is bundled for the floor of the product
// (decision 0008) and served from memory, so nothing is built to disk.
import { fileURLToPath } from "node:url";
import type { Page } from "@playwright/test";
import { build } from "esbuild";
import { expect } from "../fixtures.ts";

const PREVIEW = "/__cards/preview.html";
const ENTRY = fileURLToPath(new URL("./preview.ts", import.meta.url));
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

export async function openCards(
  page: Page,
  baseURL: string | undefined,
  theme = "black",
  language = "en",
): Promise<void> {
  const script = await bundled();
  await page.route(`${baseURL}${PREVIEW}`, (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<!doctype html><html lang="${language}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Cards preview</title></head><body style="margin:0"><main><snugboard-cards-preview data-theme="${theme}" language="${language}"></snugboard-cards-preview></main><script type="module">${script.replace(/<\/script/g, "<\\/script")}</script></body></html>`,
    }),
  );
  await page.goto(PREVIEW);
  await page.waitForFunction(() => window.__cards?.home()?.freshness === "live", undefined, {
    timeout: 10_000,
  });
  await expect(page.locator("snugboard-cards-preview")).toBeVisible();
}

/** Piercing selector helpers: the dialog lives in two shadow roots. */
export const DIALOG = "snugboard-cards-preview snugboard-deliberate-dialog dialog";
