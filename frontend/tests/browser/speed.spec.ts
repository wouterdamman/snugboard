// The speed budget on a slowed-down browser, on every pull request (PROJECT.md section 5.4).
// Usable means: on the room overview every room tile shows live data; on the Cards view the cards of
// the first screen are drawn and one of their controls works. Every number is the middle one of three loads, so
// one hiccup of a shared machine does not decide. The demo page is measured, not the panel inside
// Home Assistant: the panel has no pages yet.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Page } from "@playwright/test";
import { openDemo } from "./demo-page.ts";
import { expect, test } from "./fixtures.ts";
import { SPEED_BUDGET, SPEED_PROFILE, slowDown } from "./speed-profile.ts";

const LOADS = 3;
/** The condition of an exception (docs/phases/phase-3.md): stricter than the budget, in milliseconds. */
const WITH_MODULES_MS = 1500;
/** A room with controls: 1,196 ms on GitHub since the files travel compressed (decision 0054). It was 2,070. */
const WITH_CONTROLS_MS = 1500;

function middle(values: number[]): number {
  return [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] as number;
}

/** A word that stands only in the file of the demo with these settings. */
const LAYERS: Readonly<Record<string, string | readonly string[]>> = {
  modules: "demo_that_is_gone",
  controls: "input_select.demo_mode",
  media: "input_select.demo_mode",
  // Its own file, and the house that it takes its example from.
  energy: ["Power of the solar panels", "Bijkeuken", "input_select.demo_mode"],
};

/**
 * The demo keeps the settings with modules or controls in a file of its own, and only asks for it when its
 * page runs: one trip more. A real home gets its settings with the first data. So the browser asks for
 * that file at the start, and the trip does not count.
 */
async function layerAhead(page: Page, query: string): Promise<void> {
  const words = LAYERS[/settings=(\w+)/.exec(query)?.[1] ?? ""];
  if (words === undefined) return;
  const folder = join(process.cwd(), "dist/demo");
  const files = ([] as string[]).concat(words).map((word) => {
    const found = readdirSync(folder).filter(
      (name) =>
        name.startsWith("chunk-") && readFileSync(join(folder, name), "utf8").includes(word),
    );
    expect(found, word).toHaveLength(1);
    return found[0];
  });
  await page.addInitScript((names) => {
    if (location.protocol !== "about:") for (const name of names) void import(`/${name}`);
  }, files);
}

/** Milliseconds from the start of the navigation until every tile is live and drawn. */
const usableAfter = (page: Page) =>
  page.evaluate(async () => {
    const live = () => {
      const page = document.querySelector("snugboard-demo-root")?.shadowRoot;
      // A Home with modules has its rooms in an element of its own.
      const inside = page?.querySelector("snugboard-arrange")?.shadowRoot;
      const tiles = Array.from(
        (inside ?? page)?.querySelectorAll("snugboard-room-tile, snugboard-small-tile") ?? [],
      );
      return (
        tiles.length > 0 &&
        tiles.every((tile) => {
          const state = tile.shadowRoot?.querySelector(".tile")?.getAttribute("data-state");
          return state != null && state !== "loading";
        })
      );
    };
    while (!live()) await new Promise((resolve) => requestAnimationFrame(resolve));
    return performance.now();
  });

/**
 * Milliseconds from the start of the navigation until `selector` is there in an element `host`. Looked up in the
 * page at every frame: a test that waits from outside asks at ever longer moments, and that counted too.
 */
const thereAfter = (page: Page, host: string, selector: string) =>
  page.evaluate(
    async ([host, selector]) => {
      const there = (root: ParentNode): boolean =>
        Array.from(root.querySelectorAll("*")).some(
          ({ localName, shadowRoot }) =>
            shadowRoot !== null &&
            ((localName === host && shadowRoot.querySelector(selector) !== null) ||
              there(shadowRoot)),
        );
      while (!there(document)) await new Promise((resolve) => requestAnimationFrame(resolve));
      return performance.now();
    },
    [host, selector] as const,
  );

/** Until the slider of a whole group is there on Home. */
const groupSliderAfter = (page: Page) =>
  thereAfter(page, "snugboard-group-card", "snugboard-slider");

