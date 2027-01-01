// The base of the edit mode (docs/contracts/2.3a-edit-base.md): and the pencil on the home (2.4-pencil.md): first
// in the demo, with the buttons, then in the real panel with a stand-in for Home Assistant.
import AxeBuilder from "@axe-core/playwright";
import type { Locator, Page } from "@playwright/test";
import { openDemo, problems } from "../demo-page.ts";
import { expect, test } from "../fixtures.ts";

/** The rooms on the home, also while somebody changes it: then the hidden ones are there too. */
const rooms = (page: Page) =>
  page
    .locator("snugboard-room-tile, snugboard-edit-home .room")
    .evaluateAll((tiles) =>
      tiles.map((tile) => tile.getAttribute("area-id") ?? tile.getAttribute("data-room")),
    );
const button = (page: Page, room: string, name: "earlier" | "later" | "hide") =>
  page.locator(`snugboard-edit-home [data-room="${room}"] .${name}`);
const pencil = (page: Page) => page.getByRole("button", { name: /^(Change the d|D)ashboard/ });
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
/** After one press on the arrow of the living room. */
const MOVED = ["kitchen", "living-room", ...AS_IT_WAS.slice(2)];
const without = (order: string[], room: string) => order.filter((id) => id !== room);

async function edit(page: Page, search = "") {
  const seen = await openDemo(page, `?house=default${search}`);
  await expect.poll(() => rooms(page)).toEqual(AS_IT_WAS);
  await pencil(page).click();
  await expect(button(page, "kitchen", "hide")).not.toHaveAttribute("aria-disabled", "true");
  return seen;
}

/** The text of the element that has the focus, through every shadow root. */
const focused = (page: Page) =>
  page.evaluate(() => {
    let at = document.activeElement;
    while (at?.shadowRoot?.activeElement) at = at.shadowRoot.activeElement;
    return at?.textContent?.trim();
  });

test("who does not press the pencil does not download the edit mode", async ({ page }) => {
  const files: string[] = [];
  page.on("response", async (response) => {
    if (response.url().endsWith(".js")) files.push(await response.text());
  });
  await openDemo(page, "?house=default");
  await expect.poll(() => rooms(page)).toEqual(AS_IT_WAS);
  await expect(bar(page)).toHaveCount(0);
  await page.waitForLoadState("networkidle");
  expect(files.length).toBeGreaterThan(3);
  expect(files.filter((text) => text.includes("Just changed on another"))).toEqual([]);
});

test("a change shows at once, and cancel takes it back", async ({ page }) => {
  const seen = await edit(page);
  await button(page, "living-room", "later").click();
  await expect.poll(() => rooms(page)).toEqual(MOVED);
  await button(page, "garden", "hide").click();
  await cancel(page).click();
  await expect(bar(page)).toHaveCount(0);
  await expect.poll(() => rooms(page)).toEqual(AS_IT_WAS);
  await expect(page.locator('.nav-item[data-page="home"]')).toBeVisible();
  expect(await problems(page, seen, false)).toEqual([]);
});

test("done saves it, and the next time it starts from there", async ({ page }) => {
  await edit(page);
  await button(page, "living-room", "later").click();
  await button(page, "garden", "hide").click();
  await main(page).click();
  await expect(bar(page)).toHaveCount(0);
  expect(await rooms(page)).toEqual(without(MOVED, "garden"));
  // A hidden room is still there for who changes the home, and can come back.
  await pencil(page).click();
  await expect.poll(() => rooms(page)).toEqual(MOVED);
  await expect(page.locator('[data-room="garden"]')).toContainText("Hidden");
  await page.getByRole("button", { name: "Show Garden" }).click();
  await main(page).click();
  await expect.poll(() => rooms(page)).toEqual(MOVED);
});

test("the bar always says for whom it is, also after a switch", async ({ page }) => {
  await edit(page);
  await expect(status(page)).toContainText("Your own dashboard");
  await button(page, "living-room", "later").click();
  await bar(page).getByRole("button", { name: "For everybody" }).click();
  await expect(status(page)).toContainText("The dashboard for everybody");
  await expect(page.locator(".edit-note")).toContainText(
    "What you moved or hid for yourself is not on the screen",
  );
  await expect.poll(() => rooms(page)).toEqual(MOVED);
  await main(page).click();
  await expect(bar(page)).toHaveCount(0);
  await expect.poll(() => rooms(page)).toEqual(MOVED);
});

test("somebody else was first: the bar says what they changed, and the person looks before it is saved", async ({
  page,
}) => {
  await edit(page, "&saves=conflict");
  await button(page, "living-room", "hide").click();
  await main(page).click();
  await expect(status(page)).toContainText(
    "Just changed on another screen: the order of the rooms. Your changes are on top",
  );
  await main(page).click();
  await expect(bar(page)).toHaveCount(0);
  // The other person put the garage first. It is alone on its floor, so the order stays.
  expect(await rooms(page)).toEqual(without(AS_IT_WAS, "living-room"));
});

