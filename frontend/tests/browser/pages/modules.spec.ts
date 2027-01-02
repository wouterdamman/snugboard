// Home with modules and their page in the gear menu (docs/contracts/3.2-modules.md), in the demo.
import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { doubleText } from "../double-text.ts";
import { expect, test } from "../fixtures.ts";

const home = (page: Page) =>
  page
    .locator("snugboard-demo-root > snugboard-frame snugboard-arrange, snugboard-arrange")
    .first();
const title = (page: Page) => page.locator(".page-title");
const extras = (page: Page) => page.locator("snugboard-edit-modules");
const part = (page: Page, name: string) => extras(page).locator(`[data-part="${name}"]`);
const row = (page: Page, key: string) => home(page).locator(`[data-key="${key}"]`);
const rows = (page: Page) => home(page).locator("[data-key]");
const tiles = (page: Page) => home(page).locator("snugboard-small-tile");
/** A list and what shows of it. */
const shown = (page: Page, name: "now" | "controls") =>
  home(page).locator(`#${name}-things > :not([hidden])`);
const folded = (page: Page, name: "now" | "controls") =>
  home(page).locator(`#${name}-things > [hidden]`);
const fold = (page: Page, name: "now" | "controls") => home(page).locator(`#${name} .fold`);
const axe = async (page: Page) =>
  expect((await new AxeBuilder({ page }).analyze()).violations.map(({ id }) => id)).toEqual([]);
const address = (settings: string, more = "") =>
  `/demo.html?house=default&settings=${settings}&lang=en${more}`;
const FAMILY = "/demo.html?house=family&settings=modules&lang=nl";

/** The panel has no bar with the choices of the demo above it. */
const withoutBar = (page: Page) =>
  page.addInitScript(() => {
    const hide = () => {
      const bar = document
        .querySelector("snugboard-demo-root")
        ?.shadowRoot?.querySelector<HTMLElement>('[slot="header"]');
      if (bar) bar.style.display = "none";
      else requestAnimationFrame(hide);
    };
    hide();
  });
async function openFamily(page: Page, width: number, height: number, more = ""): Promise<void> {
  await page.setViewportSize({ width, height });
  await page.goto(FAMILY + more);
  await expect(home(page).locator("snugboard-group-card, .wait.media").first()).toBeAttached();
  await expect(home(page).locator(".clock")).toHaveText(/\d/);
  // The files of the cards are here.
  await expect(home(page).locator("snugboard-climate-card")).toHaveCount(1);
  await page.waitForTimeout(100);
}
const box = async (page: Page, selector: string) => {
  const found = await page.locator(selector).first().boundingBox();
  if (found === null) throw new Error(`nothing at ${selector}`);
  return { ...found, right: found.x + found.width, bottom: found.y + found.height };
};
const overflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
/** The same home with something else in it, in the place of what the demo gives. */
const change = (
  page: Page,
  next: {
    modules?: object;
    look?: object;
    menu?: boolean;
    states?: Record<string, string>;
    stale?: boolean;
    safety?: null;
  },
) =>
  page.locator("snugboard-demo-root").evaluate((root, to) => {
    type Entity = { state: object };
    type Home = {
      settings: { look: object; modules?: unknown };
      entities: Map<string, Entity>;
    };
    const shell = root as unknown as { home: Home; openMenu: unknown; requestUpdate(): void };
    const { home } = shell;
    if (to.menu) shell.openMenu = () => undefined;
    const entities = new Map(home.entities);
    for (const [id, value] of Object.entries(to.states ?? {})) {
      const entity = entities.get(id);
      if (entity) entities.set(id, { ...entity, state: { ...entity.state, value } });
    }
    shell.home = {
      ...home,
      entities,
      ...(to.stale ? { connection: "reconnecting", freshness: "stale" } : {}),
      settings: {
        ...home.settings,
        ...(to.modules === undefined ? {} : { modules: [to.modules] }),
        ...(to.safety === undefined ? {} : { safety: to.safety }),
        look: { ...home.settings.look, ...to.look },
      },
    } as Home;
    shell.requestUpdate();
  }, next);

async function openExtras(page: Page, settings = "none", more = ""): Promise<void> {
  await page.goto(address(settings, more));
  await page.locator(".round.gear").click();
  await page.locator("snugboard-edit-look .modules").click();
  await expect(extras(page).locator(".example")).toBeVisible();
}
const done = async (page: Page) => {
  await page.locator("snugboard-edit-bar .main").click();
  await expect(page.locator("snugboard-edit-bar")).toHaveCount(0);
};

test("without a module Home has its usual form, and no file for the other", async ({ page }) => {
  const scripts: string[] = [];
  page.on("response", async (response) => {
    if (response.url().endsWith(".js")) scripts.push(await response.text().catch(() => ""));
  });
  await page.goto(address("none"));
  await expect(page.locator("snugboard-room-tile").first()).toBeVisible();
  await page.waitForLoadState("networkidle");
  await expect(page.locator("snugboard-arrange")).toHaveCount(0);
  expect(scripts.length).toBeGreaterThan(3);
  expect(scripts.some((text) => text.includes('define("snugboard-arrange"'))).toBe(false);
});

