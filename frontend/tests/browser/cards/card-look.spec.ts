// The look of the thermostat and the media card (decision 0017): the wide form with the head at
// the left and the controls at the right, the same segments in the narrow form, one threshold in
// em of the text size, and what a screen reader and a keyboard get from it. Each card also has its
// own spec for what it sends; this one is about where things are.
import type { Locator, Page } from "@playwright/test";
import { expect, test } from "../fixtures.ts";
import { type CardHandle, openCard, settle, THEMES } from "./card-page.ts";
import type { EntitySpec } from "./card-preview.ts";

const CLIMATE = {
  id: "climate.hall",
  state: "heat_cool",
  name: "Hall thermostat",
  attributes: {
    supported_features: 1 | 16,
    hvac_modes: ["off", "heat", "cool", "heat_cool", "auto"],
    hvac_action: "heating",
    current_temperature: 20.5,
    temperature: 21,
    min_temp: 7,
    max_temp: 35,
    target_temp_step: 0.5,
    preset_modes: ["eco", "comfort", "away"],
    preset_mode: "eco",
  },
} as const;

// pause 1, volume set 4, mute 8, previous 16, next 32, turn off 256, play 16384
const MEDIA = {
  id: "media_player.den",
  state: "playing",
  name: "Den speaker",
  attributes: {
    supported_features: 1 | 4 | 8 | 16 | 32 | 256 | 16384 | 128,
    media_title: "Evening song",
    media_artist: "The Invented Band",
    volume_level: 0.4,
    is_volume_muted: false,
  },
} as const;

const KINDS: readonly [string, EntitySpec][] = [
  ["climate", CLIMATE],
  ["media", MEDIA],
];

async function setWidth(page: Page, px: number): Promise<void> {
  await page.evaluate((width) => {
    const slot = document
      .querySelector("snugboard-card-preview")
      ?.shadowRoot?.querySelector<HTMLElement>(".slot");
    if (slot) {
      slot.style.width = `${width}px`;
      slot.style.maxWidth = `${width}px`;
    }
  }, px);
  await settle(page);
}

const isWide = (card: CardHandle) =>
  card.surface.evaluate((el) => (el.getRootNode() as ShadowRoot).host.hasAttribute("data-wide"));

const box = async (locator: Locator) => {
  const b = await locator.boundingBox();
  if (b === null) throw new Error("no box");
  return b;
};

/** Every word of every button is on one line: a word that is broken has two boxes. */
async function noBrokenWords(card: CardHandle): Promise<string[]> {
  return card.surface.evaluate((surface) => {
    const broken: string[] = [];
    for (const button of Array.from(surface.querySelectorAll(".btn"))) {
      const walker = document.createTreeWalker(button, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const text = node.textContent ?? "";
        for (const match of text.matchAll(/\S+/g)) {
          const range = document.createRange();
          range.setStart(node, match.index ?? 0);
          range.setEnd(node, (match.index ?? 0) + match[0].length);
          if (range.getClientRects().length > 1) broken.push(match[0]);
        }
      }
    }
    return broken;
  });
}