test("both changed the order: the bar says that yours is used", async ({ page }) => {
  await edit(page, "&saves=conflict");
  await button(page, "living-room", "later").click();
  await main(page).click();
  await expect(status(page)).toContainText("the order of the rooms (yours is used).");
  await main(page).click();
  await expect(bar(page)).toHaveCount(0);
  expect(await rooms(page)).toEqual(MOVED);
});

for (const [saves, words] of [
  ["fast", "too fast"],
  ["disk", "disk may be full"],
] as const) {
  test(`a save that goes wrong (${saves}) loses nothing`, async ({ page }) => {
    await edit(page, `&saves=${saves}`);
    await button(page, "living-room", "later").click();
    await main(page).click();
    await expect(status(page)).toContainText(words);
    expect(await rooms(page)).toEqual(MOVED);
    await main(page).click();
    await expect(bar(page)).toHaveCount(0);
    expect(await rooms(page)).toEqual(MOVED);
  });
}

test("with the keyboard alone: the focus stays with the room, and goes back to the pencil", async ({
  page,
}) => {
  await openDemo(page, "?house=default");
  await expect.poll(() => rooms(page)).toEqual(AS_IT_WAS);
  await pencil(page).focus();
  await page.keyboard.press("Enter");
  await expect(button(page, "kitchen", "hide")).not.toHaveAttribute("aria-disabled", "true");
  // From the title, the first thing is the first room.
  expect(await focused(page)).toBe("Home");
  await page.keyboard.press("Tab");
  await expect(button(page, "living-room", "earlier")).toBeFocused();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect.poll(() => rooms(page)).toEqual(MOVED);
  await expect(button(page, "living-room", "later")).toBeFocused();
  await expect(status(page)).toContainText("Living room is now 2 of 3 on Ground floor.");
  await page.keyboard.press("Enter");
  await expect(status(page)).toContainText("Living room is now 3 of 3 on Ground floor.");
  // At the end the button stays, does nothing, and keeps the focus.
  await expect(button(page, "living-room", "later")).toHaveAttribute("aria-disabled", "true");
  await page.keyboard.press("Enter");
  await expect(button(page, "living-room", "later")).toBeFocused();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect(status(page)).toContainText("Living room is hidden. That only tidies the screen");
  await expect(button(page, "living-room", "hide")).toBeFocused();
  await expect(button(page, "living-room", "hide")).toHaveAccessibleName("Show Living room");
  await main(page).focus();
  await page.keyboard.press("Enter");
  await expect(bar(page)).toHaveCount(0);
  await expect(pencil(page)).toBeFocused();
  expect(await rooms(page)).toEqual(["kitchen", "hall", ...AS_IT_WAS.slice(3)]);
});