for (const [width, theme, query] of [
  [390, "black", "house=family&lang=nl"],
  [820, "pastel", "house=default&lang=en"],
  [1280, "black", "house=family&lang=nl"],
] as const)
  for (const size of [100, 200])
    test(`Home at ${width} px, ${theme}, ${size} % text`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`/demo.html?${query}&settings=modules&theme=${theme}`);
      await expect(home(page).locator(".clock")).toHaveText(/^\d\d:\d\d$/);
      await expect(title(page)).toHaveText(query.endsWith("nl") ? "Thuis" : "Home");
      if (size === 200) await change(page, { look: { textScale: 2 } });
      await expect(tiles(page).first()).toBeVisible();
      await expect(page.locator(".round.gear")).toHaveCount(1);
      expect(await overflow(page)).toBeLessThanOrEqual(0);
      await axe(page);
      // Everything open, also what did not fit.
      for (const name of ["now", "controls"] as const)
        if ((await fold(page, name).count()) > 0)
          if ((await fold(page, name).getAttribute("aria-expanded")) === "false")
            await fold(page, name).click();
      await expect(folded(page, "controls")).toHaveCount(0);
      expect(await overflow(page)).toBeLessThanOrEqual(0);
      await axe(page);
    });

// The panel gets the whole window of Home Assistant: a custom panel has no bar above it. On a wall tablet that
// is 800 px on a full screen, and about 752 with the status bar and the strip for gestures of Android.
for (const height of [800, 752])
  test(`a wall tablet of 1280 by ${height} shows the whole house, Now and the controls without scrolling`, async ({
    page,
  }) => {
    await withoutBar(page);
    await openFamily(page, 1280, height);
    await expect(home(page).getByRole("tablist")).toHaveCount(0);
    await expect(tiles(page).filter({ visible: true })).toHaveCount(16);
    await expect(folded(page, "now")).toHaveCount(0);
    await expect(folded(page, "controls")).toHaveCount(0);
    await expect(shown(page, "controls")).toHaveCount(4);
    // Everything stands there, so there is nothing to fold or to open.
    await expect(fold(page, "now")).toHaveCount(0);
    await expect(fold(page, "controls")).toHaveCount(0);
    await expect(home(page).getByRole("heading", { name: "Nu", exact: true })).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight),
    ).toBeLessThanOrEqual(0);
    const [now, rooms, side] = [
      await box(page, "#now-things"),
      await box(page, ".floors"),
      await box(page, "#controls-things"),
    ];
    expect(now.right).toBeLessThan(rooms.x);
    expect(rooms.right).toBeLessThan(side.x);
    expect(side.right).toBe(1248);
    // No title takes room. The pencil and the gear are in the bar, where the pages stay in the middle.
    const nav = await box(page, ".nav-item");
    const last = await page.locator(".nav-item").last().boundingBox();
    expect(Math.abs((nav.x + (last?.x ?? 0) + (last?.width ?? 0)) / 2 - 640)).toBeLessThan(8);
    const pencil = await box(page, ".round.pencil");
    expect(pencil.y).toBeGreaterThan(nav.y - 10);
  });

test("a wall tablet has room to spare for a font that is 10 % larger", async ({ page }) => {
  const left = () =>
    page.evaluate(() => {
      const root = document.querySelector("snugboard-demo-root")?.shadowRoot;
      const lists = root?.querySelector("snugboard-arrange")?.shadowRoot;
      const bar = root?.querySelector('[slot="nav"]')?.getBoundingClientRect().top ?? 0;
      return ["#now-things", "#controls-things"].map((list) =>
        Math.round(bar - (lists?.querySelector(list)?.getBoundingClientRect().bottom ?? 9999)),
      );
    });
  await withoutBar(page);
  await openFamily(page, 1280, 800);
  const own = await left();
  await page.route("**/larger.woff2", (route) =>
    route.fulfill({ path: "frontend/fonts/legible.woff2", contentType: "font/woff2" }),
  );
  await page.evaluate(async () => {
    const font = new FontFace("Larger", 'url("/larger.woff2")', {
      weight: "300 600",
      sizeAdjust: "110%",
    } as FontFaceDescriptors);
    document.fonts.add(await font.load());
    document
      .querySelector<HTMLElement>("snugboard-demo-root")
      ?.style.setProperty("--sb-font-family", "Larger");
  });
  await page.waitForTimeout(300);
  const larger = await left();
  console.log(`1280 by 800, left above the bar: own font ${own}, 10 % larger ${larger}`);
  await expect(folded(page, "now")).toHaveCount(0);
  await expect(folded(page, "controls")).toHaveCount(0);
  for (const room of [...own, ...larger]) expect(room).toBeGreaterThanOrEqual(40);
});

for (const [width, height, beside, lower] of [
  [1728, 1117, 4, 800],
  [1920, 1080, 4, 640],
] as const)
  test(`the tiles grow until the house fills ${width} by ${height}`, async ({ page }) => {
    await withoutBar(page);
    await openFamily(page, width, height);
    const sizes = () =>
      tiles(page).evaluateAll((all) => {
        const boxes = all.map((tile) => tile.getBoundingClientRect());
        return {
          high: Array.from(new Set(boxes.map((box) => Math.round(box.height)))),
          beside: new Set(boxes.map((box) => Math.round(box.left))).size,
        };
      });
    await expect.poll(sizes).toEqual({ high: [150], beside });
    expect((await lookAtTiles(page)).broken).toEqual([]);
    const nav = await box(page, ".nav-item");
    const floors = await box(page, ".floors");
    expect(floors.bottom).toBeLessThan(nav.y);
    expect(nav.y - floors.bottom).toBeLessThan(height / 8);
    // Shorter: they give back what they took, and nothing scrolls.
    await page.setViewportSize({ width, height: lower });
    await expect.poll(async () => Math.max(...(await sizes()).high)).toBeLessThan(150);
    expect(
      await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight),
    ).toBeLessThanOrEqual(0);
  });

