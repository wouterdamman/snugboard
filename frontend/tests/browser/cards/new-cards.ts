// What every card of 1.5 (climate, media, camera, fan, vacuum, battery, detector) has to prove in
// a browser, written once: nothing is sent with old data, no connection or loading; a silent item
// has no control and no old state; accessibility in four themes; 150 px and 200 % text in both
// languages; a hostile name stays text; and the tree of a screen reader. What is sent for each
// control, and everything that belongs to one card only, is in the spec of that card.
import { expect, test } from "../fixtures.ts";
import { type CardHandle, openCard, THEMES } from "./card-page.ts";
import type { EntitySpec, ShowOptions } from "./card-preview.ts";

const PAGE = "/__card/preview.html";

/** Opens a card again in the same test: the route of the page of the last one is dropped. */
export async function reopen(
  page: Parameters<typeof openCard>[0],
  baseURL: string | undefined,
  spec: EntitySpec,
  options: ShowOptions & { theme?: string } = {},
): Promise<CardHandle> {
  await page.unroute(`${baseURL}${PAGE}`);
  return openCard(page, baseURL, spec, options);
}

export interface SharedOptions {
  /** Name of the card in the titles of the tests. */
  readonly label: string;
  /** A live item with at least one control (or none, for a display-only card). */
  readonly spec: EntitySpec;
  /** The name of a button that works on live data. Absent for a display-only card. */
  readonly control?: string | RegExp;
  /** States that the card must show as "Not reporting" (unavailable, unknown and no state are always tried). */
  readonly notReported?: readonly string[];
  /** States to run axe on, besides "unavailable". */
  readonly axeStates: readonly string[];
  /** The English and Dutch word that the state of `spec` shows. */
  readonly words: { readonly en: string; readonly nl: string };
  /** Words that must never be in a silent card of this kind. */
  readonly neverWhenSilent: RegExp;
  /** The control is gone, not disabled, while the data is old (the camera draws no picture then). */
  readonly goneWhenOld?: boolean;
  /** The kind has a history button (contract section 6). */
  readonly history: boolean;
  /** Accessible name parts that the tree must hold. */
  readonly tree: readonly string[];
}

export function sharedChecks(options: SharedOptions): void {
  const { label, spec } = options;

  if (options.control !== undefined) {
    const control = options.control;
    test(`${label}: old data, no connection and loading: nothing can be pressed, nothing is sent`, async ({
      page,
      baseURL,
    }) => {
      const card = await openCard(page, baseURL, spec, {
        freshness: "stale",
        connection: "reconnecting",
      });
      await expect(card.surface).toContainText("Old data");
      const button = card.button(control).first();
      if (options.goneWhenOld === true) await expect(button).toHaveCount(0);
      else await expect(button).toHaveAttribute("aria-disabled", "true");
      await button.click({ force: true, timeout: 500 }).catch(() => undefined);
      await card.show(spec, { freshness: "stale", connection: "offline" });
      await expect(card.surface).toContainText("Offline");
      await card
        .button(control)
        .first()
        .click({ force: true, timeout: 500 })
        .catch(() => undefined);
      await card.show(spec, { freshness: "loading" });
      await expect(card.surface).toHaveAttribute("aria-busy", "true");
      await page.waitForTimeout(800);
      expect(await card.calls()).toEqual([]);
    });
  }

  test(`${label}: a silent item says "Not reporting", has no control and no old state`, async ({
    page,
    baseURL,
  }) => {
    for (const state of ["unavailable", "unknown", null, ...(options.notReported ?? [])]) {
      const card = await reopen(page, baseURL, { ...spec, state });
      await expect(card.surface).toContainText("Not reporting");
      await expect(card.surface).not.toContainText(options.neverWhenSilent);
      await expect(card.surface.locator(".controls")).toHaveCount(0);
      await expect(card.surface.locator("button.btn, input")).toHaveCount(0);
      expect(await card.calls()).toEqual([]);
    }
  });

  for (const theme of THEMES) {
    for (const state of [...options.axeStates, "unavailable"]) {
      test(`${label}: axe, no violations in ${theme}, state ${state}`, async ({
        page,
        baseURL,
      }) => {
        const card = await openCard(page, baseURL, { ...spec, state }, { theme });
        await card.axe();
      });
    }
  }

  for (const language of ["en", "nl"] as const) {
    test(`${label}: 150 px wide, and with text at 200 %, in ${language}`, async ({
      page,
      baseURL,
    }) => {
      const card = await openCard(
        page,
        baseURL,
        { ...spec, name: "Long wall unit in the room next to the kitchen" },
        { language },
      );
      await expect(card.surface).toContainText(options.words[language]);
      await card.fitsNarrow();
      await card.doubleText();
    });
  }

  test(`${label}: a hostile name stays text`, async ({ page, baseURL }) => {
    const failed: string[] = [];
    page.on("pageerror", (error) => failed.push(error.message));
    const card = await openCard(page, baseURL, {
      ...spec,
      name: '<img src=x onerror="document.title=1"> Locked\u202e',
    });
    await expect(card.surface.locator(".name")).toContainText("<img src=x");
    expect(await card.surface.locator("img[src='x']").count()).toBe(0);
    expect(await page.title()).toBe("Card");
    expect(failed).toEqual([]);
  });

  test(`${label}: the tree of a screen reader names the card, its state and its controls`, async ({
    page,
    baseURL,
  }) => {
    const card = await openCard(page, baseURL, spec);
    const tree = await card.surface.ariaSnapshot();
    const history = `button "History of ${spec.name ?? spec.id}"`;
    if (options.history) expect(tree).toContain(history);
    else expect(tree).not.toContain("History");
    for (const part of options.tree) expect(tree, part).toContain(part);
  });
}
