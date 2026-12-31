// Long room names on the tile (1.10): at phone, tablet and desktop widths, a name of 40 to 80
// characters, with and without spaces, stays readable and keeps the tile in shape: the tile does
// not grow wider than its column, nothing sticks out, the name is not cut, and the state word is
// whole and not covered. A tile with an ordinary name is not changed. Screenshots go to the test
// output folder (never committed).
import { fileURLToPath } from "node:url";
import type { Page } from "@playwright/test";
import { build } from "esbuild";
import type { Area, HomeSnapshot } from "../../../src/home/types.ts";
import { expect, test } from "../fixtures.ts";

const PREVIEW = "/__design/preview.html";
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

async function openPreview(page: Page, baseURL: string | undefined, language: string) {
  const script = await bundled();
  await page.route(`${baseURL}${PREVIEW}`, (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<!doctype html><html lang="${language}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Design preview</title></head><body style="margin:0"><main><h1 style="position:absolute;left:-9999px">Design preview</h1><snugboard-preview-root data-theme="black"></snugboard-preview-root></main><script type="module">${script.replace(/<\/script/g, "<\\/script")}</script></body></html>`,
    }),
  );
  await page.goto(PREVIEW);
  await expect(page.locator("snugboard-room-tile")).toHaveCount(10);
  await page.evaluate((lang) => {
    const root = document.querySelector("snugboard-preview-root") as HTMLElement & {
      compact: boolean;
      language: string;
    };
    root.language = lang;
    root.compact = window.innerWidth < 600;
  }, language);
  await page.waitForFunction(() =>
    ["on", "attention", "alarm", "unavailable"].every(
      (id) => window.__tile(id)?.shadowRoot?.querySelector(".tile") != null,
    ),
  );
  await page.waitForTimeout(100);
}

const WORDS = "Garden room with the long glass wall and the old oak table by the window and more";
const NAMES = {
  "40 with spaces": WORDS.slice(0, 40).trim(),
  "80 with spaces": WORDS.slice(0, 80).trim(),
  "40 without": "W".repeat(40),
  "80 without": "Wijnkelderachter".repeat(5),
};

interface Measured {
  readonly height: number;
  readonly pushedOut: boolean;
  readonly nameCut: boolean;
  readonly stateCut: boolean;
  readonly stateCovered: boolean;
  readonly sticksOut: string[];
}

function measure(page: Page, scene: string, name: string | null): Promise<Measured> {
  return page.evaluate(
    ({ id, areaName }) => {
      const tile = window.__tile(id) as HTMLElement & {
        home: HomeSnapshot;
        updateComplete: Promise<unknown>;
      };
      const original = tile.home;
      const areaId = tile.getAttribute("area-id") as string;
      if (areaName !== null) {
        const areas = new Map(original.areas);
        areas.set(areaId, { ...(areas.get(areaId) as Area), name: areaName });
        tile.home = { ...original, areas };
      }
      return tile.updateComplete.then(
        () =>
          new Promise<Measured>((done) => {
            requestAnimationFrame(() => {
              const root = tile.shadowRoot as ShadowRoot;
              const surface = root.querySelector(".tile") as HTMLElement;
              const box = surface.getBoundingClientRect();
              const hostBox = tile.getBoundingClientRect();
              const name = root.querySelector(".name") as HTMLElement | null;
              const pill = root.querySelector(".state-pill") as HTMLElement | null;
              const rangeOf = (el: Element) => {
                const range = document.createRange();
                range.selectNodeContents(el);
                return range.getBoundingClientRect();
              };
              const nameBox = name === null ? null : rangeOf(name);
              const pillBox = pill?.getBoundingClientRect() ?? null;
              const out: string[] = [];
              for (const el of Array.from(surface.querySelectorAll("*"))) {
                const r = el.getBoundingClientRect();
                if (r.width > 0 && (r.right > box.right + 1 || r.left < box.left - 1)) {
                  out.push(el.className.toString() || el.localName);
                }
              }
              const result: Measured = {
                height: Math.round(box.height),
                pushedOut: box.width > hostBox.width + 1 || tile.scrollWidth > tile.clientWidth + 1,
                nameCut: name !== null && name.scrollHeight > name.clientHeight + 1,
                stateCut:
                  pill !== null &&
                  (pill.scrollWidth > pill.clientWidth + 1 ||
                    pill.scrollHeight > pill.clientHeight + 1),
                stateCovered:
                  nameBox !== null &&
                  pillBox !== null &&
                  nameBox.left < pillBox.right &&
                  nameBox.right > pillBox.left &&
                  nameBox.top < pillBox.bottom &&
                  nameBox.bottom > pillBox.top,
                sticksOut: out,
              };
              tile.home = original;
              done(result);
            });
          }),
      );
    },
    { id: scene, areaName: name },
  );
}

for (const language of ["en", "nl"]) {
  for (const width of [320, 390, 820, 1440]) {
    test(`a long room name keeps the tile in shape at ${width} px (${language})`, async ({
      page,
      baseURL,
    }, info) => {
      await page.setViewportSize({ width, height: 900 });
      await openPreview(page, baseURL, language);
      const problems: string[] = [];
      for (const scene of ["on", "attention", "alarm", "unavailable"]) {
        const ordinary = await measure(page, scene, null);
        for (const [label, name] of Object.entries(NAMES)) {
          const m = await measure(page, scene, name);
          const found: string[] = [];
          if (m.pushedOut) found.push("pushed out");
          if (m.sticksOut.length > 0) found.push(`sticks out: ${m.sticksOut.join(",")}`);
          if (m.nameCut) found.push("name cut");
          if (m.stateCut) found.push("state word cut");
          if (m.stateCovered) found.push("state word covered");
          if (m.height > ordinary.height * 2.5) found.push(`too high ${m.height}`);
          if (found.length > 0)
            problems.push(`${scene}, ${label} (${m.height}): ${found.join("; ")}`);
        }
      }
      await page.screenshot({
        path: info.outputPath(`names-${language}-${width}.png`),
        fullPage: true,
      });
      expect(problems).toEqual([]);
    });
  }
}