test("a length of time is short on the screen and whole words for a screen reader", async ({
  page,
}) => {
  await openFamily(page, 390, 844);
  const washing = home(page).locator("#now-things .thing").filter({ hasText: "Wasmachine" });
  await expect(washing.locator(".says [aria-hidden]")).toHaveText("42 min");
  await expect(washing.locator(".says .sr-only")).toHaveText("42 minuten");
  await expect(
    home(page).locator("#now-things .thing").filter({ hasText: "Vaatwasser" }).locator(".says"),
  ).toHaveText("1 uur");
});

test("a small house fills the width too", async ({ page }) => {
  await page.setViewportSize({ width: 1728, height: 900 });
  await page.goto(address("modules"));
  await expect(tiles(page).first()).toBeVisible();
  const last = async () => {
    const rooms = await box(page, ".rooms");
    const places = await tiles(page).evaluateAll((all) =>
      all.map((tile) => tile.getBoundingClientRect().right),
    );
    return Math.abs(Math.max(...places) - rooms.right);
  };
  await expect.poll(last).toBeLessThan(1);
});

test("narrower there is one floor at a time, and the controls stand under it", async ({ page }) => {
  await openFamily(page, 1024, 768);
  const tabs = home(page).getByRole("tab");
  await expect(tabs).toHaveText(["Beneden", "Boven", "Zolder"]);
  await expect(tiles(page).filter({ visible: true })).toHaveCount(7);
  const [now, rooms, side] = [
    await box(page, "#now-things"),
    await box(page, ".floors"),
    await box(page, "#controls"),
  ];
  expect(now.right).toBeLessThan(rooms.x);
  expect(side.x).toBe(rooms.x);
  expect(side.y).toBeGreaterThan(rooms.bottom);
  // With the keyboard, and round at the ends.
  await tabs.first().focus();
  await page.keyboard.press("ArrowRight");
  await expect(tabs.nth(1)).toBeFocused();
  await expect(tabs.nth(1)).toHaveAttribute("aria-selected", "true");
  await expect(home(page).getByRole("tabpanel", { name: "Boven" })).toBeVisible();
  await expect(home(page).getByRole("tabpanel")).toHaveCount(1);
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await expect(tabs.first()).toBeFocused();
  // Only the chosen one is a stop, and the next stop is a room that shows.
  await expect(home(page).locator('[role="tab"][tabindex="0"]')).toHaveCount(1);
  await page.keyboard.press("Tab");
  await expect(tiles(page).first().locator(".main")).toBeFocused();
  // A room there asks for a look: its tab says so, with a sign and a word.
  await change(page, { states: { "binary_sensor.rookmelder": "on" } });
  await expect(tabs.nth(1)).toHaveAccessibleName(/^Boven ?, Vraagt aandacht$/);
});

