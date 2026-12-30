// The base of the edit mode (docs/contracts/2.3a-edit-base.md): first in the demo, with the simple
// buttons of `?edit=try`, then in the real panel with a stand-in for Home Assistant.
import AxeBuilder from "@axe-core/playwright";
import type { Locator, Page } from "@playwright/test";
import { openDemo, problems } from "../demo-page.ts";
import { expect, test } from "../fixtures.ts";

const rooms = (page: Page) =>
  page
    .locator("snugboard-room-tile")
    .evaluateAll((tiles) => tiles.map((tile) => tile.getAttribute("area-id")));
const bar = (page: Page) => page.locator("snugboard-edit-bar");
const cancel = (page: Page) => bar(page).locator(".cancel");
const main = (page: Page) => bar(page).locator(".main");
const status = (page: Page) => bar(page).getByRole("status");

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
/** The order turned around. The floors stay where they are. */
const TURNED = [
  "hall",
  "kitchen",
  "living-room",
  "bathroom",
  "bedroom-2",
  "bedroom-1",
  "garden",
  "garage",
];

async function edit(page: Page, search = "", start = ".start-user") {
  const seen = await openDemo(page, `?house=default&edit=try${search}`);
  await expect.poll(() => rooms(page)).toEqual(AS_IT_WAS);
  await page.locator(start).click();
  await expect(page.locator(".turn")).toBeVisible();
  return seen;
}

/** The text of the element that has the focus, through every shadow root. */
const focused = (page: Page) =>
  page.evaluate(() => {
    let at = document.activeElement;
    while (at?.shadowRoot?.activeElement) at = at.shadowRoot.activeElement;
    return at?.textContent?.trim();
  });

test("without the trial there is no way in, and the edit file is not downloaded", async ({
  page,
}) => {
  const files: string[] = [];
  page.on("response", async (response) => {
    if (response.url().endsWith(".js")) files.push(await response.text());
  });
  await openDemo(page, "?house=default");
  await expect.poll(() => rooms(page)).toEqual(AS_IT_WAS);
  await expect(bar(page)).toHaveCount(0);
  await page.waitForLoadState("networkidle");
  expect(files.length).toBeGreaterThan(3);
  expect(files.filter((text) => text.includes("just changed somewhere else"))).toEqual([]);
});

test("a change shows at once, and cancel takes it back", async ({ page }) => {
  const seen = await edit(page);
  await page.locator(".turn").click();
  await expect.poll(() => rooms(page)).toEqual(TURNED);
  await page.locator(".hide").click();
  await expect.poll(() => rooms(page)).toEqual(TURNED.slice(1));
  await cancel(page).click();
  await expect(bar(page)).toHaveCount(0);
  await expect.poll(() => rooms(page)).toEqual(AS_IT_WAS);
  await expect(page.locator('.nav-item[data-page="home"]')).toBeVisible();
  expect(await problems(page, seen, false)).toEqual([]);
});

test("done saves it, and the next time it starts from there", async ({ page }) => {
  await edit(page);
  await page.locator(".turn").click();
  await main(page).click();
  await expect(bar(page)).toHaveCount(0);
  expect(await rooms(page)).toEqual(TURNED);
  await page.locator(".start-user").click();
  await page.locator(".hide").click();
  await expect.poll(() => rooms(page)).toEqual(TURNED.slice(1));
  await cancel(page).click();
  await expect.poll(() => rooms(page)).toEqual(TURNED);
});

test("the bar always says for whom it is, also after a switch", async ({ page }) => {
  await edit(page);
  await expect(status(page)).toHaveText("You are changing your own dashboard.");
  await page.locator(".turn").click();
  await page.locator(".other").click();
  await expect(status(page)).toHaveText("You are changing the dashboard for everybody.");
  await expect.poll(() => rooms(page)).toEqual(TURNED);
  await main(page).click();
  await expect(bar(page)).toHaveCount(0);
  await expect.poll(() => rooms(page)).toEqual(TURNED);
});

test("somebody else was first: both changes are there, and the person looks before it is saved", async ({
  page,
}) => {
  await edit(page, "&saves=conflict", ".start-house");
  await page.locator(".hide").click();
  await main(page).click();
  await expect(status(page)).toContainText("just changed somewhere else");
  // The other person put the garage first. It is alone on its floor, so the order stays.
  expect(await rooms(page)).toEqual(AS_IT_WAS.slice(1));
  await main(page).click();
  await expect(bar(page)).toHaveCount(0);
  expect(await rooms(page)).toEqual(AS_IT_WAS.slice(1));
});