for (const lang of ["en", "nl"]) {
  for (const theme of ["black", "white"]) {
    test(`the rooms and the bar with a message have no accessibility problems (${lang}, ${theme})`, async ({
      page,
    }) => {
      await edit(page, `&saves=conflict&lang=${lang}&theme=${theme}`);
      await button(page, "living-room", "hide").click();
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
    window.layers = window.kept || { house: {}, user: {} };
    window.revisions = { house: 0, user: 0, safety: 0 };
    window.hold = null;
    window.lose = 0;
    window.mayHouse = true;
    window.version = 6;
    const areas = {};
    const states = {};
    const entities = {};
    for (const id of ["a", "b", "c"]) {
      areas[id] = { area_id: id, name: "Room " + id };
      const lamp = "light." + id;
      states[lamp] = { entity_id: lamp, state: "off", attributes: {}, last_changed: "2026-12-30T10:00:00Z", last_updated: "2026-12-30T10:00:00Z" };
      entities[lamp] = { entity_id: lamp, area_id: id, labels: [] };
    }
    for (const id of ["a", "b", "c"]) {
      const heat = "climate." + id;
      states[heat] = { entity_id: heat, state: "heat", attributes: { friendly_name: "Heat " + id, current_temperature: 20, temperature: 21, min_temp: 7, max_temp: 30, hvac_modes: ["off", "heat"], supported_features: 1 }, last_changed: "2026-12-30T10:00:00Z", last_updated: "2026-12-30T10:00:00Z" };
      entities[heat] = { entity_id: heat, area_id: id, labels: [] };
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
        return { version: 6, revision: window.revisions[layer], not_applied: [] };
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

  test("Cancel while it saves does nothing: a save cannot be taken back", async ({ page }) => {
    await openPanel(page);
    await start(page);
    await editing(page);
    await order(page, ["c"]);
    await page.evaluate(() => {
      const w = window as never as StandIn & { go(): void };
      w.hold = new Promise((go) => {
        w.go = go;
      });
    });
    await main(page).click();
    await expect(main(page)).toHaveText("Saving");
    await cancel(page).click({ force: true });
    await cancel(page).evaluate((one) => (one as HTMLElement).click());
    await expect(main(page)).toHaveText("Saving");
    expect(await rooms(page)).toEqual(["c", "a", "b"]);
    await page.evaluate(() => (window as never as { go(): void }).go());
    await expect(bar(page)).toHaveCount(0);
    expect(await rooms(page)).toEqual(["c", "a", "b"]);
    expect((await server(page)).layers.user).toEqual({ rooms_order: ["c"] });
  });

  test("without a way to save there is no pencil and no gear", async ({ page }) => {
    await openPanel(page);
    await expect(pencil(page)).toBeVisible();
    await expect(page.locator(".gear")).toBeVisible();
    await page.evaluate(() => {
      const panel = (window as never as StandIn).panel() as unknown as {
        source: object;
        requestUpdate(): void;
      };
      panel.source = Object.create(panel.source, { settings: { value: undefined } });
      panel.requestUpdate();
    });
    await expect(pencil(page)).toHaveCount(0);
    await expect(page.locator(".gear")).toHaveCount(0);
    await expect.poll(() => rooms(page)).toEqual(["a", "b", "c"]);
  });

  test("another version of the integration: nothing can be changed, and a reload is offered", async ({
    page,
  }) => {
    await openPanel(page);
    await page.evaluate(() => {
      (window as never as StandIn).version = 7;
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
      w.layers = { ...w.layers, user: { rooms_order: ["c", "b", "a"] } };
      w.revisions.user += 1;
      document.dispatchEvent(new Event("visibilitychange"));
      while (tiles()[0]?.getAttribute("area-id") !== "c")
        await new Promise((go) => setTimeout(go, 5));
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
    // The questions of the setup were answered: no invitation moves the rooms.
    await page.addInitScript(() => {
      const done = { setup_done: true };
      Object.assign(window, { kept: { house: done, user: done } });
    });
    await openPanel(page);
    expect(
      await page.locator(".floors").evaluate((floors) => getComputedStyle(floors).pointerEvents),
    ).toBe("auto");
  });

  for (const [name, word] of [
    ["lamps", "Room"],
    ["climate", "Heat"],
  ] as const)
    test(`${name}: a press just after things moved does nothing (0024)`, async ({ page }) => {
      await openPanel(page);
      await page.locator(`.nav-item[data-page="${name}"]`).click();
      const heads = page.locator("snugboard-kind-page").getByText(new RegExp(`^${word} [abc]$`));
      await expect(heads).toHaveText(["a", "b", "c"].map((id) => `${word} ${id}`));
      const kind = page.locator("snugboard-kind-page");
      await expect(kind).toHaveCSS("pointer-events", "auto");
      await elsewhere(page, { rooms_order: ["c"] });
      await expect(heads).toHaveText(["c", "a", "b"].map((id) => `${word} ${id}`));
      await expect(kind).toHaveCSS("pointer-events", "none");
      await expect(kind).toHaveCSS("pointer-events", "auto");
      // Larger text moves them too, without another order.
      await elsewhere(page, { rooms_order: ["c"], text_scale: 150 });
      await expect(kind).toHaveCSS("pointer-events", "none");
      await expect(kind).toHaveCSS("pointer-events", "auto");
      // Another colour moves nothing, so nobody has to wait.
      const accent = () =>
        page.evaluate(() =>
          (window as never as StandIn).panel().style.getPropertyValue("--sb-accent"),
        );
      const before = await accent();
      await elsewhere(page, { rooms_order: ["c"], text_scale: 150, accent: "#4fb3e8" });
      await expect.poll(accent).not.toBe(before);
      expect(await kind.evaluate((one) => getComputedStyle(one).pointerEvents)).toBe("auto");
    });

  test("home: a press just after the text of a person grew opens no other room", async ({
    page,
  }) => {
    await openPanel(page);
    const spots = await page.locator("snugboard-room-tile").evaluateAll((all) =>
      all.map((one) => {
        const box = one.getBoundingClientRect();
        return [box.x + box.width / 2, box.y + box.height * 0.8] as const;
      }),
    );
    await elsewhere(page, { text_scale: 200 });
    await expect
      .poll(() =>
        page.evaluate(() =>
          (window as never as StandIn).panel().style.getPropertyValue("--sb-scale"),
        ),
      )
      .toBe("2");
    for (const [x, y] of spots) await page.mouse.click(x, y);
    await expect(page.locator(".page-title")).toHaveText("Home");
    expect(await called(page)).toEqual([]);
    await expect(page.locator(".floors")).toHaveCSS("pointer-events", "auto");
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