test("the way back from a room opens its floor and gives its tile the focus", async ({ page }) => {
  await openFamily(page, 390, 844);
  await home(page).getByRole("tab", { name: "Zolder" }).click();
  const tile = home(page).locator('snugboard-small-tile[area-id="berging"] .main');
  await tile.click();
  await expect(title(page)).toHaveText("Berging");
  await page.locator(".round.back").click();
  await expect(tile).toBeFocused();
  await expect(home(page).getByRole("tab", { name: "Zolder" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
});

/** So many tiles beside each other on the floor that shows, and the words that are broken. */
const lookAtTiles = (page: Page) =>
  tiles(page).evaluateAll((all) => {
    const seen = all.filter((tile) => tile.getBoundingClientRect().width > 0);
    const broken: string[] = [];
    for (const tile of seen) {
      const name = tile.shadowRoot?.querySelector(".name")?.firstChild;
      const range = document.createRange();
      for (let node = name; node; node = node.nextSibling)
        for (const { 0: word, index } of (node.textContent ?? "").matchAll(/\S+/g)) {
          range.setStart(node, index);
          range.setEnd(node, index + word.length);
          if (range.getClientRects().length > 1) broken.push(word);
        }
    }
    return { beside: new Set(seen.map((tile) => tile.getBoundingClientRect().left)).size, broken };
  });
for (const [width, scale, beside] of [
  [320, 1, 2],
  // The widest name does not fit in a third of it with a wide font. With the font of a phone it does.
  [360, 1, 2],
  [390, 1, 3],
  [430, 1, 3],
  [390, 2, 1],
  [700, 1, 3],
] as const)
  test(`${beside} rooms beside each other at ${width} px with text of ${scale}`, async ({
    page,
  }) => {
    await openFamily(page, width, 844);
    await page
      .locator("snugboard-demo-root")
      .evaluate((root) => (root as HTMLElement).style.setProperty("--sb-font-family", "Arial"));
    await change(page, { look: { textScale: scale } });
    for (const floor of ["Beneden", "Boven", "Zolder"]) {
      await home(page).getByRole("tab", { name: floor }).click();
      await expect.poll(() => lookAtTiles(page)).toEqual({ beside, broken: [] });
    }
  });

for (const width of [360, 390, 412, 430])
  test(`every press on what a small tile says opens the room, and only the lamp switches, ${width} px`, async ({
    page,
  }, info) => {
    test.skip(info.project.name !== "desktop", "sets its own widths");
    test.setTimeout(90_000);
    await openFamily(page, width, 900);
    await page.evaluate(() => {
      const did: string[] = [];
      Object.assign(window, { did });
      document.addEventListener(
        "snugboard-navigate",
        (event) => {
          event.stopPropagation();
          did.push("open");
        },
        true,
      );
      document.addEventListener("demo-call", () => did.push("call"), true);
    });
    const did = () => page.evaluate(() => (window as unknown as { did: string[] }).did.splice(0));
    const kitchen = home(page).locator('snugboard-small-tile[area-id="keuken"]');
    for (const [state, word] of [
      ["binary_sensor.keukenraam", "Open"],
      ["binary_sensor.rookmelder_keuken", "Alarm"],
    ] as const)
      for (const textScale of [0.85, 1, 1.2, 1.5, 2]) {
        await change(page, { look: { textScale }, states: { [state]: "on" } });
        await expect(kitchen.locator(".meta")).toContainText(word);
        // Something changed its place: for a moment the rooms take no press.
        await page.waitForTimeout(100);
        await expect
          .poll(() =>
            page.locator(".floors").evaluate((el) => (el as HTMLElement).style.pointerEvents),
          )
          .toBe("");
        await kitchen.evaluate((tile) => tile.scrollIntoView({ block: "center" }));
        const [all, lamp, ...words] = await kitchen.evaluate((tile) =>
          [".tile", ".lamp", ".meta", ".name", ".temp"].map((selector) => {
            const found = tile.shadowRoot?.querySelector(selector);
            if (!found) throw new Error(`no ${selector}`);
            const { left, top, right, bottom } = found.getBoundingClientRect();
            return { left, top, right, bottom };
          }),
        );
        if (!all || !lamp) throw new Error("no tile");
        const what = `${word}, text ${textScale}`;
        let presses = 0;
        for (const { left, top, right, bottom } of words) {
          expect(right, what).toBeLessThanOrEqual(all.right);
          expect(bottom, what).toBeLessThanOrEqual(all.bottom);
          for (const y of [top + 0.5, (top + bottom) / 2, bottom - 0.5])
            for (const x of [left + 1, (left + right) / 2, right - 1]) {
              await page.mouse.click(x, y);
              presses += 1;
            }
        }
        const opened: string[] = [];
        await expect.poll(async () => opened.push(...(await did())), what).toBe(presses);
        expect(new Set(opened), what).toEqual(new Set(["open"]));
        expect(lamp.right - lamp.left, what).toBeGreaterThanOrEqual(43.9);
        expect(lamp.bottom - lamp.top, what).toBeGreaterThanOrEqual(43.9);
        await page.mouse.click((lamp.left + lamp.right) / 2, (lamp.top + lamp.bottom) / 2);
        await expect.poll(async () => (await did()).includes("call"), what).toBe(true);
        await expect(kitchen.locator("button.lamp")).toHaveAttribute("aria-busy", "false");
      }
  });

test("when room is short the controls give way first, and then Now", async ({ page }) => {
  await withoutBar(page);
  await openFamily(page, 390, 1700);
  await expect(folded(page, "controls")).toHaveCount(0);
  await expect(folded(page, "now")).toHaveCount(0);
  const counts: [number, number][] = [];
  for (const height of [1400, 1200, 1000, 840, 700, 560]) {
    await page.setViewportSize({ width: 390, height });
    await page.waitForTimeout(150);
    counts.push([await shown(page, "controls").count(), await shown(page, "now").count()]);
    const now = counts[counts.length - 1]?.[1] as number;
    // Two at a time, and never less than two.
    expect([2, 4, 6, 7]).toContain(now);
  }
  for (const [at, [controls, now]] of counts.entries()) {
    const [more, longer] = counts[at - 1] ?? [4, 7];
    expect(controls).toBeLessThanOrEqual(more);
    expect(now).toBeLessThanOrEqual(longer);
    if (controls > 0) expect(now).toBe(7);
  }
  expect(counts[counts.length - 1]).toEqual([0, 2]);
  // The rooms never give way.
  await expect(tiles(page).filter({ visible: true })).toHaveCount(7);
  await expect(fold(page, "now")).toContainText("Nog 5");
  await expect(fold(page, "controls")).toContainText("Nog 4");
  await expect(fold(page, "now")).toHaveAttribute("aria-controls", "now-things");
  await expect(fold(page, "now")).toHaveAttribute("aria-expanded", "false");
});

test("what a person chose wins over the measuring, and stays on this device", async ({ page }) => {
  await openFamily(page, 390, 700);
  await expect(fold(page, "controls")).toHaveAttribute("aria-expanded", "false");
  await fold(page, "controls").press("Enter");
  await expect(fold(page, "controls")).toBeFocused();
  await expect(fold(page, "controls")).toContainText("Minder");
  await expect(shown(page, "controls")).toHaveCount(4);
  await page.reload();
  await expect(shown(page, "controls")).toHaveCount(4);
  // Also the other way round, on a screen with room for everything.
  await fold(page, "controls").click();
  await page.setViewportSize({ width: 1280, height: 1000 });
  await expect(home(page).getByRole("tablist")).toHaveCount(0);
  await expect(shown(page, "controls")).toHaveCount(0);
  await expect(fold(page, "controls")).toHaveAttribute("aria-expanded", "false");
  await expect(folded(page, "now")).toHaveCount(0);
  // Anything else in the place of the choice is no choice.
  await page.evaluate(() =>
    localStorage.setItem("snugboard.folds", '{"controls":"<img>","now":5}'),
  );
  await page.reload();
  await expect(shown(page, "controls")).toHaveCount(4);
});

for (const moment of ["before the cards come", "just after the last card"])
  test(`a warning shows at once, also ${moment}`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 560 });
    let free = () => {};
    const held = new Promise<void>((resolve) => {
      free = resolve;
    });
    await page.route(/chunk-/, async (route) => {
      const text = await (await route.fetch()).text();
      if (/define\("snugboard-(climate|media|entry)-card"/.test(text)) await held;
      await route.fulfill({ body: text, contentType: "text/javascript" });
    });
    await page.goto(FAMILY);
    await expect(home(page).locator(".wait.climate")).toBeAttached();
    await expect(shown(page, "controls")).toHaveCount(0);
    if (moment !== "before the cards come") {
      free();
      await expect(home(page).locator("snugboard-entry-card")).toBeAttached();
      await expect(home(page).locator(".wait")).toHaveCount(0);
    }
    await change(page, {
      states: { "cover.garagedeur": "open", "vacuum.stofzuiger": "error" },
    });
    // Two frames, and not the second and a half in which the list stays still.
    await page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
    );
    expect(await shown(page, "controls").allTextContents()).toHaveLength(1);
    await expect(shown(page, "now").first()).toContainText("Stofzuiger", { timeout: 1 });
    await expect(shown(page, "now").nth(1)).toContainText("Garagedeur", { timeout: 1 });
    free();
    await expect(shown(page, "controls").locator("snugboard-entry-card")).toBeVisible();
    await page.waitForTimeout(1700);
    await expect(shown(page, "controls")).toHaveCount(1);
  });

