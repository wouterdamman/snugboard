// The settings on the pages (docs/contracts/2.1-settings.md, section 6): the order and the hidden
// rooms, first in the demo and then in the real panel with a stand-in for Home Assistant.
import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { openDemo, problems } from "../demo-page.ts";
import { expect, test } from "../fixtures.ts";

const rooms = (page: Page) =>
  page
    .locator("snugboard-room-tile")
    .evaluateAll((tiles) => tiles.map((tile) => tile.getAttribute("area-id")));
const title = (page: Page) => page.locator(".page-title");
const nav = (page: Page, name: string) => page.locator(`.nav-item[data-page="${name}"]`);

const AS_IT_WAS = [
  "living-room",
  "kitchen",
  "hall",
  "bedroom-1",
  "bedroom-2",
  "bathroom",
  "garden",
  "garage",
];

test("without settings the rooms are in the order of Home Assistant", async ({ page }) => {
  await openDemo(page, "?house=default");
  await expect.poll(() => rooms(page)).toEqual(AS_IT_WAS);
});

test("a new order and a hidden room show on every page, and stay while a person goes around", async ({
  page,
}) => {
  const seen = await openDemo(page, "?house=default&settings=example");
  await expect
    .poll(() => rooms(page))
    .toEqual(["hall", "kitchen", "living-room", "bathroom", "bedroom-2", "bedroom-1", "garage"]);
  // The floor of the hidden room has no other rooms, so its heading is gone too.
  await expect(page.locator(".floors h2")).toHaveText([
    "Ground floor",
    "First floor",
    "Other rooms",
  ]);
  await nav(page, "lamps").click();
  await expect(title(page)).toHaveText("Lamps");
  const names = page.locator("snugboard-kind-page h3 span[dir]");
  await expect(names.first()).toHaveText("Hall");
  await expect(names.filter({ hasText: "Garden" })).toHaveCount(0);
  await expect(page).toHaveURL(/settings=example/);
  await page.goBack();
  await expect(title(page)).toHaveText("Home");
  expect((await rooms(page))[0]).toBe("hall");
  expect(await problems(page, seen, false)).toEqual([]);
});

test("a hidden room keeps its own address, and security stays as it is", async ({ page }) => {
  const count = async (search: string) => {
    await openDemo(page, `?house=default&page=security${search}`);
    await expect(page.locator("snugboard-security-page snugboard-card").first()).toBeVisible();
    // Cards further down come in idle moments.
    await expect(page.locator("snugboard-lazy-cell[aria-busy]")).toHaveCount(0);
    return page.locator("snugboard-security-page snugboard-card").count();
  };
  const before = await count("");
  expect(before).toBeGreaterThan(0);
  expect(await count("&settings=hidden")).toBe(before);
  await openDemo(page, "?house=default&settings=hidden&room=garden");
  await expect(title(page)).toHaveText("Garden");
});

for (const [lang, words] of [
  ["en", "Every room is hidden."],
  ["nl", "Alle kamers zijn verborgen."],
] as const) {
  test(`when every room is hidden the home says so (${lang})`, async ({ page }) => {
    await openDemo(page, `?house=default&settings=hidden&lang=${lang}`);
    await expect(page.locator(".no-rooms")).toHaveText([words]);
    expect(await rooms(page)).toEqual([]);
    const results = await new AxeBuilder({ page }).analyze();
    expect(results.violations.map((violation) => violation.id)).toEqual([]);
  });
}

