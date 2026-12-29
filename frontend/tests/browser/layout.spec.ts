// The layouts of 1.8 in a real browser, on a test page with a header, a navigation and a grid (the
// demo has no pages yet): landmarks and focus order, empty regions, a navigation that never covers
// the focus, the storage of the screen choice (blocked, full, hostile, another tab), a browser
// without ResizeObserver, a width that jumps around a border, and reduced motion.
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { CHOICES, KEY, openLayout, screenOf, settled } from "./layout-helpers.ts";

// The checks do not depend on the size of the project: they set their own.
test.beforeEach(({ browserName }, info) => {
  test.skip(
    info.project.name !== "tablet" || browserName !== "chromium",
    "sets its own viewport; one project is enough",
  );
});

const SIZES = { phone: 390, tablet: 820, desktop: 1440 } as const;

function errorsOf(page: Page): string[] {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("dialog", (dialog) => {
    errors.push(`dialog: ${dialog.message()}`);
    void dialog.dismiss();
  });
  return errors;
}

/** The id of the element that has the focus, through every shadow root. */
function focusedId(page: Page): Promise<string> {
  return page.evaluate(() => {
    let node: Element | null = document.activeElement;
    while (node?.shadowRoot?.activeElement) node = node.shadowRoot.activeElement;
    return node?.id ?? node?.tagName ?? "none";
  });
}

async function tabOrder(page: Page, count: number): Promise<string[]> {
  const seen: string[] = [];
  for (let i = 0; i < count; i += 1) {
    await page.keyboard.press("Tab");
    seen.push(await focusedId(page));
  }
  return seen;
}

function rectOf(page: Page, id: string) {
  return page.evaluate((target) => {
    const find = (root: ParentNode): Element | null => {
      const direct = root.querySelector(`#${target}`);
      if (direct) return direct;
      for (const element of Array.from(root.querySelectorAll("*"))) {
        const inside = element.shadowRoot ? find(element.shadowRoot) : null;
        if (inside) return inside;
      }
      return null;
    };
    const box = find(document)?.getBoundingClientRect();
    return box ? { x: box.x, y: box.y, width: box.width, height: box.height } : null;
  }, id);
}

for (const type of ["phone", "tablet", "desktop"] as const) {
  test(`${type}: one main, a banner and a navigation, in the order of the screen`, async ({
    page,
  }) => {
    const errors = errorsOf(page);
    await page.setViewportSize({ width: SIZES[type], height: 900 });
    await openLayout(page, "?nav=1&header=1&tiles=3");
    expect(await screenOf(page)).toBe(type);
    const tree = await page.locator("layout-test-host").ariaSnapshot();
    expect(tree.match(/- main\b/g)?.length, tree).toBe(1);
    expect(tree).toContain("- banner");
    expect(tree).toContain('- navigation "Pages"');
    const at = (word: string) => tree.indexOf(word);
    if (type === "phone") {
      expect(at("- banner")).toBeLessThan(at("- main"));
      expect(at("- main")).toBeLessThan(at("- navigation"));
    } else {
      expect(at("- banner")).toBeLessThan(at("- navigation"));
      expect(at("- navigation")).toBeLessThan(at("- main"));
    }
    expect(errors).toEqual([]);
  });

  test(`${type}: the order of focus is the order on the screen`, async ({ page }) => {
    await page.setViewportSize({ width: SIZES[type], height: 900 });
    await openLayout(page, "?nav=1&header=1&tiles=3");
    const order = await tabOrder(page, 6);
    const tiles = ["tile-0", "tile-1", "tile-2"];
    const expected =
      type === "phone"
        ? ["header-button", ...tiles, "nav-one", "nav-two"]
        : ["header-button", "nav-one", "nav-two", ...tiles];
    expect(order).toEqual(expected);
    // And that really is where they are: top to bottom on a phone, the navigation left of the
    // page at the side.
    const header = await rectOf(page, "header-button");
    const nav = await rectOf(page, "nav-one");
    const tile = await rectOf(page, "tile-0");
    if (!(header && nav && tile)) throw new Error("an element is not on the page");
    expect(header.y).toBeLessThan(Math.min(nav.y, tile.y));
    if (type === "phone") expect(tile.y).toBeLessThan(nav.y);
    else expect(nav.x + nav.width).toBeLessThanOrEqual(tile.x);
  });
}

