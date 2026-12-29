// Fable's independent browser review of phase 0 (accessibility, hostile data, speed).
// Not part of the product checks. Run from the repository root, with a server of your own:
//   PORT=4399 node scripts/serve.mjs &
//   node review/phase-0/browser-review.mjs <section> [out.json]
// Sections: contrast, keyboard, tree, zoom, motion, targets, hostile, speed, axe
import { fileURLToPath } from "node:url";
import { writeFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { chromium } from "@playwright/test";
import { build } from "esbuild";

const ORIGIN = process.env.ORIGIN ?? "http://127.0.0.1:4399";
const THEMES = ["black", "grey", "white", "pastel"];
const SIZES = { phone: [390, 844], tablet: [820, 1180], desktop: [1440, 900] };
const section = process.argv[2] ?? "all";
const outFile = process.argv[3];
const out = {};

const ENTRY = fileURLToPath(
  new URL("../../frontend/tests/browser/design/preview.ts", import.meta.url),
);
let previewBundle;
async function preview(page, theme, lang = "en") {
  previewBundle ??= (
    await build({
      entryPoints: [ENTRY],
      bundle: true,
      write: false,
      format: "esm",
      target: ["chrome67", "edge79", "firefox98", "safari15.4"],
      logLevel: "silent",
    })
  ).outputFiles[0].text;
  await page.route(`${ORIGIN}/__design/preview.html`, (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Design preview</title></head><body style="margin:0"><main><h1 style="position:absolute;left:-9999px">Design preview</h1><snugboard-preview-root data-theme="${theme}" language="${lang}"></snugboard-preview-root></main><script type="module">${previewBundle.replace(/<\/script/g, "<\\/script")}</script></body></html>`,
    }),
  );
  await page.goto(`${ORIGIN}/__design/preview.html`);
  await page.waitForFunction(
    () =>
      document.querySelector("snugboard-preview-root")?.shadowRoot?.querySelectorAll("snugboard-room-tile")
        .length === 10,
  );
  await page.evaluate(() => {
    document.querySelector("snugboard-preview-root").compact = window.innerWidth < 600;
  });
  await page.waitForTimeout(150);
}

// Runs in the page: every visible text node and icon, with its colour and the real background.
function measureInPage() {
  const parse = (c) => {
    const m = c.match(/rgba?\(([^)]+)\)/);
    if (!m) return [0, 0, 0, 0];
    const p = m[1].split(/[ ,/]+/).map(Number);
    return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1];
  };
  const over = (top, bottom) => {
    const a = top[3] + bottom[3] * (1 - top[3]);
    if (a === 0) return [0, 0, 0, 0];
    return [0, 1, 2].map((i) => (top[i] * top[3] + bottom[i] * bottom[3] * (1 - top[3])) / a).concat(a);
  };
  const lum = (c) => {
    const f = (v) => {
      const s = v / 255;
      return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]);
  };
  const ratio = (a, b) => {
    const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
    return (x + 0.05) / (y + 0.05);
  };
  const parentOf = (el) => el.parentElement ?? (el.getRootNode() instanceof ShadowRoot ? el.getRootNode().host : null);
  const background = (el) => {
    const layers = [];
    for (let n = el; n; n = parentOf(n)) layers.push(parse(getComputedStyle(n).backgroundColor));
    let result = [255, 255, 255, 1];
    for (const layer of layers.reverse()) result = over(layer, result);
    return result;
  };
  const visible = (el) => {
    for (let n = el; n; n = parentOf(n)) {
      const s = getComputedStyle(n);
      if (s.visibility === "hidden" || s.display === "none" || Number(s.opacity) === 0) return false;
    }
    const r = el.getBoundingClientRect();
    return r.width > 2 && r.height > 2;
  };
  const rows = [];
  const walk = (root, scene) => {
    for (const el of root.querySelectorAll("*")) {
      if (el.shadowRoot) walk(el.shadowRoot, el.getAttribute("data-scene") ?? scene);
      const cls = typeof el.className === "string" ? el.className : el.getAttribute("class") ?? "";
      if (cls.includes("sr-only")) continue;
      const style = getComputedStyle(el);
      const own = Array.from(el.childNodes)
        .filter((n) => n.nodeType === 3 && n.textContent.trim() !== "")
        .map((n) => n.textContent.trim())
        .join(" ");
      const isIcon = el.tagName.toLowerCase() === "svg";
      if (!own && !isIcon) continue;
      if (!visible(el)) continue;
      const fg = over(parse(isIcon ? style.fill : style.color), background(el));
      const bg = background(el);
      const size = Number.parseFloat(style.fontSize);
      const weight = Number(style.fontWeight);
      const large = size >= 24 || (size >= 18.66 && weight >= 700);
      rows.push({
        scene,
        what: isIcon ? "icon" : "text",
        cls,
        text: own.slice(0, 30),
        size,
        weight,
        ratio: Math.round(ratio(fg, bg) * 100) / 100,
        need: isIcon ? 3 : large ? 3 : 4.5,
        clipped: !isIcon && el.scrollWidth > el.clientWidth + 1 && style.overflow !== "visible",
      });
    }
  };
  walk(document, "page");
  // Borders of the tiles against the page and against the card: the shape cue of a state.
  const borders = [];
  const rootEl = document.querySelector("snugboard-preview-root, snugboard-demo-root");
  for (const tile of rootEl?.shadowRoot?.querySelectorAll("snugboard-room-tile") ?? []) {
    const box = tile.shadowRoot?.querySelector(".tile");
    if (!box) continue;
    const s = getComputedStyle(box);
    const pageBg = background(tile);
    const cardBg = background(box);
    const line = over(parse(s.borderTopColor), pageBg);
    borders.push({
      scene: tile.getAttribute("data-scene") ?? tile.getAttribute("area-id"),
      style: s.borderTopStyle,
      lineVsPage: Math.round(ratio(line, pageBg) * 100) / 100,
      lineVsCard: Math.round(ratio(line, cardBg) * 100) / 100,
      cardVsPage: Math.round(ratio(cardBg, pageBg) * 100) / 100,
    });
  }
  return { rows, borders };
}

const browser = await chromium.launch();
const want = (name) => section === "all" || section === name;

if (want("contrast")) {
  out.contrast = { failures: [], minimum: {}, clipped: [], borders: {} };
  for (const lang of ["en", "nl"]) {
    for (const theme of THEMES) {
      for (const [size, [width, height]] of Object.entries(SIZES)) {
        const page = await browser.newPage({ viewport: { width, height } });
        await preview(page, theme, lang);
        const { rows, borders } = await page.evaluate(measureInPage);
        for (const row of rows) {
          const key = `${theme}`;
          if (!out.contrast.minimum[key] || row.ratio < out.contrast.minimum[key].ratio) {
            out.contrast.minimum[key] = { ...row, size_px: row.size, viewport: size, lang };
          }
          if (row.ratio < row.need) out.contrast.failures.push({ theme, viewport: size, lang, ...row });
          if (row.clipped) out.contrast.clipped.push({ theme, viewport: size, lang, scene: row.scene, cls: row.cls, text: row.text });
        }
        if (size === "tablet" && lang === "en") out.contrast.borders[theme] = borders;
        out.contrast.count = (out.contrast.count ?? 0) + rows.length;
        await page.close();
      }
    }
  }
  // Clipping is the same in every theme: keep one line per viewport, language, scene and class.
  const seen = new Set();
  out.contrast.clipped = out.contrast.clipped.filter((c) => {
    const k = `${c.viewport}|${c.lang}|${c.scene}|${c.cls}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

if (want("focus")) {
  // The focus ring: is it there for the keyboard, and does it stand out from what is around it?
  out.focus = [];
  for (const theme of THEMES) {
    const page = await browser.newPage({ viewport: { width: 820, height: 1180 } });
    await preview(page, theme);
    for (let i = 0; i < 14; i += 1) {
      await page.keyboard.press("Tab");
      const info = await page.evaluate(() => {
        let el = document.activeElement;
        while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
        if (!el || el === document.body) return null;
        const s = getComputedStyle(el);
        const host = el.getRootNode().host;
        return {
          scene: host?.getAttribute("data-scene"),
          cls: el.className,
          outline: `${s.outlineStyle} ${s.outlineWidth} ${s.outlineColor} offset ${s.outlineOffset}`,
          matchesFocusVisible: el.matches(":focus-visible"),
        };
      });
      if (info) out.focus.push({ theme, ...info });
    }
    // A mouse click must not leave a ring on a button (focus-visible), the keyboard must.
    await page.close();
  }
}

if (want("keyboard")) {
  out.keyboard = {};
  for (const lang of ["en", "nl"]) {
    const page = await browser.newPage({ viewport: { width: 820, height: 1180 } });
    await page.goto(`${ORIGIN}/demo.html?house=default&lang=${lang}`);
    await page.waitForFunction(
      () => document.querySelector("snugboard-demo-root")?.shadowRoot?.querySelector("snugboard-room-tile")?.shadowRoot?.querySelector('.tile:not([data-state="loading"])'),
    );
    const stops = [];
    for (let i = 0; i < 40; i += 1) {
      await page.keyboard.press("Tab");
      const stop = await page.evaluate(() => {
        let el = document.activeElement;
        while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
        if (!el || el === document.body) return "(body)";
        const label = el.getAttribute("aria-label") ?? el.innerText?.replace(/\s+/g, " ").trim() ?? "";
        const r = el.getBoundingClientRect();
        return `${el.tagName.toLowerCase()}.${el.className || el.id} "${label.slice(0, 70)}" disabled=${el.getAttribute("aria-disabled")} inView=${r.top >= 0 && r.bottom <= innerHeight}`;
      });
      stops.push(stop);
      if (stop === "(body)") break;
    }
    out.keyboard[lang] = { stops };
    out.keyboard[lang].aria = await page.locator("body").ariaSnapshot();
    await page.close();
  }
  // Enter and Space on the tile and on the lamp, and where the focus goes.
  const page = await browser.newPage({ viewport: { width: 820, height: 1180 } });
  await page.goto(`${ORIGIN}/demo.html?house=default`);
  await page.waitForTimeout(400);
  await page.evaluate(() => {
    window.__calls = [];
    document.addEventListener("demo-call", (e) => window.__calls.push(e.detail));
  });
  for (let i = 0; i < 6; i += 1) await page.keyboard.press("Tab"); // five selects, then the first tile
  const first = await page.evaluate(() => {
    let el = document.activeElement;
    while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
    return el.className;
  });
  await page.keyboard.press("Enter");
  await page.waitForTimeout(200);
  const afterEnter = await page.evaluate(() => {
    let el = document.activeElement;
    while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
    return { url: location.search, focus: `${el.tagName}.${el.className}`, text: el.innerText };
  });
  await page.keyboard.press("Tab"); // what comes after the heading?
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Shift+Tab");
  const backFocus = await page.evaluate(() => {
    let el = document.activeElement;
    while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
    return `${el.tagName}.${el.className}`;
  });
  await page.keyboard.press("Space");
  await page.waitForTimeout(200);
  const afterBack = await page.evaluate(() => {
    let el = document.activeElement;
    while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
    return { url: location.search, focus: `${el.tagName}.${el.className}`, calls: window.__calls.length };
  });
  await page.keyboard.press("Tab");
  await page.keyboard.press("Space");
  await page.waitForTimeout(300);
  const afterLamp = await page.evaluate(() => {
    let el = document.activeElement;
    while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
    return { url: location.search, focus: `${el.tagName}.${el.className}`, label: el.innerText || el.getAttribute("aria-label"), calls: window.__calls.map((c) => `${c.entityId} ${c.service}`) };
  });
  out.keyboard.activation = { first, afterEnter, backFocus, afterBack, afterLamp };
  await page.close();
}

if (want("zoom")) {
  out.zoom = [];
  // 200% zoom of a 1280 by 800 window is a 640 by 400 CSS viewport; 400% is 320 by 200.
  for (const [name, width, height] of [["200% of 1280x800", 640, 400], ["400% of 1280x800 (reflow)", 320, 200], ["200% of a 390 phone", 195, 422]]) {
    for (const lang of ["en", "nl"]) {
      for (const house of ["default", "hostile"]) {
        const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2 });
        await page.goto(`${ORIGIN}/demo.html?house=${house}&lang=${lang}`);
        await page.waitForTimeout(500);
        const result = await page.evaluate(() => {
          const doc = document.scrollingElement;
          const root = document.querySelector("snugboard-demo-root").shadowRoot;
          const clipped = [];
          let tooSmall = 0;
          for (const tile of root.querySelectorAll("snugboard-room-tile")) {
            const sr = tile.shadowRoot;
            for (const el of sr.querySelectorAll(".name, .state-pill, .temp, .meta")) {
              if (el.closest(".ghost")) continue;
              const cutX = el.scrollWidth > el.clientWidth + 1;
              const cutY = el.scrollHeight > el.clientHeight + 1;
              if (cutX || cutY) clipped.push(`${tile.getAttribute("area-id")} ${el.className}: "${el.textContent.trim().slice(0, 24)}"`);
            }
            const r = tile.getBoundingClientRect();
            if (r.width < 100) tooSmall += 1;
          }
          const overflowing = [];
          for (const el of root.querySelectorAll("select, label, h1, h2, button")) {
            const r = el.getBoundingClientRect();
            if (r.right > innerWidth + 1) overflowing.push(`${el.tagName} ${Math.round(r.right)}>${innerWidth}`);
          }
          return { scrollWidth: doc.scrollWidth, innerWidth, horizontalScroll: doc.scrollWidth > innerWidth + 1, clipped: clipped.slice(0, 12), clippedCount: clipped.length, overflowing: overflowing.slice(0, 5), tooSmall };
        });
        out.zoom.push({ name, lang, house, ...result });
        await page.close();
      }
    }
  }
  // WCAG 1.4.12 text spacing, pushed into every shadow root.
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await page.goto(`${ORIGIN}/demo.html?house=default&lang=nl`);
  await page.waitForTimeout(400);
  out.textSpacing = await page.evaluate(() => {
    const cssText = "*{line-height:1.5 !important;letter-spacing:0.12em !important;word-spacing:0.16em !important}";
    const add = (root) => {
      const s = document.createElement("style");
      s.textContent = cssText;
      (root.head ?? root).appendChild(s);
      for (const el of root.querySelectorAll("*")) if (el.shadowRoot) add(el.shadowRoot);
    };
    add(document);
    const clipped = [];
    const root = document.querySelector("snugboard-demo-root").shadowRoot;
    for (const tile of root.querySelectorAll("snugboard-room-tile")) {
      for (const el of tile.shadowRoot.querySelectorAll(".name, .state-pill, .temp, .meta")) {
        if (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1) clipped.push(`${tile.getAttribute("area-id")} ${el.className}: "${el.textContent.trim().slice(0, 24)}" ${el.scrollWidth}x${el.scrollHeight} in ${el.clientWidth}x${el.clientHeight}`);
      }
      const main = tile.shadowRoot.querySelector(".main");
      if (main.scrollHeight > main.clientHeight + 1) clipped.push(`${tile.getAttribute("area-id")} main overflows ${main.scrollHeight}>${main.clientHeight}`);
    }
    return { clipped, horizontalScroll: document.scrollingElement.scrollWidth > innerWidth + 1 };
  });
  await page.close();
}

if (want("motion")) {
  out.motion = {};
  for (const reduce of ["reduce", "no-preference"]) {
    const context = await browser.newContext({ viewport: { width: 820, height: 1180 }, reducedMotion: reduce });
    const page = await context.newPage();
    await preview(page, "black");
    const scan = () =>
      page.evaluate(() => {
        const moving = [];
        const walk = (root) => {
          for (const el of root.querySelectorAll("*")) {
            if (el.shadowRoot) walk(el.shadowRoot);
            const s = getComputedStyle(el);
            const t = s.transitionDuration.split(",").some((d) => Number.parseFloat(d) > 0);
            const a = s.animationName !== "none" && s.animationDuration.split(",").some((d) => Number.parseFloat(d) > 0);
            if (t || a) moving.push(`${el.tagName.toLowerCase()}.${typeof el.className === "string" ? el.className : ""} ${t ? `transition ${s.transitionDuration}` : ""} ${a ? `animation ${s.animationName} ${s.animationDuration} x${s.animationIterationCount}` : ""}`);
          }
        };
        walk(document);
        return { moving, running: document.getAnimations().length + Array.from(document.querySelectorAll("*")).length * 0 };
      });
    out.motion[`preview ${reduce}`] = await scan();
    await page.goto(`${ORIGIN}/demo.html?house=default&network=slow`);
    await page.waitForTimeout(300);
    out.motion[`demo loading ${reduce}`] = await scan();
    await context.close();
  }
}

if (want("targets")) {
  out.targets = [];
  for (const [size, [width, height]] of Object.entries(SIZES)) {
    const page = await browser.newPage({ viewport: { width, height }, hasTouch: true });
    await page.goto(`${ORIGIN}/demo.html?house=default`);
    await page.waitForTimeout(400);
    const rows = await page.evaluate(() => {
      const found = [];
      const walk = (root, where) => {
        for (const el of root.querySelectorAll("*")) {
          if (el.shadowRoot) walk(el.shadowRoot, el.getAttribute("area-id") ?? where);
          if (!el.matches("button, select, a, input, [tabindex]")) continue;
          const r = el.getBoundingClientRect();
          found.push({ where, el: `${el.tagName.toLowerCase()}.${el.className || el.id}`, w: Math.round(r.width), h: Math.round(r.height) });
        }
      };
      walk(document, "page");
      return found;
    });
    const small = rows.filter((r) => r.w < 44 || r.h < 44);
    const below24 = rows.filter((r) => r.w < 24 || r.h < 24);
    // Does a touch in the middle of the lamp button reach the lamp, and one beside it the tile?
    const hit = await page.evaluate(() => {
      const root = document.querySelector("snugboard-demo-root").shadowRoot;
      const results = [];
      for (const tile of root.querySelectorAll("snugboard-room-tile")) {
        const lamp = tile.shadowRoot.querySelector(".lamp");
        if (!lamp) continue;
        const r = lamp.getBoundingClientRect();
        const at = (x, y) => tile.shadowRoot.elementFromPoint(x, y)?.closest("button")?.className ?? "none";
        results.push({ area: tile.getAttribute("area-id"), lamp: `${Math.round(r.width)}x${Math.round(r.height)}`, centre: at(r.left + r.width / 2, r.top + r.height / 2), bottomEdge: at(r.left + r.width / 2, r.bottom - 2), topEdge: at(r.left + r.width / 2, r.top + 2), leftEdge: at(r.left + 2, r.top + r.height / 2) });
      }
      return results.slice(0, 4);
    });
    out.targets.push({ size, controls: rows.length, smallerThan44: small, smallerThan24: below24, hit });
    await page.close();
  }
}

if (want("axe")) {
  out.axe = [];
  for (const theme of THEMES) {
    for (const lang of ["en", "nl"]) {
      for (const house of ["default", "hostile", "empty", "small"]) {
        for (const view of ["tiles", "list"]) {
          if (view === "list" && theme !== "black") continue;
          const axeContext = await browser.newContext({ viewport: { width: 820, height: 1180 } });
          const page = await axeContext.newPage();
          await page.goto(`${ORIGIN}/demo.html?house=${house}&theme=${theme}&lang=${lang}&view=${view}`);
          await page.waitForTimeout(400);
          const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"]).analyze();
          for (const v of results.violations) {
            out.axe.push({ theme, lang, house, view, id: v.id, impact: v.impact, nodes: v.nodes.length, first: v.nodes[0]?.target?.join(" >> ").slice(0, 120), help: v.help });
          }
          out.axeRuns = (out.axeRuns ?? 0) + 1;
          out.axeIncomplete = (out.axeIncomplete ?? 0) + results.incomplete.length;
          if (results.incomplete.length && !out.axeIncompleteSample) out.axeIncompleteSample = results.incomplete.map((i) => `${i.id} (${i.nodes.length})`);
          await axeContext.close();
        }
      }
    }
  }
}

if (want("hostile")) {
  out.hostile = [];
  for (const view of ["tiles", "list"]) {
    for (const [size, [width, height]] of Object.entries(SIZES)) {
      const context = await browser.newContext({ viewport: { width, height } });
      const page = await context.newPage();
      const requests = [];
      const errors = [];
      const dialogs = [];
      const consoleErrors = [];
      page.on("request", (r) => requests.push(r.url()));
      page.on("pageerror", (e) => errors.push(e.message));
      page.on("dialog", (d) => { dialogs.push(d.message()); d.dismiss(); });
      page.on("console", (m) => { if (m.type() === "error") consoleErrors.push(m.text().slice(0, 150)); });
      const started = Date.now();
      await page.goto(`${ORIGIN}/demo.html?house=hostile&view=${view}`);
      await page.waitForTimeout(1500);
      const result = await page.evaluate(() => {
        const counts = {};
        const walk = (root) => {
          for (const el of root.querySelectorAll("*")) {
            if (el.shadowRoot) walk(el.shadowRoot);
            const tag = el.tagName.toLowerCase();
            counts[tag] = (counts[tag] ?? 0) + 1;
          }
        };
        walk(document);
        const dangerous = ["img", "script", "iframe", "a", "object", "embed", "link", "form", "input", "video", "audio", "base", "meta", "marquee", "svg", "math", "details", "textarea"];
        const seen = {};
        for (const tag of dangerous) if (counts[tag]) seen[tag] = counts[tag];
        const withHandlers = [];
        const walk2 = (root) => {
          for (const el of root.querySelectorAll("*")) {
            if (el.shadowRoot) walk2(el.shadowRoot);
            for (const attr of el.attributes) if (/^on/i.test(attr.name) || /javascript:/i.test(attr.value)) withHandlers.push(`${el.tagName} ${attr.name}`);
            if (el.hasAttribute("style") && el.tagName !== "CODE") withHandlers.push(`${el.tagName} style="${el.getAttribute("style").slice(0, 40)}"`);
          }
        };
        walk2(document);
        const doc = document.scrollingElement;
        const tiles = [];
        const root = document.querySelector("snugboard-demo-root")?.shadowRoot;
        for (const tile of root?.querySelectorAll("snugboard-room-tile") ?? []) {
          const r = tile.getBoundingClientRect();
          tiles.push(`${Math.round(r.width)}x${Math.round(r.height)}`);
        }
        return { pwned: window.__pwned, seen, withHandlers: withHandlers.slice(0, 10), horizontalScroll: doc.scrollWidth > innerWidth + 1, scrollWidth: doc.scrollWidth, innerWidth, tileSizes: Array.from(new Set(tiles)), title: document.title };
      });
      const outside = requests.filter((u) => !u.startsWith(ORIGIN) && !u.startsWith("data:"));
      out.hostile.push({ view, size, ms: Date.now() - started - 1500, outsideRequests: outside, errors, dialogs, consoleErrors, ...result });
      await context.close();
    }
  }
  // The hostile room page, opened by its address, and the tile names as the browser exposes them.
  const page = await browser.newPage({ viewport: { width: 820, height: 1180 } });
  await page.goto(`${ORIGIN}/demo.html?house=hostile`);
  await page.waitForTimeout(600);
  out.hostileNames = await page.evaluate(() => {
    const root = document.querySelector("snugboard-demo-root").shadowRoot;
    return Array.from(root.querySelectorAll("snugboard-room-tile")).map((tile) => {
      const sr = tile.shadowRoot;
      const name = sr.querySelector(".name");
      const pill = sr.querySelector(".state-pill");
      const temp = sr.querySelector(".temp");
      const nr = name?.getBoundingClientRect();
      const pr = pill?.getBoundingClientRect();
      const tr = temp?.getBoundingClientRect();
      const box = sr.querySelector(".tile").getBoundingClientRect();
      const inside = (r) => !r || (r.left >= box.left - 1 && r.right <= box.right + 1 && r.top >= box.top - 1 && r.bottom <= box.bottom + 1);
      const overlap = (a, b) => a && b && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
      return {
        area: tile.getAttribute("area-id").slice(0, 20),
        nameLength: name?.textContent.length,
        nameHasBidiControl: /[\u202a-\u202e\u2066-\u2069\u200e\u200f]/.test(name?.textContent ?? ""),
        nameHasZeroWidth: /[\u200b-\u200d\ufeff]/.test(name?.textContent ?? ""),
        allInside: inside(nr) && inside(pr) && inside(tr),
        nameOverPill: !!overlap(nr, pr),
        nameOverTemp: !!overlap(nr, tr),
        state: sr.querySelector(".tile").getAttribute("data-state"),
        temp: temp?.textContent.slice(0, 20),
      };
    });
  });
  await page.close();
}

if (want("speed")) {
  out.speed = [];
  const profiles = {
    "no throttle": null,
    "CPU 4x, Fast 3G (1.6 Mbit/s, 150 ms)": { cpu: 4, down: (1.6 * 1024 * 1024) / 8, up: (750 * 1024) / 8, latency: 150 },
    "CPU 6x, Slow 3G (500 kbit/s, 400 ms)": { cpu: 6, down: (500 * 1024) / 8, up: (500 * 1024) / 8, latency: 400 },
    "CPU 20x, Fast 3G": { cpu: 20, down: (1.6 * 1024 * 1024) / 8, up: (750 * 1024) / 8, latency: 150 },
  };
  for (const [profileName, profile] of Object.entries(profiles)) {
    for (const house of ["default", "huge", "hostile"]) {
      const runs = [];
      for (let run = 0; run < 3; run += 1) {
        const context = await browser.newContext({ viewport: { width: 820, height: 1180 } });
        const page = await context.newPage();
        const cdp = await context.newCDPSession(page);
        await cdp.send("Network.enable");
        await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
        if (profile) {
          await cdp.send("Network.emulateNetworkConditions", { offline: false, downloadThroughput: profile.down, uploadThroughput: profile.up, latency: profile.latency });
          await cdp.send("Emulation.setCPUThrottlingRate", { rate: profile.cpu });
        }
        await page.addInitScript(() => {
          window.__long = [];
          new PerformanceObserver((list) => { for (const e of list.getEntries()) window.__long.push(Math.round(e.duration)); }).observe({ entryTypes: ["longtask"] });
        });
        await page.goto(`${ORIGIN}/demo.html?house=${house}`, { waitUntil: "commit" });
        // "Usable": the first tile shows live data and the page has painted it.
        const usable = await page.evaluate(
          () =>
            new Promise((resolve) => {
              const check = () => {
                const root = document.querySelector("snugboard-demo-root")?.shadowRoot;
                const tiles = root ? Array.from(root.querySelectorAll("snugboard-room-tile")) : [];
                const live = tiles.length > 0 && tiles.every((t) => t.shadowRoot?.querySelector(".tile") && t.shadowRoot.querySelector(".tile").getAttribute("data-state") !== "loading");
                if (live) requestAnimationFrame(() => requestAnimationFrame(() => resolve({ ms: Math.round(performance.now()), tiles: tiles.length })));
                else requestAnimationFrame(check);
              };
              check();
            }),
        );
        const nav = await page.evaluate(() => {
          const n = performance.getEntriesByType("navigation")[0];
          const fcp = performance.getEntriesByName("first-contentful-paint")[0];
          const js = performance.getEntriesByType("resource").find((r) => r.name.endsWith("demo.js"));
          return { domContentLoaded: Math.round(n.domContentLoadedEventEnd), fcp: fcp ? Math.round(fcp.startTime) : null, jsDone: js ? Math.round(js.responseEnd) : null, jsBytes: js?.transferSize, long: window.__long };
        });
        // Tap on a tile: time until the room page is painted.
        const tapOpen = await page.evaluate(
          () =>
            new Promise((resolve) => {
              const root = document.querySelector("snugboard-demo-root").shadowRoot;
              const main = root.querySelector("snugboard-room-tile").shadowRoot.querySelector(".main");
              const start = performance.now();
              main.click();
              const check = () => {
                if (root.querySelector(".room-title")) requestAnimationFrame(() => resolve(Math.round(performance.now() - start)));
                else requestAnimationFrame(check);
              };
              check();
            }),
        );
        await page.evaluate(() => document.querySelector("snugboard-demo-root").shadowRoot.querySelector(".back").click());
        await page.waitForTimeout(profile ? 600 : 150);
        // Tap on a lamp: time until the tile shows another state word.
        const tapLamp = await page.evaluate(
          () =>
            new Promise((resolve) => {
              const root = document.querySelector("snugboard-demo-root").shadowRoot;
              const tile = Array.from(root.querySelectorAll("snugboard-room-tile")).find((t) => t.shadowRoot.querySelector(".lamp[aria-disabled='false']"));
              if (!tile) return resolve(null);
              const pill = () => tile.shadowRoot.querySelector(".state-pill").textContent.trim();
              const before = pill();
              const start = performance.now();
              tile.shadowRoot.querySelector(".lamp").click();
              const check = () => {
                if (pill() !== before) requestAnimationFrame(() => resolve(Math.round(performance.now() - start)));
                else if (performance.now() - start > 8000) resolve(-1);
                else requestAnimationFrame(check);
              };
              check();
            }),
        );
        // Scrolling: frame intervals while the page scrolls to the bottom and back.
        const scroll = await page.evaluate(
          () =>
            new Promise((resolve) => {
              const frames = [];
              let last = performance.now();
              const el = document.scrollingElement;
              const max = el.scrollHeight - innerHeight;
              if (max <= 0) return resolve(null);
              let y = 0;
              let dir = 1;
              let turns = 0;
              const step = () => {
                const now = performance.now();
                frames.push(now - last);
                last = now;
                y += dir * 40;
                if (y >= max) { dir = -1; turns += 1; }
                if (y <= 0 && dir === -1) turns += 1;
                el.scrollTop = Math.max(0, Math.min(max, y));
                if (turns < 2 && frames.length < 600) requestAnimationFrame(step);
                else {
                  frames.sort((a, b) => a - b);
                  resolve({ frames: frames.length, median: Math.round(frames[Math.floor(frames.length / 2)]), p95: Math.round(frames[Math.floor(frames.length * 0.95)]), worst: Math.round(frames[frames.length - 1]), over50ms: frames.filter((f) => f > 50).length, scrollHeight: el.scrollHeight });
                }
              };
              requestAnimationFrame(step);
            }),
        );
        runs.push({ usableMs: usable.ms, tiles: usable.tiles, ...nav, tapOpenMs: tapOpen, tapLampMs: tapLamp, scroll });
        await context.close();
      }
      runs.sort((a, b) => a.usableMs - b.usableMs);
      out.speed.push({ profile: profileName, house, median: runs[1], worstUsableMs: runs[2].usableMs, worstTapOpenMs: Math.max(...runs.map((r) => r.tapOpenMs)), worstTapLampMs: Math.max(...runs.map((r) => r.tapLampMs ?? 0)) });
    }
  }
  // The slow demo network: what does a person see between the tap on the lamp and the answer?
  const page = await browser.newPage({ viewport: { width: 820, height: 1180 } });
  await page.goto(`${ORIGIN}/demo.html?house=default&network=slow`);
  await page.waitForFunction(() => document.querySelector("snugboard-demo-root")?.shadowRoot?.querySelector("snugboard-room-tile")?.shadowRoot?.querySelector('.tile:not([data-state="loading"])'), null, { timeout: 10000 });
  out.slowTap = await page.evaluate(
    () =>
      new Promise((resolve) => {
        const root = document.querySelector("snugboard-demo-root").shadowRoot;
        const tile = Array.from(root.querySelectorAll("snugboard-room-tile")).find((t) => t.shadowRoot.querySelector(".lamp[aria-disabled='false']"));
        const lamp = tile.shadowRoot.querySelector(".lamp");
        const shot = () => tile.shadowRoot.innerHTML.replace(/<!--.*?-->/g, "") + getComputedStyle(lamp).cssText + getComputedStyle(tile.shadowRoot.querySelector(".tile")).cssText;
        const before = shot();
        const start = performance.now();
        let firstChange = null;
        let clicks = 0;
        document.addEventListener("demo-call", () => { clicks += 1; });
        lamp.click();
        lamp.click(); // an impatient second tap
        const check = () => {
          const now = performance.now() - start;
          if (firstChange === null && shot() !== before) firstChange = Math.round(now);
          if (now > 2500) resolve({ firstVisibleChangeMs: firstChange, callsSentByTwoTaps: clicks, ariaBusy: lamp.getAttribute("aria-busy") });
          else requestAnimationFrame(check);
        };
        check();
      }),
  );
  await page.close();
}

await browser.close();
const text = JSON.stringify(out, null, 1);
if (outFile) writeFileSync(outFile, text);
else console.log(text);