for (const [name, spec] of KINDS) {
  test(`${name}: wide form at two columns, narrow form at one, one threshold`, async ({
    page,
    baseURL,
  }) => {
    const card = await openCard(page, baseURL, spec);
    await setWidth(page, 440);
    expect(await isWide(card)).toBe(true);
    const head = await box(card.surface.locator(".head"));
    const controls = await box(card.surface.locator(".controls"));
    expect(head.x + head.width).toBeLessThanOrEqual(controls.x + 1);
    expect(Math.abs(head.y - controls.y)).toBeLessThanOrEqual(8);
    await setWidth(page, 188);
    expect(await isWide(card)).toBe(false);
    const head2 = await box(card.surface.locator(".head"));
    const controls2 = await box(card.surface.locator(".controls"));
    expect(controls2.y).toBeGreaterThanOrEqual(head2.y + head2.height - 1);
    // Just under and just over the threshold: 28 em of the 15 px body token is 420 px, wider than a card on any phone.
    await setWidth(page, 419);
    expect(await isWide(card)).toBe(false);
    await setWidth(page, 421);
    expect(await isWide(card)).toBe(true);
  });

  test(`${name}: at 200 % text the card is in its narrow form, and nothing sticks out`, async ({
    page,
    baseURL,
  }) => {
    const card = await openCard(page, baseURL, spec);
    await setWidth(page, 440);
    expect(await isWide(card)).toBe(true);
    await card.doubleText();
    expect(await isWide(card)).toBe(false);
  });

  for (const language of ["en", "nl"]) {
    test(`${name}: at 150, 188 and 440 px no word is broken and nothing sticks out (${language})`, async ({
      page,
      baseURL,
    }) => {
      const card = await openCard(page, baseURL, spec, { language });
      for (const width of [440, 188, 150]) {
        await setWidth(page, width);
        expect(await noBrokenWords(card), `${width}px`).toEqual([]);
      }
      await card.fitsNarrow();
      await card.doubleText();
    });
  }

  for (const width of [188, 440]) {
    test(`${name}: keyboard order is screen order at ${width} px`, async ({ page, baseURL }) => {
      const card = await openCard(page, baseURL, spec);
      await setWidth(page, width);
      const order = await card.surface.evaluate((surface) => {
        const wanted = Array.from(
          surface.querySelectorAll<HTMLElement>("button, input, select, [tabindex]"),
        ).filter((el) => el.getAttribute("tabindex") !== "-1");
        const rects = wanted.map((el) => ({ el, r: el.getBoundingClientRect() }));
        const label = (el: HTMLElement) =>
          el.getAttribute("aria-label") ?? (el.textContent ?? "").trim() ?? el.localName;
        // On screen: two columns when the controls start right of the head's end, read left column
        // first; inside a column row by row and from left to right inside a row.
        const controls = surface.querySelector(".controls")?.getBoundingClientRect();
        const head = surface.querySelector(".head")?.getBoundingClientRect();
        const side =
          controls &&
          head &&
          Math.abs(controls.top - head.top) < 8 &&
          (controls.left >= head.right - 1 || head.left >= controls.right - 1);
        const split = side && controls && head ? Math.max(controls.left, head.left) - 1 : null;
        const column = (r: DOMRect) => (split !== null && r.left >= split ? 1 : 0);
        const onScreen = [...rects].sort((a, b) => {
          if (column(a.r) !== column(b.r)) return column(a.r) - column(b.r);
          return Math.abs(a.r.top - b.r.top) < 8 ? a.r.left - b.r.left : a.r.top - b.r.top;
        });
        return { dom: rects.map((x) => label(x.el)), screen: onScreen.map((x) => label(x.el)) };
      });
      expect(order.dom.length).toBeGreaterThan(3);
      expect(order.screen).toEqual(order.dom);
    });
  }

  test(`${name}: the tree of a screen reader names the groups and the pressed state`, async ({
    page,
    baseURL,
  }) => {
    const card = await openCard(page, baseURL, spec);
    const tree = await card.surface.ariaSnapshot();
    if (name === "climate") {
      for (const part of [
        'group "Target"',
        'group "Mode"',
        'group "Preset"',
        'button "Warmer"',
        'button "Cooler"',
        'button "Heat or cool" [pressed]',
        'button "Eco" [pressed]',
      ]) {
        expect(tree).toContain(part);
      }
      expect(tree).not.toContain('button "Heat" [pressed]');
    } else {
      for (const part of [
        'button "Previous"',
        'button "Pause"',
        'button "Next"',
        'button "Mute"',
        'button "Turn off"',
      ]) {
        expect(tree).toContain(part);
      }
      expect(tree).not.toContain('button "Mute" [pressed]');
    }
  });

  test(`${name}: no sideways scroll and targets of 44 px at every width`, async ({
    page,
    baseURL,
  }) => {
    const card = await openCard(page, baseURL, spec);
    for (const width of [150, 188, 440]) {
      await setWidth(page, width);
      // The slot, not the page: a slot of 440 px is wider than the page of the phone project.
      const scroll = await page.evaluate(() => {
        const slot = document
          .querySelector("snugboard-card-preview")
          ?.shadowRoot?.querySelector<HTMLElement>(".slot");
        return slot ? slot.scrollWidth > slot.clientWidth : true;
      });
      expect(scroll, `${width}px`).toBe(false);
      const small = await card.surface.evaluate(
        (surface) =>
          Array.from(surface.querySelectorAll(".btn, .history")).filter((el) => {
            const r = el.getBoundingClientRect();
            return r.width < 43.5 || r.height < 43.5;
          }).length,
      );
      expect(small, `${width}px`).toBe(0);
    }
  });

  test(`${name}: without ResizeObserver the card measures when it is shown and when the window changes`, async ({
    page,
    baseURL,
  }) => {
    await page.addInitScript(() => {
      (window as unknown as { ResizeObserver: unknown }).ResizeObserver = undefined;
    });
    await page.setViewportSize({ width: 200, height: 900 });
    const card = await openCard(page, baseURL, spec);
    expect(await isWide(card)).toBe(false);
    await setWidth(page, 440);
    await page.setViewportSize({ width: 900, height: 900 });
    await settle(page);
    expect(await isWide(card)).toBe(true);
    await setWidth(page, 188);
    await page.setViewportSize({ width: 200, height: 900 });
    await settle(page);
    expect(await isWide(card)).toBe(false);
  });

  for (const theme of THEMES) {
    for (const width of [188, 440]) {
      test(`${name}: axe, no violations in ${theme} at ${width} px`, async ({ page, baseURL }) => {
        const card = await openCard(page, baseURL, spec, { theme });
        await setWidth(page, width);
        await card.axe();
      });
    }
  }
}