test("a region without content takes no room and gives no landmark", async ({ page }) => {
  await page.setViewportSize({ width: 820, height: 900 });
  await openLayout(page, "?tiles=2");
  const tree = await page.locator("layout-test-host").ariaSnapshot();
  expect(tree).toContain("- main");
  expect(tree).not.toContain("banner");
  expect(tree).not.toContain("navigation");
  const regions = await page.evaluate(() => {
    const frame = document
      .querySelector("layout-test-host")
      ?.shadowRoot?.querySelector("snugboard-frame");
    const read = (selector: string) => {
      const element = frame?.shadowRoot?.querySelector<HTMLElement>(selector);
      return element
        ? {
            display: getComputedStyle(element).display,
            height: element.getBoundingClientRect().height,
          }
        : null;
    };
    return {
      header: read(".header"),
      nav: read(".nav"),
      bodyTop: frame?.shadowRoot?.querySelector(".body")?.getBoundingClientRect().top,
    };
  });
  expect(regions.header).toEqual({ display: "none", height: 0 });
  expect(regions.nav).toEqual({ display: "none", height: 0 });
  expect(regions.bodyTop).toBe(0);
});

test("a region that gets its content later appears, and goes away again", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await openLayout(page, "?tiles=2");
  const add = () =>
    page.evaluate(() => {
      const frame = document
        .querySelector("layout-test-host")
        ?.shadowRoot?.querySelector("snugboard-frame");
      const nav = document.createElement("div");
      nav.slot = "nav";
      nav.textContent = "Later";
      nav.id = "later";
      frame?.appendChild(nav);
    });
  await add();
  await settled(page);
  expect(await page.locator("layout-test-host").ariaSnapshot()).toContain("- navigation");
  await page.evaluate(() =>
    document.querySelector("layout-test-host")?.shadowRoot?.querySelector("#later")?.remove(),
  );
  await settled(page);
  expect(await page.locator("layout-test-host").ariaSnapshot()).not.toContain("navigation");
});

test("the navigation at the bottom never covers the control that has the focus", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 600 });
  await openLayout(page, "?nav=1&header=1&tiles=30");
  const covered: string[] = [];
  const check = async () => {
    await settled(page);
    const id = await focusedId(page);
    if (id === "" || id.startsWith("nav-")) return;
    const box = await rectOf(page, id);
    const nav = await page.evaluate(() => {
      const frame = document
        .querySelector("layout-test-host")
        ?.shadowRoot?.querySelector("snugboard-frame");
      const rect = frame?.shadowRoot?.querySelector(".nav")?.getBoundingClientRect();
      return rect ? { top: rect.top, bottom: rect.bottom } : null;
    });
    if (!box || !nav) return;
    // It may touch the navigation, but not lie under it.
    if (box.y + box.height > nav.top + 0.5 && box.y < nav.bottom) covered.push(`${id} ${box.y}`);
  };
  for (let i = 0; i < 33; i += 1) {
    await page.keyboard.press("Tab");
    await check();
  }
  for (let i = 0; i < 33; i += 1) {
    await page.keyboard.press("Shift+Tab");
    await check();
  }
  expect(covered).toEqual([]);
  // The navigation did float: after scrolling, it sits at the bottom of the window.
  await page.evaluate(() => window.scrollTo(0, 0));
  await settled(page);
  const bottom = await rectOf(page, "nav-two");
  expect(bottom?.y ?? 0).toBeGreaterThan(300);
});

test("the navigation at the side is in the flow and does not float", async ({ page }) => {
  await page.setViewportSize({ width: 820, height: 600 });
  await openLayout(page, "?nav=1&tiles=30");
  const position = await page.evaluate(() => {
    const frame = document
      .querySelector("layout-test-host")
      ?.shadowRoot?.querySelector("snugboard-frame");
    const nav = frame?.shadowRoot?.querySelector(".nav");
    return nav ? getComputedStyle(nav).position : null;
  });
  expect(position).toBe("static");
});