test("a garage door that is open and every warning stay when a list is folded", async ({
  page,
}) => {
  await openFamily(page, 390, 560);
  await expect(shown(page, "controls")).toHaveCount(0);
  await expect(shown(page, "now")).toHaveCount(2);
  await change(page, {
    states: { "cover.garagedeur": "open", "vacuum.stofzuiger": "error" },
  });
  await expect(shown(page, "controls")).toContainText("Garagedeur");
  await expect(shown(page, "controls")).toHaveCount(1);
  await expect(fold(page, "controls")).toContainText("Nog 3");
  // In Now they come first, with a sign and not only a colour.
  await expect(shown(page, "now")).toContainText(["Stofzuiger", "Garagedeur"]);
  await expect(shown(page, "now").locator("[data-warns] svg")).toHaveCount(2);
  // Also for who folded it. The garage asks first.
  await fold(page, "controls").click();
  await fold(page, "controls").click();
  await expect(shown(page, "controls")).toHaveCount(1);
  await page.reload();
  await expect(shown(page, "now")).toHaveCount(2);
});

test("the garage door asks first, also from Home", async ({ page }) => {
  await openFamily(page, 1280, 1000);
  await home(page).getByRole("button", { name: "Openen: Garagedeur" }).click();
  await expect(page.locator("snugboard-deliberate-dialog dialog")).toBeVisible();
  await expect(home(page).locator("snugboard-entry-card")).toContainText("Dicht");
  await page.keyboard.press("Escape");
  await expect(home(page).getByRole("button", { name: "Openen: Garagedeur" })).toBeFocused();
});

test("nothing folds under the focus or a finger, and it does after that", async ({ page }) => {
  await openFamily(page, 390, 1700);
  await expect(folded(page, "now")).toHaveCount(0);
  const last = row(page, "stof");
  await last.focus();
  await page.setViewportSize({ width: 390, height: 560 });
  await page.waitForTimeout(300);
  await expect(last).toBeFocused();
  await expect(last).toBeVisible();
  await last.evaluate((el) => (el as HTMLElement).blur());
  await expect(last).toBeHidden();
  await expect(shown(page, "now")).toHaveCount(2);
});

test("when everything is there nothing is drawn or measured again", async ({ page }) => {
  await openFamily(page, 390, 700);
  await page.waitForTimeout(1500);
  const changes = await home(page).evaluate(async (el) => {
    let count = 0;
    const watch = new MutationObserver((all) => {
      count += all.length;
    });
    watch.observe(el.shadowRoot as ShadowRoot, {
      attributes: true,
      childList: true,
      subtree: true,
    });
    await new Promise((resolve) => setTimeout(resolve, 1000));
    return count;
  });
  // The clock of the demo stands still or goes on by a minute.
  expect(changes).toBeLessThan(5);
});

test("all lamps off leaves a lamp that asks first as it is", async ({ page }) => {
  await openFamily(page, 1280, 1000);
  const line = shown(page, "controls").last();
  await expect(line).toContainText("6 aan");
  await line.getByRole("button").click();
  await expect(line).toContainText("Alles uit");
  await expect(line.getByRole("button")).toHaveAttribute("aria-disabled", "true");
  await expect(tiles(page).first().locator(".lamp")).not.toHaveAttribute("data-lit", "");
  // Until we know which lamps ask first, none is switched.
  await page.reload();
  await expect(line).toContainText("6 aan");
  await change(page, { safety: null });
  await expect(line.getByRole("button")).toHaveAttribute("aria-disabled", "true");
});

test("all lamps off sends nothing to a lamp that somebody put on the list", async ({ page }) => {
  await openFamily(page, 1280, 1000);
  const line = shown(page, "controls").last();
  await expect(line).toContainText("6 aan");
  const asks = await page.locator("snugboard-demo-root").evaluate((root) => {
    type Home = {
      settings: { safety: object };
      entities: Map<string, { state: { value: string } }>;
    };
    type Source = { call(action: { entityId: string }): Promise<void> };
    const shell = root as unknown as { home: Home };
    const arrange = root.shadowRoot?.querySelector("snugboard-arrange");
    const { source } = (arrange as unknown as { input: { source: Source } }).input;
    const sent: string[] = [];
    Object.assign(window, { sent });
    const call = source.call.bind(source);
    source.call = (action) => {
      sent.push(action.entityId);
      return call(action);
    };
    const { home } = shell;
    const lamp = Array.from(home.entities)
      .filter(([id, { state }]) => id.startsWith("light.") && state.value === "on")
      .map(([id]) => id)[0] as string;
    const safety = { ...home.settings.safety, deliberate: new Set([lamp]) };
    shell.home = { ...home, settings: { ...home.settings, safety } };
    return lamp;
  });
  await line.getByRole("button").click();
  const sent = () => page.evaluate(() => (window as never as { sent: string[] }).sent);
  await expect.poll(async () => (await sent()).length).toBe(5);
  await page.waitForTimeout(300);
  expect(await sent()).toHaveLength(5);
  expect(await sent()).not.toContain(asks);
  await expect(page.locator("snugboard-deliberate-dialog dialog")).toBeHidden();
});

