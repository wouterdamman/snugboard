// Browser proof of the sample tile (0.6.3, 0.6.5): all states on phone, tablet and desktop in all
// four themes, a real Tab test, an axe scan, reduced motion, hostile names, and the rule that only
// the root sets the theme. Screenshots go to the test output folder (never committed).

import { fileURLToPath } from "node:url";
import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { build } from "esbuild";
import type { Area, Entity, EntityState, HomeSnapshot } from "../../../src/home/types.ts";
import { expect, test } from "../fixtures.ts";

const THEMES = ["black", "grey", "white", "pastel"] as const;
const PREVIEW = "/__design/preview.html";
const ENTRY = fileURLToPath(new URL("./preview.ts", import.meta.url));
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

async function openPreview(page: Page, baseURL: string | undefined, theme: string): Promise<void> {
  const script = await bundled();
  await page.route(`${baseURL}${PREVIEW}`, (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Design preview</title></head><body style="margin:0"><main><h1 style="position:absolute;left:-9999px">Design preview</h1><snugboard-preview-root data-theme="${theme}"></snugboard-preview-root></main><script type="module">${script.replace(/<\/script/g, "<\\/script")}</script></body></html>`,
    }),
  );
  await page.goto(PREVIEW);
  await expect(page.locator("snugboard-room-tile")).toHaveCount(10);
  await page.evaluate(() => {
    const root = document.querySelector("snugboard-preview-root") as HTMLElement & {
      compact: boolean;
    };
    root.compact = window.innerWidth < 600;
  });
  await page.waitForFunction(() => {
    const ids = [
      "on",
      "off",
      "attention",
      "alarm",
      "unavailable",
      "loading",
      "empty",
      "stale",
      "offline",
      "hostile",
    ];
    return ids.every((id) => window.__tile(id)?.shadowRoot?.querySelector(".tile") != null);
  });
}

for (const theme of THEMES) {
  test(`all states render in ${theme} and nothing runs`, async ({ page, baseURL }, info) => {
    const failed: string[] = [];
    page.on("pageerror", (error) => failed.push(error.message));
    await openPreview(page, baseURL, theme);
    await page.screenshot({
      path: info.outputPath(`tiles-${theme}-${info.project.name}.png`),
      fullPage: true,
    });
    expect(failed).toEqual([]);
  });

  test(`no accessibility violations in ${theme}`, async ({ page, baseURL }) => {
    await openPreview(page, baseURL, theme);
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
  });
}

test("every state differs by more than colour", async ({ page, baseURL }) => {
  await openPreview(page, baseURL, "black");
  const rows = await page.evaluate(() =>
    ["on", "off", "attention", "alarm", "unavailable", "loading", "empty"].map((id) => {
      const tile = window.__tile(id);
      const button = tile?.shadowRoot?.querySelector(".tile") as HTMLElement;
      const pill = button.querySelector(".state-pill") as HTMLElement;
      const style = getComputedStyle(button);
      return {
        id,
        word: pill.textContent?.trim() ?? "",
        icon: pill.querySelector("path")?.getAttribute("d")?.slice(0, 40) ?? "",
        border: style.borderTopStyle,
        shadow: style.boxShadow,
        bars: button.querySelectorAll(".bar").length,
      };
    }),
  );
  const signatures = rows.map((r) =>
    [r.word, r.icon, r.border, r.shadow === "none" ? "" : "ring", r.bars].join("|"),
  );
  expect(new Set(signatures).size, JSON.stringify(rows, null, 1)).toBe(rows.length);
  // Words and icons alone already tell the states apart.
  expect(new Set(rows.map((r) => `${r.word}|${r.icon}`)).size).toBe(rows.length);
});

test("Tab visits every tile and then its lamp, with the shared focus ring; Enter and Space work on both", async ({
  page,
  baseURL,
}) => {
  await openPreview(page, baseURL, "black");
  const controls = (): Promise<string[]> =>
    page.evaluate(() => {
      const out: string[] = [];
      for (const scene of [
        "on",
        "off",
        "attention",
        "alarm",
        "unavailable",
        "loading",
        "empty",
        "stale",
        "offline",
        "hostile",
      ]) {
        const tile = window.__tile(scene);
        tile?.shadowRoot?.querySelectorAll(".main, .lamp").forEach((control) => {
          out.push(`${scene}:${control.classList.contains("main") ? "main" : "lamp"}`);
        });
      }
      return out;
    });
  // Where a lamp exists: every room with lights, but not a room that is loading or empty.
  const expected = [
    "on:main",
    "on:lamp",
    "off:main",
    "off:lamp",
    "attention:main",
    "attention:lamp",
    "alarm:main",
    "alarm:lamp",
    "unavailable:main",
    "unavailable:lamp",
    "loading:main",
    "empty:main",
    "stale:main",
    "stale:lamp",
    "offline:main",
    "offline:lamp",
    "hostile:main",
    "hostile:lamp",
  ];
  expect(await controls()).toEqual(expected);
  const order: string[] = [];
  for (let i = 0; i < expected.length; i += 1) {
    await page.keyboard.press("Tab");
    order.push(
      await page.evaluate(() => {
        const host = document.querySelector("snugboard-preview-root")?.shadowRoot?.activeElement;
        const control = host?.shadowRoot?.activeElement;
        return `${host?.getAttribute("data-scene") ?? "none"}:${control?.classList.contains("main") ? "main" : control?.classList.contains("lamp") ? "lamp" : "none"}`;
      }),
    );
  }
  expect(order).toEqual(expected);
  // Keyboard focus shows a ring on both controls.
  for (const selector of [".main", ".lamp"]) {
    const ring = await page.evaluate((sel) => {
      const control = window.__tile("on")?.shadowRoot?.querySelector(sel) as HTMLElement;
      control.focus();
      const style = getComputedStyle(control);
      return { style: style.outlineStyle, width: style.outlineWidth };
    }, selector);
    expect(ring, selector).toEqual({ style: "solid", width: "2px" });
  }
  // Enter and Space on the lamp of the lit room turn its lights off and do not open the room.
  for (const key of ["Enter", "Space"]) {
    await page.evaluate(() => {
      window.__calls.length = 0;
      window.__navigations.length = 0;
    });
    await page.locator('snugboard-room-tile[data-scene="on"] .lamp').focus();
    await page.keyboard.press(key);
    const calls = await page.evaluate(() => window.__calls);
    expect(calls.length, key).toBeGreaterThan(0);
    for (const call of calls) {
      expect(call.entityId).toMatch(/^light\./);
      expect(call.service).toBe("turn_off");
    }
    expect(await page.evaluate(() => window.__navigations.length), key).toBe(0);
  }
  // Enter and Space on the tile open the room and switch nothing.
  for (const key of ["Enter", "Space"]) {
    await page.evaluate(() => {
      window.__calls.length = 0;
      window.__navigations.length = 0;
    });
    await page.locator('snugboard-room-tile[data-scene="on"] .main').focus();
    await page.keyboard.press(key);
    expect(await page.evaluate(() => window.__navigations), key).toEqual([
      { page: "room", areaId: "living-room" },
    ]);
    expect(await page.evaluate(() => window.__calls.length), key).toBe(0);
  }
  // Looking is always allowed: an unavailable room and a room without lights open too. A room that
  // is loading does not. An unavailable room does not switch its lights.
  await page.evaluate(() => {
    window.__navigations.length = 0;
  });
  // The corner of the tile belongs to the lamp, so a tap on the tile goes to the top left.
  const corner = { position: { x: 12, y: 12 } };
  await page.locator('snugboard-room-tile[data-scene="unavailable"] .main').click(corner);
  await page.locator('snugboard-room-tile[data-scene="empty"] .main').click(corner);
  await page
    .locator('snugboard-room-tile[data-scene="loading"] .main')
    .click({ ...corner, force: true });
  expect((await page.evaluate(() => window.__navigations)).length).toBe(2);
  await page.evaluate(() => {
    window.__calls.length = 0;
  });
  await page.locator('snugboard-room-tile[data-scene="unavailable"] .lamp').click({ force: true });
  await page.locator('snugboard-room-tile[data-scene="offline"] .lamp').click({ force: true });
  expect(await page.evaluate(() => window.__calls.length)).toBe(0);
});

test("a tap on the pill opens the room when the pill is not the lamp; a tap on the lamp only switches", async ({
  page,
  baseURL,
}) => {
  await openPreview(page, baseURL, "black");
  const tapCentre = async (selector: string) => {
    const box = await page.locator(selector).boundingBox();
    if (!box) throw new Error(`no box for ${selector}`);
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  };
  // The pill of an alarm room, an unavailable room and a room without lights is no lamp: the tap
  // goes through to the main control, which covers the tile.
  for (const scene of ["alarm", "unavailable", "empty"]) {
    await page.evaluate(() => {
      window.__navigations.length = 0;
      window.__calls.length = 0;
    });
    await tapCentre(`snugboard-room-tile[data-scene="${scene}"] .state-pill`);
    expect((await page.evaluate(() => window.__navigations)).length, scene).toBe(1);
    expect(await page.evaluate(() => window.__calls.length), scene).toBe(0);
  }
  // The lamp icon next to the pill is a lamp: it switches and does not open.
  await page.evaluate(() => {
    window.__navigations.length = 0;
    window.__calls.length = 0;
  });
  await tapCentre('snugboard-room-tile[data-scene="attention"] .lamp-icon');
  expect(await page.evaluate(() => window.__navigations.length)).toBe(0);
  const calls = await page.evaluate(() => window.__calls);
  expect(calls.length).toBeGreaterThan(0);
  for (const call of calls) expect(call.entityId).toMatch(/^light\./);
  // The pill of a lit room is the lamp.
  await page.evaluate(() => {
    window.__navigations.length = 0;
    window.__calls.length = 0;
  });
  await tapCentre('snugboard-room-tile[data-scene="on"] .lamp.pill');
  expect(await page.evaluate(() => window.__navigations.length)).toBe(0);
  expect((await page.evaluate(() => window.__calls)).length).toBeGreaterThan(0);
});

// The lamp icon (attention, alarm, unavailable) sits in the bottom right corner, in the row of the
// name and the humidity. Its glyph must not lie on the temperature, the pill, the name text or the
// meta text, whatever the font: a font that is wider than ours only cuts the name.
const WIDE = [
  { label: "normal font", wide: false },
  // A font that is wider than ours: this Mac shows what a wider runner font or an Android tablet
  // font would do.
  { label: "wide font", wide: true },
];
const VARIANTS = [
  { label: "as is" },
  { label: "a name of two lines", name: "A living room with a very long name that wraps" },
  { label: "offline", connection: "offline" as const },
  { label: "old data", freshness: "stale" as const },
  {
    label: "two lines and offline",
    name: "A living room with a very long name that wraps",
    connection: "offline" as const,
  },
];

for (const language of ["en", "nl"]) {
  for (const font of WIDE) {
    test(`the lamp icon never covers anything, ${font.label} (${language})`, async ({
      page,
      baseURL,
    }) => {
      await openPreview(page, baseURL, "black");
      await page.evaluate(
        ({ lang, wide }) => {
          const root = document.querySelector("snugboard-preview-root") as HTMLElement & {
            language: string;
          };
          root.language = lang;
          if (wide) {
            root.style.setProperty("--sb-font-family", "Verdana, sans-serif");
            root.style.letterSpacing = "0.08em";
          }
        },
        { lang: language, wide: font.wide },
      );
      await page.waitForTimeout(100);
      const measure = (scene: string, variant: (typeof VARIANTS)[number]) =>
        page.evaluate(
          ({ id, v }) => {
            const tile = window.__tile(id) as HTMLElement & {
              home: HomeSnapshot;
              updateComplete: Promise<unknown>;
            };
            const original = tile.home;
            const areaId = tile.getAttribute("area-id") as string;
            const next = { ...original };
            if (v.connection) next.connection = v.connection;
            if (v.freshness) next.freshness = v.freshness;
            if (v.name) {
              const areas = new Map(original.areas);
              areas.set(areaId, { ...(areas.get(areaId) as Area), name: v.name });
              next.areas = areas;
            }
            tile.home = next;
            return tile.updateComplete.then(() => {
              const root = tile.shadowRoot as ShadowRoot;
              const textBox = (el: Element | null) => {
                if (!el) return undefined;
                const range = document.createRange();
                range.selectNodeContents(el);
                // Its word is for a screen reader and takes no place.
                const word = el.querySelector(".sr-only");
                if (word) range.setStartAfter(word);
                return range.getBoundingClientRect();
              };
              const hit = (a?: DOMRect, b?: DOMRect) =>
                !!a &&
                !!b &&
                b.width > 0 &&
                a.left < b.right &&
                a.right > b.left &&
                a.top < b.bottom &&
                a.bottom > b.top;
              const glyph = root.querySelector(".lamp-icon .sb-icon")?.getBoundingClientRect();
              const target = root.querySelector(".lamp-icon")?.getBoundingClientRect();
              const names = {
                temperature: hit(glyph, textBox(root.querySelector(".temp"))),
                pill: hit(glyph, root.querySelector(".state-pill")?.getBoundingClientRect()),
                name: hit(glyph, textBox(root.querySelector(".name"))),
                meta: hit(glyph, textBox(root.querySelector(".meta"))),
              };
              const result = {
                hasGlyph: !!glyph,
                names,
                w: target ? Math.round(target.width) : 0,
                h: target ? Math.round(target.height) : 0,
              };
              tile.home = original;
              return result;
            });
          },
          { id: scene, v: variant },
        );
      for (const scene of ["attention", "alarm", "unavailable"]) {
        for (const variant of VARIANTS) {
          const m = await measure(scene, variant);
          const where = `${scene}, ${variant.label}`;
          expect(m.hasGlyph, where).toBe(true);
          expect(m.names, `${where}: the lamp glyph lies on something`).toEqual({
            temperature: false,
            pill: false,
            name: false,
            meta: false,
          });
          expect(m.w, where).toBeGreaterThanOrEqual(44);
          expect(m.h, where).toBeGreaterThanOrEqual(44);
        }
      }
    });
  }

  test(`the pill and the temperature stay where they are, and Open is not cut (${language})`, async ({
    page,
    baseURL,
  }) => {
    await openPreview(page, baseURL, "black");
    await page.evaluate((lang) => {
      (
        document.querySelector("snugboard-preview-root") as HTMLElement & { language: string }
      ).language = lang;
    }, language);
    await page.waitForTimeout(100);
    const measure = (scene: string) =>
      page.evaluate((id) => {
        const root = window.__tile(id)?.shadowRoot;
        const box = root?.querySelector(".tile")?.getBoundingClientRect();
        const pill = root?.querySelector(".state-pill") as HTMLElement | null;
        const pillBox = pill?.getBoundingClientRect();
        const main = root?.querySelector(".main");
        const tileEl = root?.querySelector(".tile");
        // Where the pill sat before the lamp: the border and the padding of the tile.
        const oldTop =
          main && tileEl
            ? Math.round(
                parseFloat(getComputedStyle(tileEl).borderTopWidth) +
                  parseFloat(getComputedStyle(tileEl).paddingTop),
              )
            : null;
        return {
          oldTop,
          pillTop: box && pillBox ? Math.round(pillBox.top - box.top) : null,
          pillHeight: pillBox ? Math.round(pillBox.height) : null,
          pillRight: box && pillBox ? Math.round(box.right - pillBox.right) : null,
          pillCut: pill ? pill.scrollWidth > pill.clientWidth : null,
        };
      }, scene);
    const off = await measure("off");
    expect(off.pillTop, "an off tile: the pill sits where it sat before the lamp").toBe(off.oldTop);
    for (const scene of ["attention", "alarm", "unavailable"]) {
      const m = await measure(scene);
      expect(m.pillTop, `${scene}: as high as on an off tile`).toBe(off.pillTop);
      expect(m.pillHeight, scene).toBe(off.pillHeight);
      expect(m.pillRight, `${scene}: as far right as on an off tile`).toBe(off.pillRight);
    }
    expect((await measure("attention")).pillCut).toBe(false);
  });
}

// A silent smoke or door sensor in a room with a real temperature: "Check sensor" is long. The pill
// moves to a row of its own and never covers the temperature, whatever the font or the language.
for (const language of ["en", "nl"]) {
  for (const font of WIDE) {
    test(`a long state word never covers the temperature, ${font.label} (${language})`, async ({
      page,
      baseURL,
    }) => {
      await openPreview(page, baseURL, "black");
      await page.evaluate(
        ({ lang, wide }) => {
          const root = document.querySelector("snugboard-preview-root") as HTMLElement & {
            language: string;
          };
          root.language = lang;
          if (wide) {
            root.style.setProperty("--sb-font-family", "Verdana, sans-serif");
            root.style.letterSpacing = "0.08em";
          }
        },
        { lang: language, wide: font.wide },
      );
      await page.waitForTimeout(100);
      for (const temperature of ["19.6", "-10.5", "100.0"]) {
        const m = await page.evaluate(
          ({ temp }) => {
            const tile = window.__tile("attention") as HTMLElement & {
              home: HomeSnapshot;
              updateComplete: Promise<unknown>;
            };
            const original = tile.home;
            const area = original.areas.get("bedroom-1") as Area;
            const entities = new Map(original.entities);
            const sensor = entities.get("binary_sensor.bedroom_1_window") as Entity;
            entities.set(sensor.id, {
              ...sensor,
              state: {
                ...(sensor.state as EntityState),
                value: "unavailable",
                availability: "unavailable",
              },
            });
            const sensorId = area.temperatureEntityId as string;
            const thermometer = entities.get(sensorId) as Entity;
            entities.set(sensorId, {
              ...thermometer,
              state: { ...(thermometer.state as EntityState), value: temp },
            });
            tile.home = { ...original, entities };
            return tile.updateComplete.then(() => {
              const root = tile.shadowRoot as ShadowRoot;
              const tempEl = root.querySelector(".temp") as Element;
              const range = document.createRange();
              range.selectNodeContents(tempEl);
              const t = range.getBoundingClientRect();
              const pill = root.querySelector(".state-pill") as HTMLElement;
              const p = pill.getBoundingClientRect();
              const result = {
                word: pill.getAttribute("title"),
                temperatureText: tempEl.textContent,
                pillLeft: Math.round(p.left),
                temperatureRight: Math.round(t.right),
                overlap:
                  p.left < t.right && p.right > t.left && p.top < t.bottom && p.bottom > t.top,
                nameHasWord: (
                  root.querySelector(".main")?.getAttribute("aria-label") ?? ""
                ).includes(pill.getAttribute("title") ?? "\u0000"),
              };
              tile.home = original;
              return result;
            });
          },
          { temp: temperature },
        );
        const where = `${temperature}: ${JSON.stringify(m)}`;
        expect(m.word, where).toBe("Check sensor");
        expect(m.temperatureText, where).toContain(
          temperature.replace(".", language === "nl" ? "," : "."),
        );
        expect(m.overlap, `the pill covers the temperature: ${where}`).toBe(false);
        expect(m.nameHasWord, `the word is in the name of the tile: ${where}`).toBe(true);
      }
    });
  }
}

test("only the root sets the theme: a tile in a grey root gets the grey card", async ({
  page,
  baseURL,
}) => {
  await openPreview(page, baseURL, "grey");
  const result = await page.evaluate(() => {
    const tile = window.__tile("off") as HTMLElement;
    const button = tile.shadowRoot?.querySelector(".tile") as HTMLElement;
    const sheets = Array.from(tile.shadowRoot?.adoptedStyleSheets ?? []).map((s) =>
      Array.from(s.cssRules)
        .map((r) => r.cssText)
        .join("\n"),
    );
    return {
      variable: getComputedStyle(tile).getPropertyValue("--sb-surface-card").trim(),
      background: getComputedStyle(button).backgroundColor,
      tileOwnsTheme: sheets.some((text) => text.includes("--sb-surface-card:")),
    };
  });
  expect(result.variable).toBe("#3a3a3d");
  expect(result.background).toBe("rgb(58, 58, 61)");
  expect(result.tileOwnsTheme).toBe(false);
});

test("with reduced motion nothing animates, without it the loading bars pulse", async ({
  page,
  baseURL,
}) => {
  await openPreview(page, baseURL, "black");
  // Document.getAnimations does not reach into shadow roots in Chromium, so ask the bars.
  const count = () =>
    page.evaluate(() => {
      const bars = window.__tile("loading")?.shadowRoot?.querySelectorAll(".bar");
      return Array.from(bars ?? []).reduce((sum, bar) => sum + bar.getAnimations().length, 0);
    });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  expect(await count()).toBeGreaterThan(0);
  await page.emulateMedia({ reducedMotion: "reduce" });
  expect(await count()).toBe(0);
});

test("a hostile room name stays text", async ({ page, baseURL }) => {
  await openPreview(page, baseURL, "black");
  const result = await page.evaluate(() => {
    const tile = window.__tile("hostile") as HTMLElement;
    const name = tile.shadowRoot?.querySelector(".name") as HTMLElement;
    const button = tile.shadowRoot?.querySelector(".tile") as HTMLElement;
    return {
      images: tile.shadowRoot?.querySelectorAll("img").length ?? -1,
      title: document.title,
      text: name.textContent ?? "",
      overflows:
        button.scrollWidth > button.clientWidth + 1 ||
        name.getBoundingClientRect().bottom > button.getBoundingClientRect().bottom,
    };
  });
  expect(result.images).toBe(0);
  expect(result.title).toBe("Design preview");
  expect(result.text).toContain("<img");
  expect(result.overflows).toBe(false);
});

// The lamp button while the lights are switched, and when some of them fail. The tile gets a source
// that answers when the test says so.
declare global {
  interface Window {
    __lamp: {
      calls: string[];
      answer: (ok: (id: string) => boolean) => void;
    };
  }
}

/** Gives the tile a source whose calls wait for `__lamp.answer`. */
const holdCalls = (page: Page, scene: string) =>
  page.evaluate((id) => {
    const waiting: { id: string; resolve: () => void; reject: (e: Error) => void }[] = [];
    const calls: string[] = [];
    const tile = window.__tile(id) as HTMLElement & { source: unknown };
    tile.source = {
      call: (action: { entityId: string }) => {
        calls.push(action.entityId);
        return new Promise<void>((resolve, reject) => {
          waiting.push({ id: action.entityId, resolve, reject });
        });
      },
    };
    window.__lamp = {
      calls,
      answer: (ok) => {
        for (const one of waiting.splice(0)) {
          if (ok(one.id)) one.resolve();
          else one.reject(new Error("refused"));
        }
      },
    };
  }, scene);

const lampFacts = (page: Page, scene: string) =>
  page.evaluate((id) => {
    const root = window.__tile(id)?.shadowRoot;
    const lamp = root?.querySelector(".lamp");
    return {
      busy: lamp?.getAttribute("aria-busy"),
      disabled: lamp?.getAttribute("aria-disabled"),
      meta: root?.querySelector(".meta")?.textContent?.trim() ?? "",
      status: root?.querySelector('[role="status"]')?.textContent?.trim() ?? "",
      calls: window.__lamp.calls.length,
    };
  }, scene);

for (const scene of ["on", "attention"]) {
  test(`a tap on the lamp shows within 100 ms that it works, and a second tap is ignored (${scene})`, async ({
    page,
    baseURL,
  }) => {
    await openPreview(page, baseURL, "black");
    await holdCalls(page, scene);
    // From the tap to the first frame that shows the reaction.
    const reaction = await page.evaluate(async (id) => {
      const root = window.__tile(id)?.shadowRoot as ShadowRoot;
      const start = performance.now();
      (root.querySelector(".lamp") as HTMLElement).click();
      while (root.querySelector(".meta")?.textContent?.trim() !== "Switching") {
        if (performance.now() - start > 5000) break;
        await new Promise((resolve) => requestAnimationFrame(resolve));
      }
      return performance.now() - start;
    }, scene);
    expect(reaction).toBeLessThan(100);
    const first = await lampFacts(page, scene);
    expect(first).toMatchObject({ busy: "true", disabled: "true", status: "Switching" });
    expect(first.calls).toBeGreaterThan(0);
    await page.locator(`snugboard-room-tile[data-scene="${scene}"] .lamp`).click({ force: true });
    expect((await lampFacts(page, scene)).calls).toBe(first.calls);
    await page.evaluate(() => window.__lamp.answer(() => true));
    await expect.poll(async () => (await lampFacts(page, scene)).busy).toBe("false");
    expect(await lampFacts(page, scene)).toMatchObject({ disabled: "false", status: "" });
  });
}

// Fable's review of wave A, L6: the message pushed the room name down to 0 px.
for (const language of ["en", "nl"]) {
  test(`a message about the lamp leaves room for the room name at every width (${language})`, async ({
    page,
    baseURL,
  }) => {
    await openPreview(page, baseURL, "black");
    const problems = await page.evaluate(async (lang) => {
      const found: string[] = [];
      const messages = [
        { total: 40, failed: 12, unknown: 0 },
        { total: 2, failed: 2, unknown: 0 },
        { total: 2, failed: 0, unknown: 2 },
      ];
      for (const scene of ["on", "attention"]) {
        const tile = window.__tile(scene) as HTMLElement & {
          language: string;
          result: unknown;
          updateComplete: Promise<unknown>;
        };
        tile.language = lang;
        const root = tile.shadowRoot as ShadowRoot;
        for (const width of [150, 177, 200, 236, 358]) {
          tile.style.width = `${width}px`;
          for (const result of messages) {
            tile.result = result;
            await tile.updateComplete;
            const text = document.createRange();
            text.selectNodeContents(root.querySelector(".meta") as Element);
            const message = text.getBoundingClientRect();
            const name = (root.querySelector(".name") as Element).getBoundingClientRect();
            const box = (root.querySelector(".tile") as Element).getBoundingClientRect();
            const glyph = root.querySelector(".lamp-icon .sb-icon")?.getBoundingClientRect();
            const where = `${scene} ${width} px "${text.toString().trim()}"`;
            if (name.width < 70) found.push(`${where}: the name has ${name.width} px`);
            if (message.right > box.right || message.left < box.left || message.bottom > box.bottom)
              found.push(`${where}: the message leaves the tile`);
            if (
              glyph &&
              message.right > glyph.left &&
              message.left < glyph.right &&
              message.bottom > glyph.top &&
              message.top < glyph.bottom
            )
              found.push(`${where}: the message lies under the lamp`);
          }
          // Without a message everything is back in one row.
          tile.result = null;
          await tile.updateComplete;
        }
      }
      return found;
    }, language);
    expect(problems).toEqual([]);
  });
}

type Messaged = HTMLElement & {
  language: string;
  result: unknown;
  updateComplete: Promise<unknown>;
};

/** Gives a tile a message about the lamp at a width, and waits until it is placed. */
async function messageAt(page: Page, scene: string, width: number): Promise<void> {
  await page.evaluate(
    async ([id, wide]) => {
      const tile = window.__tile(id as string) as Messaged;
      tile.style.width = `${wide}px`;
      tile.result = { total: 40, failed: 12, unknown: 0 };
      await tile.updateComplete;
    },
    [scene, width] as const,
  );
}

/** Whether the message stands on a row of its own under the name. */
const isBelow = (page: Page, scene: string) =>
  page.evaluate((id) => {
    const root = window.__tile(id)?.shadowRoot;
    const name = root?.querySelector(".name")?.getBoundingClientRect();
    const meta = root?.querySelector(".meta")?.getBoundingClientRect();
    return name !== undefined && meta !== undefined && meta.top >= name.bottom - 1;
  }, scene);

test("a message about the lamp stays next to the name when there is room, and moves below when there is not", async ({
  page,
  baseURL,
}) => {
  await openPreview(page, baseURL, "black");
  await messageAt(page, "on", 358);
  expect(await isBelow(page, "on"), "358 px: one row").toBe(false);
  await messageAt(page, "on", 150);
  expect(await isBelow(page, "on"), "150 px: under the name").toBe(true);
  await messageAt(page, "attention", 358);
  expect(await isBelow(page, "attention"), "358 px: one row").toBe(false);
});

test("a message about the lamp is placed again when the width of the tile changes", async ({
  page,
  baseURL,
}) => {
  await openPreview(page, baseURL, "black");
  await messageAt(page, "on", 358);
  expect(await isBelow(page, "on")).toBe(false);
  // The tile gets no update of its own: only its width changes, and the layout does the rest.
  await page.evaluate(() => {
    (window.__tile("on") as HTMLElement).style.width = "150px";
  });
  await expect.poll(() => isBelow(page, "on")).toBe(true);
  await page.evaluate(() => {
    (window.__tile("on") as HTMLElement).style.width = "358px";
  });
  await expect.poll(() => isBelow(page, "on")).toBe(false);
});

test("one light that fails does not stop the others, and the tile says how many failed", async ({
  page,
  baseURL,
}) => {
  await openPreview(page, baseURL, "black");
  await holdCalls(page, "on");
  const lamp = page.locator('snugboard-room-tile[data-scene="on"] .lamp');
  await lamp.click();
  const total = (await lampFacts(page, "on")).calls;
  expect(total).toBeGreaterThan(1);
  await page.evaluate(() => {
    const bad = window.__lamp.calls[0];
    window.__lamp.answer((id) => id !== bad);
  });
  await expect
    .poll(async () => (await lampFacts(page, "on")).status)
    .toBe(`1 of ${total} lights did not switch`);
  expect((await lampFacts(page, "on")).meta).toBe(`1 of ${total} failed`);
  // All of them fail.
  await lamp.click();
  await page.evaluate(() => window.__lamp.answer(() => false));
  await expect.poll(async () => (await lampFacts(page, "on")).status).toBe("Could not switch");
});

test("connected again but still old data: the lamp does nothing", async ({ page, baseURL }) => {
  await openPreview(page, baseURL, "black");
  // This scene is connected and stale.
  await holdCalls(page, "stale");
  await page.locator('snugboard-room-tile[data-scene="stale"] .lamp').click({ force: true });
  expect(await lampFacts(page, "stale")).toMatchObject({ calls: 0, disabled: "true" });
});

test("the word for unavailable is never cut, in both languages", async ({ page, baseURL }) => {
  await openPreview(page, baseURL, "black");
  for (const [language, word] of [
    ["en", "Unavailable"],
    ["nl", "Geen data"],
  ] as const) {
    const pill = await page.evaluate(async (lang) => {
      const root = document.querySelector("snugboard-preview-root") as HTMLElement & {
        language: string;
        updateComplete: Promise<unknown>;
      };
      root.language = lang;
      await root.updateComplete;
      const tile = window.__tile("unavailable") as HTMLElement & {
        updateComplete: Promise<unknown>;
      };
      await tile.updateComplete;
      const element = tile.shadowRoot?.querySelector(".state-pill") as HTMLElement;
      return { text: element.title, cut: element.scrollWidth > element.clientWidth };
    }, language);
    expect(pill).toEqual({ text: word, cut: false });
  }
});

// "Check sensor" is a text about safety: a smoke sensor is silent. It must be readable in full, in
// both languages and all themes, from the narrowest tile that a layout may make (150 px) up, also
// with a wide font, a name of two lines and a long temperature.
const WIDTHS = [150, 160, 171, 177, 188, 191, 200, 215, 230, 260, 300, 358];
for (const theme of THEMES) {
  test(`every state word is readable in full at every tile width in ${theme}`, async ({
    page,
    baseURL,
  }, info) => {
    await openPreview(page, baseURL, theme);
    const cut = await page.evaluate(
      async ({ widths }) => {
        const root = document.querySelector("snugboard-preview-root") as HTMLElement & {
          language: string;
          compact: boolean;
          updateComplete: Promise<unknown>;
        };
        type Tile = HTMLElement & { home: HomeSnapshot; updateComplete: Promise<unknown> };
        const attention = window.__tile("attention") as Tile;
        const original = attention.home;
        const area = original.areas.get("bedroom-1") as Area;
        const entities = new Map(original.entities);
        const silent = entities.get("binary_sensor.bedroom_1_window") as Entity;
        entities.set(silent.id, {
          ...silent,
          state: { ...(silent.state as EntityState), value: "unknown", availability: "unknown" },
        });
        const thermometer = entities.get(area.temperatureEntityId as string) as Entity;
        entities.set(thermometer.id, {
          ...thermometer,
          state: { ...(thermometer.state as EntityState), value: "-10.5" },
        });
        const areas = new Map(original.areas);
        areas.set(area.id, { ...area, name: "A bedroom with a very long name that wraps" });
        const silentHome = { ...original, areas, entities };

        const found: string[] = [];
        let words = 0;
        for (const language of ["en", "nl"]) {
          for (const wide of [false, true]) {
            for (const compact of [false, true]) {
              root.language = language;
              root.compact = compact;
              root.style.setProperty("--sb-font-family", wide ? "Verdana, sans-serif" : "");
              root.style.letterSpacing = wide ? "0.08em" : "";
              await root.updateComplete;
              // The preview gives every scene its own home again when it is drawn.
              attention.home = silentHome;
              await attention.updateComplete;
              for (const width of widths) {
                for (const id of ["on", "off", "attention", "alarm", "unavailable", "empty"]) {
                  const tile = window.__tile(id) as Tile;
                  tile.style.width = `${width}px`;
                  await tile.updateComplete;
                  const shadow = tile.shadowRoot as ShadowRoot;
                  const box = (shadow.querySelector(".tile") as Element).getBoundingClientRect();
                  const pill = shadow.querySelector(".state-pill") as HTMLElement;
                  const text = document.createRange();
                  text.selectNodeContents(pill);
                  const t = text.getBoundingClientRect();
                  const p = pill.getBoundingClientRect();
                  const where = `${language} ${wide ? "wide " : ""}${compact ? "compact " : ""}${width}px ${id}`;
                  words += 1;
                  // The text sits inside the pill and the pill inside the tile: nothing is clipped.
                  const inside = (a: DOMRect, b: DOMRect) =>
                    a.left >= b.left - 0.5 &&
                    a.right <= b.right + 0.5 &&
                    a.top >= b.top - 0.5 &&
                    a.bottom <= b.bottom + 0.5;
                  if (!inside(t, p)) found.push(`${where}: the word leaves the pill`);
                  if (!inside(p, box)) found.push(`${where}: the pill leaves the tile`);
                  if (getComputedStyle(pill).textOverflow === "ellipsis")
                    found.push(`${where}: may be cut with an ellipsis`);
                  // It covers neither the temperature nor the name.
                  for (const selector of [".main .temp", ".name"]) {
                    const element = shadow.querySelector(selector);
                    if (!element) continue;
                    const o = element.getBoundingClientRect();
                    if (
                      p.left < o.right - 0.5 &&
                      p.right > o.left + 0.5 &&
                      p.top < o.bottom - 0.5 &&
                      p.bottom > o.top + 0.5
                    )
                      found.push(`${where}: the pill lies on ${selector}`);
                  }
                }
              }
            }
          }
        }
        const word = attention.shadowRoot?.querySelector(".state-pill")?.textContent;
        return { found, words, word };
      },
      { widths: WIDTHS },
    );
    await page.screenshot({
      path: info.outputPath(`check-sensor-${theme}-${info.project.name}.png`),
      fullPage: true,
    });
    expect(cut.word).toBe("Check sensor");
    expect(cut.words).toBe(2 * 2 * 2 * WIDTHS.length * 6);
    expect(cut.found).toEqual([]);
  });
}

/** Gives a scene the states that the test needs. */
const setStates = (page: Page, scene: string, states: Record<string, string>) =>
  page.evaluate(
    async ({ id, next }) => {
      const tile = window.__tile(id) as HTMLElement & {
        home: HomeSnapshot;
        updateComplete: Promise<unknown>;
      };
      const entities = new Map(tile.home.entities);
      for (const [entityId, value] of Object.entries(next)) {
        const entity = entities.get(entityId) as Entity;
        const availability = value === "unavailable" ? "unavailable" : "available";
        const state = { ...(entity.state as EntityState), value, availability } as EntityState;
        entities.set(entityId, { ...entity, state });
      }
      tile.home = { ...tile.home, entities };
      await tile.updateComplete;
    },
    { id: scene, next: states },
  );

const lampOfScene = (page: Page, scene: string) =>
  page.locator(`snugboard-room-tile[data-scene="${scene}"] .lamp`);

test("a light that is unavailable gets no call, is no failure, and is named", async ({
  page,
  baseURL,
}) => {
  await openPreview(page, baseURL, "black");
  await setStates(page, "on", { "light.ground_floor_lamps": "unavailable" });
  await holdCalls(page, "on");
  const lamp = lampOfScene(page, "on");
  await expect(lamp).toHaveAccessibleName(
    "1 on, Turn off the lights in Living room, 1 light is unavailable",
  );
  await lamp.click();
  expect(await page.evaluate(() => window.__lamp.calls)).toEqual(["light.living_room_ceiling"]);
  await page.evaluate(() => window.__lamp.answer(() => true));
  await expect
    .poll(async () => (await lampFacts(page, "on")).status)
    .toBe("1 light is unavailable");
  expect((await lampFacts(page, "on")).meta).toBe("1 unavailable");
});

test("a room whose lights are all unavailable says so and calls nothing", async ({
  page,
  baseURL,
}) => {
  await openPreview(page, baseURL, "black");
  await setStates(page, "off", { "light.kitchen_counter": "unavailable" });
  await holdCalls(page, "off");
  const lamp = lampOfScene(page, "off");
  await expect(lamp).toHaveAccessibleName(/^The lights in .* are unavailable$/);
  await expect(lamp).toHaveAttribute("aria-disabled", "true");
  await lamp.click({ force: true });
  expect((await lampFacts(page, "off")).calls).toBe(0);
  await expect(
    page.locator('snugboard-room-tile[data-scene="off"] .tile[data-state="unavailable"]'),
  ).toHaveCount(1);
});

test("no answer is not a failure, the button is free again in time, and the message expires", async ({
  page,
  baseURL,
}) => {
  await page.clock.install();
  await openPreview(page, baseURL, "black");
  await holdCalls(page, "on");
  await lampOfScene(page, "on").click();
  const { calls } = await lampFacts(page, "on");
  await page.clock.runFor(9_000);
  expect((await lampFacts(page, "on")).busy).toBe("true");
  await page.clock.runFor(2_000);
  await expect.poll(async () => (await lampFacts(page, "on")).busy).toBe("false");
  const facts = await lampFacts(page, "on");
  expect(facts.meta).toBe("No answer");
  expect(facts.status).toBe(`No answer from ${calls} of ${calls} lights, they may have switched`);
  await page.clock.runFor(21_000);
  await expect.poll(async () => (await lampFacts(page, "on")).status).toBe("");
  expect((await lampFacts(page, "on")).meta).toMatch(/^\d+%$/);
});

test("a failure message does not stay for ever", async ({ page, baseURL }) => {
  await page.clock.install();
  await openPreview(page, baseURL, "black");
  await holdCalls(page, "on");
  await lampOfScene(page, "on").click();
  await page.evaluate(() => window.__lamp.answer(() => false));
  await expect.poll(async () => (await lampFacts(page, "on")).meta).toBe("Could not switch");
  await page.clock.runFor(19_000);
  expect((await lampFacts(page, "on")).meta).toBe("Could not switch");
  await page.clock.runFor(2_000);
  await expect.poll(async () => (await lampFacts(page, "on")).meta).toMatch(/^\d+%$/);
});

test("when the tile gets another room, the old room gets no more calls", async ({
  page,
  baseURL,
}) => {
  await openPreview(page, baseURL, "black");
  // Twelve lights in one room: five calls go out, the rest waits for an answer.
  await page.evaluate(async () => {
    const tile = window.__tile("off") as HTMLElement & {
      home: HomeSnapshot;
      updateComplete: Promise<unknown>;
    };
    const entities = new Map(tile.home.entities);
    const lamp = entities.get("light.kitchen_counter") as Entity;
    for (let i = 0; i < 12; i += 1) {
      const id = `light.many_${i}`;
      entities.set(id, { ...lamp, id, areaId: "kitchen", deviceId: null });
    }
    tile.home = { ...tile.home, entities };
    await tile.updateComplete;
  });
  await holdCalls(page, "off");
  await lampOfScene(page, "off").click();
  const sent = (await lampFacts(page, "off")).calls;
  expect(sent).toBe(5);
  await page.evaluate(async () => {
    const tile = window.__tile("off") as HTMLElement & {
      areaId: string;
      updateComplete: Promise<unknown>;
    };
    tile.areaId = "hall";
    await tile.updateComplete;
    window.__lamp.answer(() => true);
    await new Promise((resolve) => setTimeout(resolve, 100));
  });
  expect(await lampFacts(page, "off")).toMatchObject({ calls: sent, busy: "false", status: "" });
});

// Contract 1.4 to 1.7, section 3 "Room tile": "Offline" and "Old data" are placed like the message
// about the lamp, and "Old data" has the shared icon.
for (const language of ["en", "nl"]) {
  test(`"Offline" and "Old data" leave room for the room name at every width, and move below when needed (${language})`, async ({
    page,
    baseURL,
  }) => {
    await openPreview(page, baseURL, "black");
    const result = await page.evaluate(async (lang) => {
      const found: string[] = [];
      let movedBelow = 0;
      for (const scene of ["stale", "offline"]) {
        const tile = window.__tile(scene) as HTMLElement & {
          language: string;
          updateComplete: Promise<unknown>;
        };
        tile.language = lang;
        const root = tile.shadowRoot as ShadowRoot;
        for (const width of [150, 177, 200, 236, 358]) {
          tile.style.width = `${width}px`;
          await tile.updateComplete;
          // Only the width changed: the tile places the message again when its observer fires.
          await new Promise((resolve) => setTimeout(resolve, 150));
          const meta = root.querySelector(".meta") as Element;
          const text = document.createRange();
          text.selectNodeContents(meta);
          const message = text.getBoundingClientRect();
          const name = (root.querySelector(".name") as Element).getBoundingClientRect();
          const box = (root.querySelector(".tile") as Element).getBoundingClientRect();
          const where = `${scene} ${width} px "${text.toString().trim()}"`;
          if (name.width < 70) found.push(`${where}: the name has ${name.width} px`);
          if (message.right > box.right || message.left < box.left)
            found.push(`${where}: the message leaves the tile`);
          if (meta.getBoundingClientRect().top >= name.bottom - 1) movedBelow += 1;
        }
      }
      return { found, movedBelow };
    }, language);
    expect(result.found).toEqual([]);
    expect(result.movedBelow, "it moves below at the narrow widths").toBeGreaterThan(0);
  });
}

test("old data on a tile has the icon of the shared notice, and sits next to the name when there is room", async ({
  page,
  baseURL,
}) => {
  await openPreview(page, baseURL, "black");
  await page.evaluate(() => {
    (window.__tile("stale") as HTMLElement).style.width = "358px";
  });
  const root = (id: string) => `snugboard-room-tile[data-scene="${id}"]`;
  await expect(page.locator(`${root("stale")} .meta .sb-icon`)).toHaveCount(1);
  await page.waitForTimeout(200);
  await expect(page.locator(`${root("stale")} .main.below`)).toHaveCount(0);
});

test("each reason for the ring has a sign that is no colour, and the lamp says what it leaves alone", async ({
  page,
  baseURL,
}) => {
  await openPreview(page, baseURL, "black");
  /** The tile "off" with these things added to its room. */
  const face = (
    added: readonly (readonly [id: string, state: string, cls?: string])[],
    over = {},
  ) =>
    page.evaluate(
      async ([extra, settings]) => {
        const tile = window.__tile("off") as HTMLElement & {
          home: HomeSnapshot;
          areaId: string;
          calm?: HomeSnapshot;
          updateComplete: Promise<unknown>;
        };
        tile.calm ??= tile.home;
        const home = tile.calm;
        const entities = new Map(home.entities);
        const lamp = Array.from(entities.values()).find((one) => one.domain === "light") as Entity;
        for (const [id, state, cls] of extra) {
          entities.set(id, {
            ...lamp,
            id,
            domain: id.split(".")[0] as string,
            areaId: tile.areaId,
            state: {
              ...(lamp.state as EntityState),
              value: state,
              attributes: new Map(cls === undefined ? [] : [["device_class", cls]]),
            },
          });
        }
        const none = {
          look: { wishes: [] },
          roomsOrder: [],
          hiddenRooms: new Set(),
          hiddenItems: new Set(),
          itemNames: new Map(),
          controls: new Set(),
        };
        const rooms = new Map(
          settings.by ? [[tile.areaId, { order: [], extra: [], inUseBy: settings.by }]] : [],
        );
        const safety = {
          deliberate: new Set(settings.ask ?? []),
          notAsked: new Set(),
          inside: new Set(),
          notWatched: new Set(),
          expected: new Set(),
          oldAfterHours: 24,
        };
        tile.home = {
          ...home,
          entities,
          settings: { ...home.settings, ...none, rooms, safety },
        } as unknown as HomeSnapshot;
        await tile.updateComplete;
        const root = tile.shadowRoot as ShadowRoot;
        const top = root.querySelector(".signs") as Element;
        const shown = (one: Element | null) => (one?.getBoundingClientRect().width ?? 0) > 0;
        return {
          ring: root.querySelector(".tile")?.hasAttribute("data-in-use"),
          triangle: shown(top.querySelector(":scope > .sb-icon")),
          dot: shown(top.querySelector(".dot")),
          words: root.querySelector(".main")?.getAttribute("aria-label"),
          lamp: root.querySelector(".lamp")?.getAttribute("aria-label"),
        };
      },
      [added, over as { by?: string[]; ask?: string[] }] as const,
    );
  expect(await face([])).toMatchObject({ ring: false, triangle: false, dot: false });
  const music = await face([["media_player.a", "playing"]]);
  expect(music).toMatchObject({ ring: true, triangle: true, dot: false });
  expect(music.words).toContain("Playing");
  const someone = await face([["binary_sensor.a", "on", "motion"]]);
  expect(someone).toMatchObject({ ring: true, triangle: false, dot: true });
  // Something that a person chose: neither a lamp nor media nor a sensor.
  const chosen = await face([["switch.a", "on"]], { by: ["switch.a"] });
  expect(chosen).toMatchObject({ ring: true, triangle: false, dot: true });
  expect(chosen.words).toContain("In use");
  const lit = await face([["light.a", "on"]]);
  expect(lit).toMatchObject({ ring: true, triangle: false, dot: false });
  expect(lit.words).toContain("1 on");
  expect(lit.lamp).not.toContain("asks first");
  expect((await face([["light.a", "on"]], { ask: ["light.a"] })).lamp).toMatch(
    /Turn off the lights in .*, not what asks first$/,
  );
});