test("a side navigation on a screen too narrow for it wraps above the page and fits", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await openLayout(page, "?nav=1&header=1&tiles=4&persist=1");
  await page.evaluate(() => window.__layout.controller.setChoice("desktop"));
  await settled(page);
  expect(await screenOf(page)).toBe("desktop");
  const nav = await rectOf(page, "nav-one");
  const tile = await rectOf(page, "tile-0");
  if (!(nav && tile)) throw new Error("an element is not on the page");
  expect(nav.y).toBeLessThan(tile.y);
  expect(tile.width).toBeGreaterThanOrEqual(150);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

// Storage of the screen choice -------------------------------------------------------------------

test("a choice is kept on the device under one key and comes back after a reload", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openLayout(page, "?tiles=2&persist=1");
  expect(await screenOf(page)).toBe("desktop");
  await page.evaluate(() => window.__layout.controller.setChoice("phone"));
  await settled(page);
  expect(await screenOf(page)).toBe("phone");
  const kept = await page.evaluate(() => ({
    keys: Object.keys(localStorage),
    value: localStorage.getItem("snugboard.screen"),
    session: sessionStorage.length,
  }));
  expect(kept).toEqual({ keys: [KEY], value: "phone", session: 0 });
  await page.reload();
  await page.waitForFunction(() => document.querySelector("layout-test-host") != null);
  await settled(page);
  expect(await screenOf(page)).toBe("phone");
});

test("a choice of every kind fits the width: no sideways scrolling", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await openLayout(page, "?nav=1&header=1&tiles=8&persist=1");
  for (const choice of CHOICES) {
    await page.evaluate((value) => window.__layout.controller.setChoice(value), choice);
    await settled(page);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
      choice,
    ).toBeLessThanOrEqual(320);
  }
});

for (const [name, script] of [
  [
    "blocked",
    `Object.defineProperty(window, "localStorage", { get() { throw new DOMException("denied", "SecurityError"); } });`,
  ],
  [
    "full",
    `Storage.prototype.setItem = function () { throw new DOMException("full", "QuotaExceededError"); };`,
  ],
] as const) {
  test(`storage ${name}: the choice works until the page closes and nothing breaks`, async ({
    page,
  }) => {
    const errors = errorsOf(page);
    await page.addInitScript(script);
    await page.setViewportSize({ width: 390, height: 900 });
    await openLayout(page, "?tiles=2&persist=1");
    expect(await screenOf(page)).toBe("phone");
    await page.evaluate(() => window.__layout.controller.setChoice("desktop"));
    await settled(page);
    expect(await screenOf(page)).toBe("desktop");
    await page.evaluate(() => window.__layout.controller.setChoice("tablet"));
    await settled(page);
    expect(await screenOf(page)).toBe("tablet");
    expect(errors).toEqual([]);
  });
}

for (const hostile of [
  "<img src=x onerror=window.__pwned=1>",
  "Desktop",
  " tablet",
  "__proto__",
  "constructor",
  `${"x".repeat(1_000_000)}`,
  "desktop\u0000",
]) {
  test(`hostile storage content (${hostile.slice(0, 12)}) is auto`, async ({ page }) => {
    const errors = errorsOf(page);
    await page.addInitScript(
      ([key, value]) => localStorage.setItem(key as string, value as string),
      [KEY, hostile],
    );
    await page.setViewportSize({ width: 390, height: 900 });
    await openLayout(page, "?tiles=2&persist=1");
    expect(await page.evaluate(() => window.__layout.controller.choice)).toBe("auto");
    expect(await screenOf(page)).toBe("phone");
    expect(
      await page.evaluate(() => (window as unknown as { __pwned?: unknown }).__pwned),
    ).toBeUndefined();
    expect(errors).toEqual([]);
  });
}