test("only what opens something is a button, and the history opens from Home", async ({ page }) => {
  await page.setViewportSize({ width: 820, height: 1180 });
  await page.goto(address("modules"));
  await expect(home(page).getByRole("list", { name: "Now" }).getByRole("listitem")).toHaveCount(5);
  await expect(home(page).locator("div.thing[data-key]")).toContainText(["Washing machine"]);
  await expect(home(page).locator(".unknown")).toHaveText("Not known now: Dishwasher");
  await row(page, "warm").focus();
  await page.keyboard.press("Enter");
  const dialog = page.locator("snugboard-history-dialog dialog");
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(row(page, "warm")).toBeFocused();
});

test("without Now, controls or a greeting there is no empty place", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const now = { on: true, lamps: true };
  const nothing = { on: true, rows: { a: { entity: "light.none", is: ["x"] } } };
  for (const [modules, left, right] of [
    [{ greeting: { on: true } }, 32, 1248],
    [{ greeting: { on: true }, now: { on: true } }, 32, 1248],
    [{ greeting: { on: true }, now }, 324, 1248],
    [{ now }, 324, 1248],
    [{ controls: { on: true, lamps: true } }, 32, 926],
    [{ controls: { on: true, items: ["climate.gone", "light.x", "lock.front_door"] } }, 32, 1248],
    [{ greeting: { on: true }, now: nothing }, 324, 1248],
  ] as const) {
    await page.goto(address("modules"));
    await expect(row(page, "music2")).toBeVisible();
    await change(page, { modules });
    await expect
      .poll(async () => {
        const rooms = await box(page, ".rooms");
        return [rooms.x, rooms.right];
      }, JSON.stringify(modules))
      .toEqual([left, right]);
  }
});

test("an alarm stands on top over the whole width, and a calm line in the column of the clock", async ({
  page,
}) => {
  await openFamily(page, 1280, 800);
  await change(page, { states: { "binary_sensor.keukenraam": "on" } });
  await expect(page.locator(".strip")).toBeVisible();
  const calm = await box(page, ".strip");
  expect(calm.y).toBeGreaterThan((await box(page, ".clock")).bottom);
  expect(calm.right).toBeLessThan((await box(page, ".floors")).x);
  await change(page, { states: { "binary_sensor.rookmelder": "on" } });
  await expect(page.locator('.strip[data-state="alarm"]')).toBeVisible();
  const alarm = await box(page, ".strip");
  expect(alarm.bottom).toBeLessThan((await box(page, ".clock")).y);
  expect(alarm.right).toBe(1248);
});

for (const width of [320, 360, 390])
  for (const menu of [false, true])
    test(`no word of the greeting breaks at ${width} px, menu ${menu}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await page.goto(FAMILY);
      const hello = home(page).locator(".hello .title");
      await expect(hello).toHaveText("Goedemorgen");
      // Wider than the fonts of Android and of an iPhone.
      await page
        .locator("snugboard-demo-root")
        .evaluate((root) => (root as HTMLElement).style.setProperty("--sb-font-family", "Arial"));
      for (const textScale of [0.85, 1, 1.15, 1.5, 2]) {
        await change(page, { look: { textScale }, menu });
        await expect(page.locator(".round.menu")).toHaveCount(menu ? 1 : 0);
        await page.evaluate(() => new Promise((next) => requestAnimationFrame(next)));
        const wide = await hello.evaluate((el) => {
          const range = document.createRange();
          range.selectNodeContents(el);
          return [range.getClientRects().length, el.scrollWidth - el.clientWidth];
        });
        expect(wide, `text ${textScale}`).toEqual([1, 0]);
        expect(await overflow(page), `text ${textScale}`).toBeLessThanOrEqual(0);
      }
    });

test("on old data nothing is said to go on, and nothing can be pressed", async ({ page }) => {
  await openFamily(page, 1280, 1000);
  await change(page, { stale: true });
  await expect(home(page)).toContainText("Oude gegevens: wat er nu gebeurt is niet bekend.");
  await expect(rows(page)).toHaveCount(0);
  await expect(home(page).locator(".moment")).toContainText("Weer niet bekend");
  await expect(home(page).getByRole("button", { name: "Uitzetten: Alle lampen" })).toHaveAttribute(
    "aria-disabled",
    "true",
  );
  await expect(home(page).getByRole("button", { name: "Openen: Garagedeur" })).toHaveAttribute(
    "aria-disabled",
    "true",
  );
});

/** Where the parts stood since the page opened, and how much of the lists showed. */
const watchParts = (page: Page) =>
  page.addInitScript(() => {
    const seen: string[] = [];
    (window as never as { seen: string[] }).seen = seen;
    const look = () => {
      const root = document
        .querySelector("snugboard-demo-root")
        ?.shadowRoot?.querySelector("snugboard-arrange")?.shadowRoot;
      const at = (selector: string) =>
        Math.round(root?.querySelector(selector)?.getBoundingClientRect().top ?? -1);
      // After the browser painted: what is drawn and measured in one frame nobody sees.
      setTimeout(() => {
        if (root?.querySelector("#now-things"))
          seen.push(
            [
              at(".floors"),
              at("#now-things"),
              at("#controls"),
              root.querySelectorAll("#now-things > :not([hidden])").length,
              root.querySelectorAll("#controls-things > :not([hidden])").length,
            ].join(),
          );
      });
      requestAnimationFrame(look);
    };
    look();
  });
for (const [width, height] of [
  [390, 844],
  [820, 1180],
  [1280, 800],
] as const)
  test(`nothing jumps while the page loads, ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await watchParts(page);
    // The cards of the controls come late.
    await page.route(/chunk-/, async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 150));
      await route.continue();
    });
    await page.goto(FAMILY);
    await expect(home(page).locator("snugboard-climate-card")).toHaveCount(1);
    await page.waitForTimeout(800);
    const seen = await page.evaluate(() => (window as never as { seen: string[] }).seen);
    expect(Array.from(new Set(seen))).toHaveLength(1);
  });