/** Until Energy has its numbers, and until the line of the day is drawn. */
const energyAfter = async (page: Page) => ({
  numbers: await thereAfter(page, "snugboard-energy-page", ".big:not(.words)"),
  line: await thereAfter(page, "snugboard-energy-chart", "svg path"),
});

/**
 * Milliseconds from the start of the navigation until the Cards view is usable: every card that is
 * on the first screen is drawn with a state (no loading bar) and one of them has a control that is
 * ready. Then that control is clicked, to prove that it works. Returns the time, the number of cards
 * that were on the screen and the number of cards that exist in the page at that moment.
 */
const cardsUsableAfter = (page: Page) =>
  page.evaluate(async () => {
    const CONTROL = '.btn[aria-disabled="false"], .history[aria-disabled="false"]';
    const found: HTMLElement[] = [];
    // A cell on the screen that has not drawn its card yet: then the page is not ready.
    const empty: HTMLElement[] = [];
    const walk = (root: ParentNode) => {
      for (const el of Array.from(root.querySelectorAll("*"))) {
        if (el.localName === "snugboard-card") found.push(el as HTMLElement);
        if (el.localName === "snugboard-lazy-cell" && !el.hasAttribute("drawn"))
          empty.push(el as HTMLElement);
        if (el.shadowRoot) walk(el.shadowRoot);
      }
    };
    const inner = (card: HTMLElement) =>
      card.shadowRoot?.firstElementChild?.shadowRoot?.querySelector<HTMLElement>(".card, .row") ??
      null;
    let onScreen: HTMLElement[] = [];
    const isOnScreen = (el: HTMLElement) => {
      const box = el.getBoundingClientRect();
      return box.height > 0 && box.top < window.innerHeight && box.bottom > 0;
    };
    const ready = () => {
      found.length = 0;
      empty.length = 0;
      walk(document);
      onScreen = found.filter(isOnScreen);
      return (
        onScreen.length > 0 &&
        !empty.some(isOnScreen) &&
        onScreen.every((card) => {
          const face = inner(card);
          return face !== null && face.getAttribute("data-notice") !== "loading";
        })
      );
    };
    while (!ready()) await new Promise((resolve) => requestAnimationFrame(resolve));
    const usable = performance.now();
    const drawn = found.length;
    // One control works: a tap on an enabled button of a card on the screen makes its call.
    const target = onScreen
      .map((card) => ({ face: inner(card), card }))
      .find(({ face }) => face?.querySelector(CONTROL));
    if (!target?.face)
      return { usable, onScreen: onScreen.length, drawn, reaction: 0, worked: null };
    // The demo page announces every call that a card makes to the home.
    let called = false;
    // On a screen with only sensors the control is the history button.
    for (const name of ["demo-call", "snugboard-history"])
      document.addEventListener(name, () => {
        called = true;
      });
    target.face.querySelector<HTMLElement>(CONTROL)?.click();
    const start = performance.now();
    while (!called && performance.now() - start < 3000) {
      await new Promise((resolve) => requestAnimationFrame(resolve));
    }
    return {
      usable,
      onScreen: onScreen.length,
      drawn,
      reaction: performance.now() - start,
      worked: called,
    };
  });

/** Milliseconds from a click until `done` is true in a drawn frame. */
const reactionTo = (page: Page, selector: string, done: "switching" | "room") =>
  page.evaluate(
    async ({ sel, what }) => {
      const root = document.querySelector("snugboard-demo-root")?.shadowRoot as ShadowRoot;
      const tile = root.querySelector('snugboard-room-tile[area-id="living-room"]') as Element;
      const target = tile.shadowRoot?.querySelector<HTMLElement>(sel);
      if (!target) throw new Error(`no ${sel} on the tile`);
      const shown = () =>
        what === "room"
          ? root.querySelector(".page-title")?.textContent?.trim() === "Living room"
          : tile.shadowRoot?.querySelector(".lamp")?.getAttribute("aria-busy") === "true" &&
            tile.shadowRoot?.querySelector(".meta")?.textContent?.trim() === "Switching";
      const start = performance.now();
      target.click();
      while (!shown() && performance.now() - start < 5000) {
        await new Promise((resolve) => requestAnimationFrame(resolve));
      }
      return performance.now() - start;
    },
    { sel: selector, what: done },
  );