test("another tab follows, also when it clears the storage or writes hostile content", async ({
  context,
}) => {
  const first = await context.newPage();
  const second = await context.newPage();
  const errors = [...errorsOf(first), ...errorsOf(second)];
  await first.setViewportSize({ width: 390, height: 900 });
  await second.setViewportSize({ width: 390, height: 900 });
  await openLayout(first, "?tiles=2&persist=1");
  await openLayout(second, "?tiles=2&persist=1");
  await second.evaluate(() => window.__layout.controller.setChoice("desktop"));
  await first.waitForFunction(() => window.__layout.controller.screen === "desktop");
  expect(await screenOf(first)).toBe("desktop");
  await second.evaluate(() => localStorage.setItem("snugboard.screen", "<b onclick=x>"));
  await first.waitForFunction(() => window.__layout.controller.choice === "auto");
  expect(await screenOf(first)).toBe("phone");
  await second.evaluate(() => window.__layout.controller.setChoice("tablet"));
  await first.waitForFunction(() => window.__layout.controller.screen === "tablet");
  await second.evaluate(() => localStorage.clear());
  await first.waitForFunction(() => window.__layout.controller.choice === "auto");
  expect(errors).toEqual([]);
});

// Width -------------------------------------------------------------------------------------------

test("without ResizeObserver the window's resize event still follows the width", async ({
  page,
}) => {
  await page.addInitScript(
    `Object.defineProperty(window, "ResizeObserver", { value: undefined, configurable: true });`,
  );
  await page.setViewportSize({ width: 1440, height: 900 });
  await openLayout(page, "?tiles=2");
  expect(await page.evaluate(() => typeof ResizeObserver)).toBe("undefined");
  expect(await screenOf(page)).toBe("desktop");
  await page.setViewportSize({ width: 800, height: 900 });
  await page.waitForFunction(() => window.__layout.controller.screen === "tablet");
  await page.setViewportSize({ width: 400, height: 900 });
  await page.waitForFunction(() => window.__layout.controller.screen === "phone");
});

test("a width that jumps around a border does not make the layout flip for ever", async ({
  page,
}) => {
  // On the tablet side of the border the page is narrower (like a scroll bar that appears), so
  // that on the exact border the width would put it on the phone side, and back.
  await page.setViewportSize({ width: 610, height: 900 });
  await openLayout(page, "?header=1&tiles=4&narrow=1");
  await settled(page);
  await page.waitForTimeout(500);
  const first = await page.evaluate(() => window.__layout.stats.changes);
  await page.waitForTimeout(1000);
  const later = await page.evaluate(() => window.__layout.stats.changes);
  expect(later).toBe(first);
  expect(first).toBe(1);
  // The window itself moves a little around the border, both ways, many times.
  for (let i = 0; i < 20; i += 1) {
    await page.setViewportSize({ width: i % 2 === 0 ? 592 : 612, height: 900 });
    await settled(page);
  }
  expect(await page.evaluate(() => window.__layout.stats.changes)).toBe(1);
  // A real move over the border, by more than the band, does change the type.
  await page.setViewportSize({ width: 500, height: 900 });
  await page.waitForFunction(() => window.__layout.controller.screen === "phone");
  await page.setViewportSize({ width: 700, height: 900 });
  await page.waitForFunction(() => window.__layout.controller.screen === "tablet");
});

// Motion ------------------------------------------------------------------------------------------

test("with reduced motion nothing in the frame or the grid moves", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 390, height: 700 });
  await openLayout(page, "?nav=1&header=1&tiles=20");
  const moving = await page.evaluate(() => {
    const out: string[] = [];
    const frame = document
      .querySelector("layout-test-host")
      ?.shadowRoot?.querySelector("snugboard-frame");
    const grid = document
      .querySelector("layout-test-host")
      ?.shadowRoot?.querySelector("snugboard-grid");
    for (const root of [frame, grid]) {
      const all = [root, ...Array.from(root?.shadowRoot?.querySelectorAll("*") ?? [])];
      for (const element of all) {
        if (!element) continue;
        const style = getComputedStyle(element);
        if (style.transitionDuration.split(",").some((value) => parseFloat(value) > 0))
          out.push(`${element.tagName} transition ${style.transitionDuration}`);
        if (style.animationName !== "none") out.push(`${element.tagName} animation`);
        if (style.scrollBehavior !== "auto") out.push(`${element.tagName} scroll-behavior`);
      }
    }
    return out;
  });
  expect(moving).toEqual([]);
  // Moving the focus to a control under the navigation scrolls at once, not smoothly.
  await page.keyboard.press("Tab");
  expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
});