for (const [saves, words] of [
  ["fast", "too fast"],
  ["disk", "disk may be full"],
] as const) {
  test(`a save that goes wrong (${saves}) loses nothing`, async ({ page }) => {
    await edit(page, `&saves=${saves}`);
    await page.locator(".turn").click();
    await main(page).click();
    await expect(status(page)).toContainText(words);
    expect(await rooms(page)).toEqual(TURNED);
    await main(page).click();
    await expect(bar(page)).toHaveCount(0);
    expect(await rooms(page)).toEqual(TURNED);
  });
}

test("with the keyboard alone, and the focus goes on where the person was", async ({ page }) => {
  await edit(page);
  await page.locator(".turn").focus();
  await page.keyboard.press("Enter");
  await expect.poll(() => rooms(page)).toEqual(TURNED);
  await cancel(page).focus();
  await page.keyboard.press("Tab");
  expect(await focused(page)).toBe("Done");
  await page.keyboard.press("Enter");
  await expect(bar(page)).toHaveCount(0);
  // The button that started it is drawn again, so the title takes the focus.
  await expect.poll(() => focused(page)).toBe("Home");
});

for (const lang of ["en", "nl"]) {
  for (const theme of ["black", "white"]) {
    test(`the bar with a message has no accessibility problems (${lang}, ${theme})`, async ({
      page,
    }) => {
      await edit(page, `&saves=conflict&lang=${lang}&theme=${theme}`);
      await page.locator(".hide").click();
      await main(page).click();
      await expect(status(page).locator(".problem")).toBeVisible();
      const results = await new AxeBuilder({ page }).analyze();
      expect(results.violations.map((violation) => violation.id)).toEqual([]);
      const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      expect(wide).toBeLessThanOrEqual(0);
    });
  }
}