test.describe("the real panel", () => {
  /** Home Assistant sets everything before it puts the panel on the page (ha-panel-custom.ts). */
  const STAND_IN = `
    window.asked = [];
    window.extra = {};
    window.answers = [];
    const areas = {};
    for (const id of ["a", "b", "c"]) areas[id] = { area_id: id, name: "Room " + id };
    const hass = {
      connected: true, language: "en", user: { id: "person-1" }, states: {}, entities: {}, devices: {}, areas, floors: {},
      callWS: (message) => {
        if (message.type !== "snugboard/settings/get") return Promise.resolve();
        window.asked.push(message);
        return new Promise((resolve) => window.answers.push(resolve));
      },
    };
    window.open = (first) => {
      const panel = document.createElement("snugboard-panel");
      panel.hass = hass;
      panel.route = { prefix: "/snugboard", path: "" };
      panel.panel = { config: { first } };
      document.querySelector("snugboard-panel").replaceWith(panel);
    };
    window.answer = (house, user) => window.answers.pop()({
      version: 5, revisions: { house: window.answers.length + 1, user: 0, safety: 0 },
      house, user, safety: {}, may_save_house: true, problem: null, ...window.extra,
    });
  `;
  type StandIn = {
    asked: unknown[];
    open(first: unknown): void;
    answer(house: unknown, user: unknown): void;
  };

  async function openPanel(page: Page, first: unknown): Promise<string[]> {
    const failed: string[] = [];
    page.on("pageerror", (error) => failed.push(error.message));
    await page.goto("/");
    await page.waitForFunction(() => customElements.get("snugboard-panel") !== undefined);
    await page.addScriptTag({ content: STAND_IN });
    await page.evaluate((value) => (window as never as StandIn).open(value), first);
    return failed;
  }
  const answer = (page: Page, house: unknown, user: unknown = {}) =>
    page.evaluate(([h, u]) => (window as never as StandIn).answer(h, u), [house, user]);

  test("the first draw has the order of the house, the answer brings the layer of the user", async ({
    page,
  }) => {
    const failed = await openPanel(page, { rooms_order: ["c"], rooms: { b: { hidden: true } } });
    // Nothing has answered yet: the first tiles do not wait.
    await expect.poll(() => rooms(page)).toEqual(["c", "a"]);
    await answer(
      page,
      { rooms_order: ["c"], rooms: { b: { hidden: true } } },
      { rooms_order: ["a"] },
    );
    await expect.poll(() => rooms(page)).toEqual(["a", "c"]);
    // Seen again after another app: it asks, says what it knows, and follows.
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await expect
      .poll(() => page.evaluate(() => (window as never as StandIn).asked))
      .toEqual([
        { type: "snugboard/settings/get" },
        { type: "snugboard/settings/get", known: { house: 1, user: 0, safety: 0 } },
      ]);
    await answer(page, {}, {});
    await expect.poll(() => rooms(page)).toEqual(["a", "b", "c"]);
    expect(failed).toEqual([]);
  });

  for (const [who, extra, house, user, words] of [
    ["an administrator of a new house", {}, {}, {}, /first about you, then about the house/],
    ["somebody else in it", { may_save_house: false }, {}, {}, /Two short questions about you/],
    ["a new person", {}, { setup_done: true }, {}, /Two short questions about you/],
    [
      "an administrator who is done alone",
      {},
      {},
      { setup_done: true },
      /questions about the house/,
    ],
    ["nobody when all is done", {}, { setup_done: true }, { setup_done: true }, null],
    ["nobody when nothing can be saved", { problem: "newer" }, {}, {}, null],
  ] as const)
    test(`the questions of the setup are offered to ${who}`, async ({ page }) => {
      const failed = await openPanel(page, undefined);
      await expect.poll(() => rooms(page)).toEqual(["a", "b", "c"]);
      const invite = page.locator("snugboard-invite");
      // Before the answer nobody knows.
      await expect(invite).toHaveCount(0);
      await page.evaluate((more) => Object.assign(window, { extra: more }), extra);
      await answer(page, { ...house, rooms_order: ["c"] }, user);
      await expect.poll(() => rooms(page)).toEqual(["c", "a", "b"]);
      if (words === null) await expect(invite).toHaveCount(0);
      else await expect(invite).toContainText(words);
      expect(failed).toEqual([]);
    });

  test("the language of the house is there in the first draw, and a person has their own", async ({
    page,
  }) => {
    const failed = await openPanel(page, { language: "nl" });
    await expect(title(page)).toHaveText("Thuis");
    await answer(page, { language: "nl" }, { language: "en" });
    await expect(title(page)).toHaveText("Home");
    await openPanel(page, { language: "nl" });
    await expect(title(page)).toHaveText("Home");
    expect(failed).toEqual([]);
  });

  test("the first draw has the colours of the house, before any answer", async ({ page }) => {
    const failed = await openPanel(page, { theme: "white", accent: "#2563c9", text_scale: 120 });
    // What every frame showed, from the first one with a tile.
    const seen = await page.evaluate(async () => {
      const found = new Set<string>();
      const start = performance.now();
      while (performance.now() - start < 300) {
        await new Promise((go) => requestAnimationFrame(go));
        const panel = document.querySelector("snugboard-panel") as HTMLElement;
        if (panel.shadowRoot?.querySelector("snugboard-room-tile"))
          found.add(
            `${panel.dataset.theme} ${panel.style.getPropertyValue("--sb-accent")} ${panel.style.getPropertyValue("--sb-scale")}`,
          );
      }
      return [...found];
    });
    expect(seen).toEqual(["white rgb(37,99,201) 1.2"]);
    // The layer of the person comes with the answer.
    await answer(page, { theme: "white" }, { theme: "grey" });
    await expect(page.locator("snugboard-panel")).toHaveAttribute("data-theme", "grey");
    expect(failed).toEqual([]);
  });

  /** What every frame showed in the first moments, from the first one with a tile. */
  const frames = (page: Page) =>
    page.evaluate(async () => {
      const found = new Set<string>();
      const start = performance.now();
      while (performance.now() - start < 300) {
        await new Promise((go) => requestAnimationFrame(go));
        const panel = document.querySelector("snugboard-panel") as HTMLElement;
        if (panel.shadowRoot?.querySelector("snugboard-room-tile"))
          found.add(`${panel.dataset.theme} ${panel.style.getPropertyValue("--sb-scale")}`);
      }
      return [...found];
    });
  const kept = (page: Page) => page.evaluate(() => localStorage.getItem("snugboard.look"));

  test("the next time the first draw has the look of the person, before any answer (0039)", async ({
    page,
  }) => {
    await openPanel(page, { theme: "white" });
    const own = {
      theme: "grey",
      text_scale: 150,
      rooms_order: ["c"],
      rooms: { a: { hidden: true } },
    };
    await answer(page, { theme: "white" }, own);
    await expect(page.locator("snugboard-panel")).toHaveAttribute("data-theme", "grey");
    // Only the look, and nothing about rooms.
    expect(JSON.parse(JSON.parse((await kept(page)) ?? "")[1])).toEqual({
      theme: "grey",
      text_scale: 150,
    });
    const failed = await openPanel(page, { theme: "white" });
    expect(await frames(page)).toEqual(["grey 1.5"]);
    await expect.poll(() => rooms(page)).toEqual(["a", "b", "c"]);
    // Start again: without a look of their own nothing stays on the device.
    await answer(page, { theme: "white" }, {});
    await expect(page.locator("snugboard-panel")).toHaveAttribute("data-theme", "white");
    expect(await kept(page)).toBeNull();
    expect(failed).toEqual([]);
  });

  test("the font of the person is there from the first draw too, without a file of another", async ({
    page,
  }) => {
    const fonts: string[] = [];
    page.on("request", (request) => {
      if (/\.woff2$/.test(request.url())) fonts.push(request.url());
    });
    const failed = await openPanel(page, { font: "../../x" });
    await answer(page, { font: "../../x" }, { font: "round" });
    const panel = page.locator("snugboard-panel");
    await expect(panel).toHaveAttribute("data-wishes", "round");
    await expect.poll(() => fonts.length).toBe(1);
    await openPanel(page, {});
    await expect(panel).toHaveAttribute("data-wishes", "round");
    await expect
      .poll(() => panel.evaluate((one) => one.style.getPropertyValue("--sb-font-family")))
      .toContain("Snugboard round");
    expect(new Set(fonts).size).toBe(1);
    expect(failed).toEqual([]);
  });

  for (const [name, text] of [
    ["of somebody else", JSON.stringify(["person-2", '{"theme":"grey"}'])],
    ["not JSON", "<img src=x onerror=alert(1)>"],
    [
      "with rooms",
      JSON.stringify(["person-1", '{"rooms":{"a":{"hidden":true}},"rooms_order":["c"]}']),
    ],
    [
      "with hostile values",
      JSON.stringify([
        "person-1",
        '{"theme":"x\\" onload=\\"alert(1)","accent":"red;background:url(x)","text_scale":"9e9","high_contrast":"yes"}',
      ]),
    ],
    ["of the wrong shape", '{"0":"person-1","1":{}}'],
  ] as const)
    test(`a remembered look ${name} is as if there was none`, async ({ page }) => {
      await page.addInitScript((value) => localStorage.setItem("snugboard.look", value), text);
      const failed = await openPanel(page, { theme: "white" });
      expect(await frames(page)).toEqual(["white 1"]);
      await expect.poll(() => rooms(page)).toEqual(["a", "b", "c"]);
      expect(failed).toEqual([]);
    });

  test("a browser that refuses storage shows the look of the house, and then the one of the person", async ({
    page,
  }) => {
    await page.addInitScript(() =>
      Object.defineProperty(window, "localStorage", {
        get() {
          throw new DOMException("no", "SecurityError");
        },
      }),
    );
    const failed = await openPanel(page, { theme: "white" });
    await answer(page, { theme: "white" }, { theme: "grey" });
    await expect(page.locator("snugboard-panel")).toHaveAttribute("data-theme", "grey");
    expect(failed).toEqual([]);
  });

  test("a hostile look is a home without one", async ({ page }) => {
    const failed = await openPanel(page, {
      theme: 'x" onload="alert(1)',
      accent: "red;background:url(//example.invalid)",
      text_scale: "9e9",
      high_contrast: "yes",
    });
    await expect.poll(() => rooms(page)).toEqual(["a", "b", "c"]);
    const panel = page.locator("snugboard-panel");
    await expect(panel).toHaveAttribute("data-theme", /^(black|white)$/);
    expect(await panel.getAttribute("style")).toBe("--sb-scale: 1;");
    expect(failed).toEqual([]);
  });

  for (const first of [undefined, null, "x", 7, [], { rooms: "x", rooms_order: { a: 1 } }]) {
    test(`a strange registration (${JSON.stringify(first)}) is a home without settings`, async ({
      page,
    }) => {
      const failed = await openPanel(page, first);
      await expect.poll(() => rooms(page)).toEqual(["a", "b", "c"]);
      expect(failed).toEqual([]);
    });
  }
});
