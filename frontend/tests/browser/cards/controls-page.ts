// The helper for the tests of the shared controls (slider, choice, buttons): mount them on a page
// and play the card around them. See controls.spec.ts.
import { fileURLToPath } from "node:url";
import type { Locator, Page } from "@playwright/test";
import { expect } from "../fixtures.ts";
import { openPreview } from "./card-page.ts";
import type { ControlsConfig } from "./controls-preview.ts";

export interface ControlsHandle {
  readonly page: Page;
  readonly slider: Locator;
  /** The native range input inside the slider. */
  readonly range: Locator;
  readonly group: Locator;
  set(patch: Partial<ControlsConfig>): Promise<void>;
  events(): Promise<{ type: string; value?: unknown }[]>;
  /** Puts the thumb at a share of the track (0 to 1) with the mouse, and lets go or not. */
  drag(share: number, release: boolean): Promise<void>;
  /** The value of the range input now. */
  thumb(): Promise<number>;
}

export async function openControls(
  page: Page,
  baseURL: string | undefined,
  options: { theme?: string; language?: string } = {},
): Promise<ControlsHandle> {
  await openPreview(page, baseURL, {
    entry: fileURLToPath(new URL("./controls-preview.ts", import.meta.url)),
    path: "/__card/controls.html",
    element: "snugboard-controls-preview",
    theme: options.theme ?? "black",
    language: options.language ?? "en",
  });
  await page.waitForFunction(() => window.__controls !== undefined);
  const slider = page.locator("snugboard-controls-preview snugboard-slider");
  await expect(slider).toBeVisible();
  const range = slider.locator("input[type=range]");
  const handle: ControlsHandle = {
    page,
    slider,
    range,
    group: page.locator("snugboard-controls-preview [role=group]"),
    set: (patch) => page.evaluate((p) => window.__controls.set(p), patch),
    events: () => page.evaluate(() => JSON.parse(JSON.stringify(window.__controls.events))),
    async drag(share, release) {
      const box = await range.boundingBox();
      if (!box) throw new Error("no slider");
      const y = box.y + box.height / 2;
      await page.mouse.move(box.x + 4, y);
      await page.mouse.down();
      await page.mouse.move(box.x + 4 + (box.width - 8) * share, y, { steps: 8 });
      if (release) await page.mouse.up();
    },
    thumb: () => range.evaluate((input) => Number((input as HTMLInputElement).value)),
  };
  return handle;
}