test.describe("the speed budget on a slowed-down browser", () => {
  test.skip(({ viewport }) => viewport?.width !== 820, "measured at the size of a tablet");

  // Also with every module on top of Home (contract 3.2).
  // And with a speaker that plays together with another one (contract 3.3c).
  for (const house of [
    "default",
    "huge",
    "default&settings=modules",
    "huge&settings=modules",
    "default&settings=media",
  ]) {
    test(`the ${house} house is usable in time`, async ({ page }) => {
      test.setTimeout(60_000);
      await slowDown(page);
      await layerAhead(page, house);
      const usable: number[] = [];
      const download: number[] = [];
      const slider: number[] = [];
      for (let i = 0; i < LOADS; i += 1) {
        await page.goto("about:blank");
        await openDemo(page, `?house=${house}`);
        usable.push(await usableAfter(page));
        if (house.includes("media")) slider.push(await groupSliderAfter(page));
        download.push(
          await page.evaluate(
            () =>
              performance
                .getEntriesByType("resource")
                .find((entry) => entry.name.endsWith("/demo.js"))?.duration ?? 0,
          ),
        );
      }
      console.log(
        `speed, ${house} house: usable after ${usable.map(Math.round).join(", ")} ms; ` +
          `the script took ${download.map(Math.round).join(", ")} ms` +
          (slider.length > 0
            ? `; the slider of the group after ${slider.map(Math.round).join(", ")} ms`
            : ""),
      );
      // The brake is really on: without it the script arrives in a few milliseconds.
      expect(Math.min(...download)).toBeGreaterThan(SPEED_PROFILE.latencyMs * 2);
      expect(middle(usable)).toBeLessThan(
        house.includes("settings") ? WITH_MODULES_MS : SPEED_BUDGET.usableMs,
      );
    });
  }

  for (const house of ["default", "huge"]) {
    test(`the Cards view of the ${house} house is usable in time`, async ({ page }) => {
      test.setTimeout(60_000);
      await slowDown(page);
      const runs: Awaited<ReturnType<typeof cardsUsableAfter>>[] = [];
      for (let i = 0; i < LOADS; i += 1) {
        await page.goto("about:blank");
        await openDemo(page, `?house=${house}&view=cards`);
        runs.push(await cardsUsableAfter(page));
      }
      console.log(
        `speed, cards view, ${house} house: usable after ${runs.map((r) => Math.round(r.usable)).join(", ")} ms; ` +
          `${runs[0]?.onScreen} cards on the screen, ${runs.map((r) => r.drawn).join(", ")} drawn at that moment; ` +
          `the tap made its call after ${runs.map((r) => Math.round(r.reaction)).join(", ")} ms`,
      );
      for (const run of runs) expect(run.worked).toBe(true);
      expect(middle(runs.map((r) => r.usable))).toBeLessThan(SPEED_BUDGET.usableMs);
    });
  }

  // Every page as the first page of a visit: nothing of it is there yet.
  for (const house of ["default", "huge", "default&settings=controls"]) {
    for (const name of house.includes("controls")
      ? ["room"]
      : ["room", "lamps", "climate", "security"]) {
      test(`the ${name} page of the ${house} house is usable in time`, async ({ page }) => {
        test.setTimeout(60_000);
        await slowDown(page);
        await layerAhead(page, house);
        const room = house === "huge" ? "room-7" : "living-room";
        const query = name === "room" ? `room=${room}` : `page=${name}`;
        const runs: Awaited<ReturnType<typeof cardsUsableAfter>>[] = [];
        for (let i = 0; i < LOADS; i += 1) {
          await page.goto("about:blank");
          await openDemo(page, `?house=${house}&${query}`);
          runs.push(await cardsUsableAfter(page));
        }
        console.log(
          `speed, ${name} page, ${house} house: usable after ${runs.map((r) => Math.round(r.usable)).join(", ")} ms; ` +
            `${runs[0]?.onScreen} cards on the screen`,
        );
        for (const run of runs) expect(run.worked).toBe(true);
        expect(middle(runs.map((r) => r.usable))).toBeLessThan(
          house.includes("controls") ? WITH_CONTROLS_MS : SPEED_BUDGET.usableMs,
        );
      });
    }
  }

  // Energy as the first page of a visit. The line of the day waits for an answer of Home Assistant, and holds up nothing.
  test("the Energy page is usable in time", async ({ page }) => {
    test.setTimeout(60_000);
    await slowDown(page);
    await layerAhead(page, "settings=energy");
    const runs: Awaited<ReturnType<typeof energyAfter>>[] = [];
    for (let i = 0; i < LOADS; i += 1) {
      await page.goto("about:blank");
      await openDemo(page, "?house=default&settings=energy&page=energy");
      runs.push(await energyAfter(page));
    }
    console.log(
      `speed, energy page: numbers after ${runs.map((run) => Math.round(run.numbers)).join(", ")} ms, ` +
        `the line of the day after ${runs.map((run) => Math.round(run.line)).join(", ")} ms`,
    );
    expect(middle(runs.map((run) => run.numbers))).toBeLessThan(WITH_MODULES_MS);
  });

  // What is measured above is what people get: the integration sends its files like this too (decision 0054).
  test("our code travels compressed", async ({ page }) => {
    const encodings = new Map<string, string | undefined>();
    page.on("response", (response) => {
      const { pathname } = new URL(response.url());
      if (pathname.endsWith(".js")) encodings.set(pathname, response.headers()["content-encoding"]);
    });
    await openDemo(page, "?house=default&room=living-room");
    await cardsUsableAfter(page);
    expect(encodings.size).toBeGreaterThan(3);
    for (const [name, encoding] of encodings) expect(encoding, name).toBe("gzip");
  });

  test("a tap shows a reaction in time, also when the home itself is slow", async ({ page }) => {
    test.setTimeout(60_000);
    await slowDown(page);
    const lamp: number[] = [];
    const room: number[] = [];
    for (let i = 0; i < LOADS; i += 1) {
      await page.goto("about:blank");
      await openDemo(page, "?house=default&network=slow");
      await usableAfter(page);
      lamp.push(await reactionTo(page, ".lamp", "switching"));
      room.push(await reactionTo(page, ".main", "room"));
    }
    console.log(
      `speed, reaction: lamp ${lamp.map(Math.round).join(", ")} ms, room page ${room.map(Math.round).join(", ")} ms`,
    );
    expect(middle(lamp)).toBeLessThan(SPEED_BUDGET.reactionMs);
    expect(middle(room)).toBeLessThan(SPEED_BUDGET.reactionMs);
  });

  test("the first tap on a history button shows a busy state at once, while the file is on its way", async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await slowDown(page);
    const reaction: number[] = [];
    for (let i = 0; i < LOADS; i += 1) {
      await page.goto("about:blank");
      await openDemo(page, "?house=default&view=cards");
      await cardsUsableAfter(page);
      reaction.push(
        await page.evaluate(async () => {
          const root = document.querySelector("snugboard-demo-root")?.shadowRoot as ShadowRoot;
          let button: HTMLElement | null = null;
          const walk = (scope: ParentNode) => {
            for (const el of Array.from(scope.querySelectorAll("*"))) {
              if (button === null && el.localName === "snugboard-card") {
                const box = el.getBoundingClientRect();
                const found =
                  el.shadowRoot?.firstElementChild?.shadowRoot?.querySelector<HTMLElement>(
                    ".history",
                  );
                if (found && box.top < window.innerHeight) button = found;
              }
              if (el.shadowRoot) walk(el.shadowRoot);
            }
          };
          walk(document);
          if (button === null) throw new Error("no history button on the first screen");
          const answered = () =>
            root.querySelector('.history-wait[role="status"]') !== null ||
            root
              .querySelector("snugboard-history-dialog")
              ?.shadowRoot?.querySelector("dialog[open]") != null;
          const start = performance.now();
          (button as HTMLElement).click();
          while (!answered() && performance.now() - start < 5000) {
            await new Promise((resolve) => requestAnimationFrame(resolve));
          }
          return performance.now() - start;
        }),
      );
      // And the dialog does come.
      await expect(page.locator("snugboard-history-dialog dialog[open]")).toBeVisible({
        timeout: 15_000,
      });
    }
    console.log(`speed, first tap on a history button: ${reaction.map(Math.round).join(", ")} ms`);
    expect(middle(reaction)).toBeLessThan(SPEED_BUDGET.reactionMs);
  });
});