// Too low for all of it: what folds is decided before the cards come, and they change nothing. The second time the
// page knows how high they were.
for (const height of [700, 660, 620, 580, 540])
  test(`nothing comes or goes while the page loads, 1280 by ${height}`, async ({ page }) => {
    await withoutBar(page);
    await page.setViewportSize({ width: 1280, height });
    await watchParts(page);
    await page.route(/chunk-/, async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 150));
      await route.continue();
    });
    // The picture of the song comes late, and not at all.
    await page.route(/cover/, async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 300));
      await route.abort();
    });
    for (const time of ["first", "second"]) {
      await page.goto(FAMILY);
      await expect(home(page).locator("snugboard-climate-card")).toHaveCount(1);
      await page.waitForTimeout(800);
      const seen = await page.evaluate(() => (window as never as { seen: string[] }).seen);
      // The bar of the demo goes away in the first frames: only the numbers of things count here.
      const counts = seen.map((one) => one.split(",").slice(3).join());
      expect(Array.from(new Set(counts)), `the ${time} time`).toHaveLength(1);
    }
  });

// Within the moment in which nothing comes or goes, the screen becomes another one and then the first one again.
for (const [first, other, during] of [
  [[768, 1024], [1024, 768], 40],
  [[390, 900], [390, 844], 400],
  [[1024, 600], [1024, 768], 300],
  [[1280, 800], [800, 1280], 500],
] as const)
  test(`a screen that comes back shows what it showed, ${first.join(" by ")}`, async ({ page }) => {
    await withoutBar(page);
    await openFamily(page, first[0], first[1]);
    const counts = async () => [
      await shown(page, "now").count(),
      await shown(page, "controls").count(),
      await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight),
    ];
    const before = await counts();
    await page.setViewportSize({ width: other[0], height: other[1] });
    await page.waitForTimeout(during);
    await page.setViewportSize({ width: first[0], height: first[1] });
    await expect.poll(counts).toEqual(before);
    // Also when the page is calm again.
    await page.waitForTimeout(1800);
    expect(await counts()).toEqual(before);
  });

test("a list that changes its height moves the rooms, and a press then opens none", async ({
  page,
}) => {
  await openFamily(page, 390, 1700);
  const press = () =>
    page.locator(".floors").evaluate((el) => (el as HTMLElement).style.pointerEvents);
  await expect.poll(press).toBe("");
  await change(page, { states: { "sensor.wasmachine": "uit", "sensor.vaatwasser": "uit" } });
  await expect.poll(press, { intervals: [20] }).toBe("none");
  await expect.poll(press).toBe("");
});

test("without the file Home has its title and its rooms, and says so", async ({ page }) => {
  let file = "";
  page.on("response", async (response) => {
    if (!response.url().endsWith(".js")) return;
    const text = await response.text().catch(() => "");
    if (text.includes('define("snugboard-arrange"')) file = response.url();
  });
  await page.goto(address("modules"));
  await expect.poll(() => file).not.toBe("");
  await page.route(file, (route) => route.abort());
  await page.goto(address("modules"));
  await expect(page.locator(".floors snugboard-room-tile").first()).toBeVisible();
  await expect(title(page)).toHaveText("Home");
  await expect(page.locator(".strip")).toBeVisible();
  await expect(page.locator(".no-rooms")).toBeVisible();
  await expect(page.locator(".round.gear")).toBeVisible();
});