for (const width of [150, 188, 440]) {
  test(`climate: minus, value and plus are one row at ${width} px`, async ({ page, baseURL }) => {
    const card = await openCard(page, baseURL, CLIMATE);
    await setWidth(page, width);
    const target = card.surface.getByRole("group", { name: "Target" });
    const minus = await box(target.getByRole("button", { name: "Cooler" }));
    const plus = await box(target.getByRole("button", { name: "Warmer" }));
    const value = await box(target.locator(".stepper-value"));
    for (const other of [plus, value]) {
      expect(Math.abs(other.y + other.height / 2 - (minus.y + minus.height / 2))).toBeLessThan(6);
    }
    expect(minus.x + minus.width).toBeLessThanOrEqual(value.x + 1);
    expect(value.x + value.width).toBeLessThanOrEqual(plus.x + 1);
  });
}

for (const [language, label] of [
  ["en", "Preset"],
  ["nl", "Voorinstelling"],
] as const)
  test(`climate: segments fill the row and wrap, two or more on a row where they fit, in ${language}`, async ({
    page,
    baseURL,
  }) => {
    const card = await openCard(page, baseURL, CLIMATE, { language });
    for (const width of [188, 440]) {
      await setWidth(page, width);
      const presets = card.surface.getByRole("group", { name: label }).locator(".btn");
      const tops = await presets.evaluateAll((els) =>
        els.map((el) => Math.round(el.getBoundingClientRect().top)),
      );
      expect(tops).toHaveLength(3);
      const first = tops.filter((top) => top === tops[0]).length;
      // Eco, Comfort and Away: never one on the first row. At 440 px all three fit in English; with
      // the longer Dutch words that depends on the font.
      expect(first, `${width}px`).toBeGreaterThanOrEqual(2);
      if (width === 440 && language === "en") expect(first).toBe(3);
    }
  });

test("media: mute and turn off keep their names, stay apart, and muted shows by more than the icon", async ({
  page,
  baseURL,
}) => {
  const card = await openCard(page, baseURL, MEDIA);
  await setWidth(page, 440);
  const mute = card.button("Mute");
  const off = card.button("Turn off");
  await expect(mute).toHaveText(/Mute/);
  await expect(off).toHaveText(/Turn off/);
  const a = await box(mute);
  const b = await box(off);
  expect(b.x - (a.x + a.width)).toBeGreaterThan(16);
  await expect(mute).toHaveAttribute("aria-pressed", "false");
  const plain = await mute.evaluate((el) => {
    const s = getComputedStyle(el);
    return [s.backgroundColor, s.boxShadow, s.fontWeight].join("|");
  });
  await card.show({ ...MEDIA, attributes: { ...MEDIA.attributes, is_volume_muted: true } });
  await expect(mute).toHaveAttribute("aria-pressed", "true");
  const pressed = await mute.evaluate((el) => {
    const s = getComputedStyle(el);
    return [s.backgroundColor, s.boxShadow, s.fontWeight].join("|");
  });
  expect(pressed).not.toBe(plain);
});

test("media: the three transport buttons share one row, and wrap only when they do not fit", async ({
  page,
  baseURL,
}) => {
  const card = await openCard(page, baseURL, MEDIA);
  await setWidth(page, 200);
  const names = ["Previous", "Pause", "Next"];
  const tops = [];
  for (const n of names) tops.push(Math.round((await box(card.button(n))).y));
  expect(new Set(tops).size).toBe(1);
  await setWidth(page, 150);
  const narrow = [];
  for (const n of names) narrow.push(await box(card.button(n)));
  for (const b of narrow) expect(b.width).toBeGreaterThanOrEqual(43.5);
});