test.describe("the real panel", () => {
  /** Home Assistant with a settings store, as contract 2.1 describes it. */
  const STAND_IN = `
    window.sent = [];
    window.layers = { house: {}, user: {} };
    window.revisions = { house: 0, user: 0, safety: 0 };
    window.hold = null;
    window.lose = 0;
    window.mayHouse = true;
    window.version = 2;
    const areas = {};
    const states = {};
    const entities = {};
    for (const id of ["a", "b", "c"]) {
      areas[id] = { area_id: id, name: "Room " + id };
      const lamp = "light." + id;
      states[lamp] = { entity_id: lamp, state: "off", attributes: {}, last_changed: "2026-12-30T10:00:00Z", last_updated: "2026-12-30T10:00:00Z" };
      entities[lamp] = { entity_id: lamp, area_id: id, labels: [] };
    }
    window.called = [];
    window.hass = {
      connected: true, language: "en", states, entities, devices: {}, areas, floors: {},
      callService: (domain, service, data, target) => {
        window.called.push(target.entity_id);
        return Promise.resolve({});
      },
      callWS: async (message) => {
        if (!message.type.startsWith("snugboard/")) return;
        const name = message.type.split("/").pop();
        if (name === "get") return {
          version: window.version, revisions: { ...window.revisions }, ...window.layers, safety: {},
          may_save_house: window.mayHouse, problem: null,
        };
        window.sent.push(message);
        const layer = name.slice(5);
        if (message.base_revision !== window.revisions[layer]) throw { code: "conflict" };
        window.layers = { ...window.layers, [layer]: message.settings };
        window.revisions[layer] += 1;
        if (window.hold) await window.hold;
        return { version: 2, revision: window.revisions[layer], not_applied: [] };
      },
    };
    window.build = () => {
      const panel = document.createElement("snugboard-panel");
      panel.hass = window.hass;
      panel.route = { prefix: "/snugboard", path: "" };
      panel.panel = { config: {} };
      document.querySelector("snugboard-panel").replaceWith(panel);
      return panel;
    };
    window.panel = () => document.querySelector("snugboard-panel");
    window.build();
  `;
  type Panel = HTMLElement & {
    startEditing(layer: "house" | "user"): Promise<void>;
    editor: {
      phase: string;
      change(next: (settings: object) => object): void;
    } | null;
  };
  type StandIn = {
    sent: { type: string; settings: unknown; base_revision: number }[];
    called: string[];
    layers: { house: unknown; user: unknown };
    revisions: { house: number; user: number };
    hold: Promise<void> | null;
    mayHouse: boolean;
    version: number;
    build(): Panel;
    panel(): Panel;
  };

  async function openPanel(page: Page): Promise<string[]> {
    const failed: string[] = [];
    page.on("pageerror", (error) => failed.push(error.message));
    await page.goto("/");
    await page.waitForFunction(() => customElements.get("snugboard-panel") !== undefined);
    await page.addScriptTag({ content: STAND_IN });
    await expect.poll(() => rooms(page)).toEqual(["a", "b", "c"]);
    return failed;
  }
  const start = (page: Page, layer: "house" | "user" = "user") =>
    page.evaluate((to) => (window as never as StandIn).panel().startEditing(to), layer);
  const editing = (page: Page) =>
    expect
      .poll(() => page.evaluate(() => (window as never as StandIn).panel().editor?.phase))
      .toBe("editing");
  const order = (page: Page, ids: string[]) =>
    page.evaluate((to) => {
      const { editor } = (window as never as StandIn).panel();
      editor?.change((settings) => ({ ...settings, rooms_order: to }));
    }, ids);
  const server = (page: Page) =>
    page.evaluate(() => {
      const { sent, layers, called } = window as never as StandIn;
      return { sent, layers, called };
    });

  test("one save, only after done, and it shows without a new question", async ({ page }) => {
    const failed = await openPanel(page);
    await start(page);
    await editing(page);
    await order(page, ["c"]);
    await expect.poll(() => rooms(page)).toEqual(["c", "a", "b"]);
    expect((await server(page)).sent).toEqual([]);
    await main(page).click();
    await expect(bar(page)).toHaveCount(0);
    expect(await rooms(page)).toEqual(["c", "a", "b"]);
    expect((await server(page)).sent).toEqual([
      { type: "snugboard/settings/save_user", settings: { rooms_order: ["c"] }, base_revision: 0 },
    ]);
    expect(failed).toEqual([]);
  });

  test("Home Assistant builds the panel again: the draft and the bar are still there", async ({
    page,
  }) => {
    await openPanel(page);
    await start(page);
    await editing(page);
    await order(page, ["c"]);
    await expect.poll(() => rooms(page)).toEqual(["c", "a", "b"]);
    await page.evaluate(() => void (window as never as StandIn).build());
    await expect(bar(page)).toHaveCount(1);
    await expect.poll(() => rooms(page)).toEqual(["c", "a", "b"]);
    await main(page).click();
    await expect(bar(page)).toHaveCount(0);
    await expect.poll(() => rooms(page)).toEqual(["c", "a", "b"]);
    expect((await server(page)).layers.user).toEqual({ rooms_order: ["c"] });
  });

  test("built again in the middle of a save: it finds out that it was saved", async ({ page }) => {
    await openPanel(page);
    await start(page);
    await editing(page);
    await order(page, ["c"]);
    await page.evaluate(() => {
      (window as never as StandIn).hold = new Promise(() => undefined);
    });
    await main(page).click();
    await expect(main(page)).toHaveText("Saving");
    await expect.poll(async () => (await server(page)).sent.length).toBe(1);
    await page.evaluate(() => void (window as never as StandIn).build());
    await expect(bar(page)).toHaveCount(0);
    await expect.poll(() => rooms(page)).toEqual(["c", "a", "b"]);
    expect((await server(page)).sent.length).toBe(1);
  });

  test("another version of the integration: nothing can be changed, and a reload is offered", async ({
    page,
  }) => {
    await openPanel(page);
    await page.evaluate(() => {
      (window as never as StandIn).version = 3;
    });
    await start(page);
    await expect(status(page)).toContainText("Snugboard was updated.");
    await expect(main(page)).toHaveText("Reload the page");
    await cancel(page).click();
    await expect(bar(page)).toHaveCount(0);
  });

  test("who may not change it for everybody hears so and can only go back", async ({ page }) => {
    await openPanel(page);
    await page.evaluate(() => {
      (window as never as StandIn).mayHouse = false;
    });
    await start(page, "house");
    await expect(status(page)).toContainText("Ask an administrator.");
    await cancel(page).click();
    await expect.poll(() => rooms(page)).toEqual(["a", "b", "c"]);
    expect((await server(page)).sent).toEqual([]);
  });

  test("a room keeps its own tile when the order changes under a finger", async ({ page }) => {
    await openPanel(page);
    const same = await page.evaluate(async () => {
      const w = window as never as StandIn;
      const root = w.panel().shadowRoot as ShadowRoot;
      const tiles = () => Array.from(root.querySelectorAll("snugboard-room-tile"));
      const before = new Map(tiles().map((tile) => [tile.getAttribute("area-id"), tile]));
      await w.panel().startEditing("user");
      while (w.panel().editor?.phase !== "editing") await new Promise((go) => setTimeout(go, 5));
      w.panel().editor?.change(() => ({ rooms_order: ["c", "b", "a"] }));
      await new Promise((go) => requestAnimationFrame(() => setTimeout(go, 0)));
      return tiles().map((tile) => [
        tile.getAttribute("area-id"),
        before.get(tile.getAttribute("area-id")) === tile,
      ]);
    });
    expect(same).toEqual([
      ["c", true],
      ["b", true],
      ["a", true],
    ]);
  });

  /** Another screen saved: this page hears it the next time that it asks. */
  const elsewhere = (page: Page, user: object) =>
    page.evaluate((settings) => {
      const w = window as never as StandIn;
      w.layers = { ...w.layers, user: settings };
      w.revisions.user += 1;
      document.dispatchEvent(new Event("visibilitychange"));
    }, user);
  const placeOf = async (lamp: Locator) => {
    const box = await lamp.boundingBox();
    if (box === null) throw new Error("no lamp");
    return [box.x + box.width / 2, box.y + box.height / 2] as const;
  };
  const called = async (page: Page) => (await server(page)).called;

  test("home: a press just after rooms changed places does nothing (0024)", async ({ page }) => {
    await openPanel(page);
    const at = await placeOf(page.locator("snugboard-room-tile").first().locator(".lamp"));
    await page.mouse.move(at[0], at[1]);
    await elsewhere(page, { rooms_order: ["c"] });
    await expect.poll(() => rooms(page)).toEqual(["c", "a", "b"]);
    await page.mouse.down();
    await page.mouse.up();
    expect(await called(page)).toEqual([]);
    // Not for long, and then it is the room that a person sees there.
    await expect(page.locator(".floors")).toHaveCSS("pointer-events", "auto");
    await page.mouse.down();
    await page.mouse.up();
    await expect.poll(() => called(page)).toEqual(["light.c"]);
  });

  test("home: the first rooms take a press at once", async ({ page }) => {
    await openPanel(page);
    expect(
      await page.locator(".floors").evaluate((floors) => getComputedStyle(floors).pointerEvents),
    ).toBe("auto");
  });

  test("lamps: a press just after rooms changed places does nothing (0024)", async ({ page }) => {
    await openPanel(page);
    await page.locator('.nav-item[data-page="lamps"]').click();
    const heads = page.locator("snugboard-kind-page h3 span[dir]");
    await expect(heads).toHaveText(["Room a", "Room b", "Room c"]);
    const card = page.locator("snugboard-lamp-card").first();
    await expect(card).toBeVisible();
    const kind = page.locator("snugboard-kind-page");
    await expect(kind).toHaveCSS("pointer-events", "auto");
    await elsewhere(page, { rooms_order: ["c"] });
    await expect(heads).toHaveText(["Room c", "Room a", "Room b"]);
    await expect(kind).toHaveCSS("pointer-events", "none");
    await expect(kind).toHaveCSS("pointer-events", "auto");
  });

  const focusedRoom = (page: Page) =>
    page.evaluate(() => {
      let at = document.activeElement;
      while (at?.shadowRoot?.activeElement) at = at.shadowRoot.activeElement;
      const host = (at?.getRootNode() as ShadowRoot | undefined)?.host;
      return host?.getAttribute("area-id") ?? at?.className ?? null;
    });

  test("home: the focus stays with its room, and goes to the title when that is hidden", async ({
    page,
  }) => {
    await openPanel(page);
    await page.locator('snugboard-room-tile[area-id="c"] .main').focus();
    for (const order of [["c"], ["b", "a"], ["c", "b"]]) {
      await elsewhere(page, { rooms_order: order });
      await expect.poll(async () => (await rooms(page))[0]).toBe(order[0]);
      expect(await focusedRoom(page)).toBe("c");
    }
    await elsewhere(page, { rooms: { c: { hidden: true } } });
    await expect.poll(() => rooms(page)).toEqual(["a", "b"]);
    expect(await focusedRoom(page)).toBe("page-title");
  });

  test("lamps: the focus stays with its lamp, and goes to the title when the room is hidden", async ({
    page,
  }) => {
    await openPanel(page);
    await page.locator('.nav-item[data-page="lamps"]').click();
    const heads = page.locator("snugboard-kind-page h3 span[dir]");
    await expect(page.locator("snugboard-lamp-card").nth(2)).toBeVisible();
    await page.locator("snugboard-lamp-card").nth(2).locator("button").first().focus();
    const name = () =>
      page.evaluate(() => {
        let at = document.activeElement;
        const path: string[] = [];
        while (at !== null) {
          path.push(at.tagName.toLowerCase());
          at = at.shadowRoot?.activeElement ?? null;
        }
        return path.join(" ");
      });
    const before = await name();
    expect(before).toContain("snugboard-lamp-card");
    await elsewhere(page, { rooms_order: ["c"] });
    await expect(heads.first()).toHaveText("Room c");
    expect(await name()).toBe(before);
    const first = await page
      .locator("snugboard-lamp-card")
      .first()
      .evaluate((card) => {
        const root = card.getRootNode() as ShadowRoot;
        return card.shadowRoot?.activeElement !== null || root.activeElement === card;
      });
    expect(first).toBe(true);
    await elsewhere(page, { rooms: { c: { hidden: true } } });
    await expect(heads).toHaveText(["Room a", "Room b"]);
    expect(await focusedRoom(page)).toBe("page-title");
  });
});