for (const house of ["hostile", "empty", "huge"])
  for (const width of [390, 1280])
    test(`Home in the house "${house}" at ${width} px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      page.on("dialog", () => errors.push("a dialog"));
      await page.goto(`/demo.html?house=${house}&settings=modules&lang=en`);
      await expect(home(page).locator(".clock")).toBeVisible();
      await expect(home(page).locator(".failed")).toHaveCount(0);
      expect(await overflow(page)).toBeLessThanOrEqual(0);
      expect(errors).toEqual([]);
    });

test("two rooms beside each other on a phone, and one when a word does not fit", async ({
  page,
}) => {
  const lefts = () =>
    page
      .locator("snugboard-room-tile")
      .evaluateAll((all) => new Set(all.map((tile) => tile.getBoundingClientRect().left)).size);
  for (const [width, house, columns] of [
    [390, "default", 2],
    [360, "default", 2],
    [320, "default", 1],
    [390, "hostile", 1],
  ] as const) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto(`/demo.html?house=${house}&lang=en`);
    await expect(page.locator(".floors snugboard-room-tile").first()).toBeVisible();
    expect(await lefts()).toBe(columns);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/demo.html?house=default&lang=en");
  await expect(page.locator(".floors")).toBeVisible();
  await doubleText(page, "snugboard-demo-root");
  await expect.poll(lefts).toBe(1);
});

test("a person chooses the sign of a row", async ({ page }) => {
  const drawn = (key: string) => row(page, key).locator(".sign path").getAttribute("d");
  await page.goto(address("modules"));
  await expect(row(page, "music2")).toBeVisible();
  const note = await drawn("music2");
  await openExtras(page, "modules");
  await page.locator("snugboard-edit-bar .switch").click();
  await part(page, "now").locator(".part").first().click();
  await part(page, "row music2").locator(".part").click();
  await expect(part(page, "row music2").getByRole("radio", { name: "By itself" })).toBeChecked();
  await part(page, "row music2").getByRole("radio", { name: "Television" }).check();
  await done(page);
  expect(await drawn("music2")).not.toBe(note);
});

test("a person turns Now on, chooses something and says when it shows", async ({ page }) => {
  await openExtras(page);
  await expect(page.locator(".page-title")).toHaveText("Extras");
  await expect(extras(page)).toContainText("Nothing to show yet.");
  await part(page, "now").locator(".part").first().click();
  await extras(page).getByRole("switch", { name: "Show on Home" }).check();
  await extras(page).getByRole("searchbox").fill("washer");
  await extras(page)
    .getByRole("switch", { name: /Washer program/ })
    .check();
  await expect(page.locator("snugboard-edit-bar")).toContainText("Washer program is in the list.");
  const mine = part(page, "row select.washer_program");
  await mine.locator(".part").click();
  await expect(mine).toContainText("Nothing is chosen yet, so it never shows.");
  await axe(page);
  await mine.getByRole("switch", { name: /^eco/i }).check();
  await expect(mine).not.toContainText("it never shows");
  await mine.getByRole("textbox", { name: "Its name in the list" }).fill("Washing machine");
  await page.keyboard.press("Tab");
  // The example shows it before anything is kept.
  await expect(extras(page).locator("snugboard-arrange [data-key]")).toContainText(
    "Washing machine",
  );
  await expect(extras(page).locator("snugboard-arrange button[data-key]")).toHaveCount(0);
  await axe(page);
  await done(page);
  await expect(rows(page)).toContainText("Washing machine");
  await expect(page.locator(".round.gear")).toBeFocused();
});

test("Extras shows a state as it is, and says when a typed one will not match", async ({
  page,
}) => {
  await openExtras(page, "modules");
  await page.locator("snugboard-edit-bar .switch").click();
  await part(page, "now").locator(".part").first().click();
  const robot = part(page, "row robot");
  await robot.locator(".part").click();
  await robot.getByRole("radio", { name: "While its state is one of these" }).check();
  await expect(robot.getByRole("switch", { name: "returning", exact: true })).toBeVisible();
  const type = async (state: string) => {
    await robot.getByRole("textbox", { name: /Another state/ }).fill(state);
    await robot.getByRole("button", { name: "Add this state" }).click();
  };
  // Only capitals differ: the known one is offered, and nothing is stored before the choice.
  await type("Returning");
  await expect(robot).toContainText("Home Assistant writes “returning”.");
  await expect(robot.getByRole("switch", { name: "Returning", exact: true })).toHaveCount(0);
  await axe(page);
  await robot.getByRole("button", { name: "Use “returning”" }).click();
  await expect(robot.getByRole("switch", { name: "returning", exact: true })).toBeChecked();
  await expect(robot.locator(".odd")).toHaveCount(0);
  // Not known at all: it can be used, and it says what it needs.
  await type("Dancing");
  await expect(robot.getByRole("switch", { name: "Dancing", exact: true })).toBeChecked();
  await expect(robot.locator(".odd")).toContainText(
    "“Dancing” only counts when Home Assistant writes it exactly like that. Now it says “",
  );
  await axe(page);
});

test("a person hides a row of the house, and cannot hide one that always shows", async ({
  page,
}) => {
  await openExtras(page, "modules");
  await page.locator("snugboard-edit-bar .switch").click();
  await part(page, "now").locator(".part").first().click();
  await part(page, "row music2").locator(".part").click();
  await part(page, "row music2")
    .getByRole("switch", { name: /Always show it/ })
    .check();
  await done(page);

  await page.locator(".round.gear").click();
  await page.locator("snugboard-edit-look .modules").click();
  await part(page, "now").locator(".part").first().click();
  await part(page, "row music2").locator(".part").click();
  await expect(part(page, "row music2")).toContainText("An administrator chose");
  await expect(part(page, "row music2").getByRole("switch")).toHaveCount(0);
  await part(page, "row heating").locator(".part").click();
  await part(page, "row heating").getByRole("switch", { name: "Hide it for me" }).check();
  await done(page);
  await expect(row(page, "music2")).toBeVisible();
  await expect(row(page, "heating")).toHaveCount(0);
});

test("the page Extras on a phone in Dutch", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openExtras(page, "modules", "&theme=pastel");
  await page.goto("/demo.html?house=default&settings=modules&lang=nl&theme=pastel");
  await page.locator(".round.gear").click();
  await page.locator("snugboard-edit-look .modules").click();
  await expect(page.locator(".page-title")).toHaveText("Extra's");
  for (const name of ["greeting", "now", "controls"])
    await part(page, name).locator(".part").first().click();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ),
  ).toBeLessThanOrEqual(0);
  await axe(page);
});
