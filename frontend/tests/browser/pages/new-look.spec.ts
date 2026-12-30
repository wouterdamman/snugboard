// The look of decision 0025 on the pages: the navigation at the bottom of every screen, columns, rows,
// and the ring of a room in use. The house is invented here; the demo shell draws it.
import type { Page } from "@playwright/test";
import { openDemo } from "../demo-page.ts";
import { expect, test } from "../fixtures.ts";
import { CALM_HOUSE, openSecurity, type ThingSpec } from "./security-page.ts";

interface Thing {
  readonly id: string;
  readonly state: string;
  readonly name?: string;
  readonly kind?: string;
  readonly room?: string;
  readonly attributes?: Readonly<Record<string, unknown>>;
}

/** Gives the shell a house of these things, in the rooms that they name (`a` when they name none). */
async function house(
  page: Page,
  query: string,
  things: readonly Thing[],
  over: Readonly<Record<string, unknown>> = {},
): Promise<void> {
  await openDemo(page, `?house=empty${query}`);
  await page.evaluate(
    ([list, extra]) => {
      const root = document.querySelector("snugboard-demo-root") as unknown as {
        home: { revision: number };
      };
      const rooms = Array.from(new Set(list.map((thing) => thing.room ?? "a")));
      root.home = {
        ...root.home,
        connection: "connected",
        freshness: "live",
        revision: root.home.revision + 1,
        floors: new Map([["f", { id: "f", name: "Ground floor", level: 0 }]]),
        areas: new Map(
          rooms.map((id) => [
            id,
            {
              id,
              name: `Room ${id}`,
              floorId: "f",
              temperatureEntityId: null,
              humidityEntityId: null,
            },
          ]),
        ),
        entities: new Map(
          list.map(({ id, state, name, kind, room, attributes }) => [
            id,
            {
              id,
              domain: id.slice(0, id.indexOf(".")),
              name: name ?? id,
              deviceId: null,
              areaId: room ?? "a",
              hidden: false,
              category: null,
              registered: true,
              iconName: null,
              state: {
                value: state,
                availability: state === "unavailable" ? "unavailable" : "available",
                attributes: new Map(
                  Object.entries({
                    ...(kind === undefined ? {} : { device_class: kind }),
                    ...attributes,
                  }),
                ),
                lastChanged: Date.now() - 25 * 60_000,
              },
            },
          ]),
        ),
        ...extra,
      } as { revision: number };
    },
    [things, over] as const,
  );
}

const lamp = (id: string, room = "a", state = "on"): Thing => ({
  id: `light.${id}`,
  state,
  name: `Lamp ${id}`,
  room,
  attributes: { supported_color_modes: ["brightness"], brightness: 128 },
});
const ROOM: readonly Thing[] = [
  lamp("one"),
  lamp("two"),
  { id: "media_player.a", state: "playing", name: "Speaker" },
  { id: "binary_sensor.use", state: "on", kind: "occupancy", name: "Occupancy" },
  { id: "binary_sensor.door", state: "off", kind: "door", name: "Garden door" },
  { id: "switch.a", state: "on", name: "Window decoration" },
  {
    id: "sensor.wet",
    state: "48",
    kind: "humidity",
    name: "Luchtvochtigheid",
    attributes: { unit_of_measurement: "%" },
  },
];

async function double(page: Page): Promise<void> {
  await page.locator("snugboard-demo-root").evaluate((root) => {
    const style = getComputedStyle(root);
    for (const name of ["label", "body", "meta", "row-title", "number-small"]) {
      const token = `--sb-font-size-${name}`;
      const size = Number.parseFloat(style.getPropertyValue(token));
      if (!(size > 0)) throw new Error(`no ${token}`);
      (root as HTMLElement).style.setProperty(token, `${size * 2}px`);
    }
  });
}

const sideways = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
const columnLefts = (page: Page) =>
  page
    .locator(".column")
    .evaluateAll((all) => all.map((column) => Math.round(column.getBoundingClientRect().left)));

test.describe("sets its own widths, once is enough", () => {
  test.beforeEach(({ page: _page }, info) => {
    test.skip(info.project.name !== "desktop");
  });

  for (const [width, height] of [
    [390, 844],
    [820, 1180],
    [1280, 800],
    [1440, 900],
  ] as const)
    test(`the navigation is at the bottom with a word at each icon, at ${width} px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height });
      await house(page, "&room=a&theme=white", ROOM);
      const items = page.locator(".nav-item");
      await expect(items).toHaveCount(4);
      for (const item of await items.all()) {
        const box = await item.boundingBox();
        expect(box?.y ?? 0).toBeGreaterThan(height - 90);
        expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(height);
        expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
        await expect(item.locator(".sb-icon").first()).toBeVisible();
        await expect(item.locator(".word")).toBeVisible();
      }
      // At the end of the page nothing lies under it.
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      const gap = await page.evaluate(() => {
        const root = document.querySelector("snugboard-demo-root")?.shadowRoot;
        const bar = root?.querySelector(".nav-items")?.getBoundingClientRect().top ?? 0;
        const end = root?.querySelector("snugboard-room-page")?.getBoundingClientRect().bottom ?? 0;
        return bar - end;
      });
      expect(gap).toBeGreaterThanOrEqual(0);
    });

  test("a room has two columns when there is room, one on a phone and one with double text", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await house(page, "&room=a", ROOM);
    await expect(page.locator(".column")).toHaveCount(2);
    const [left, right] = await columnLefts(page);
    expect(right).toBeGreaterThan((left ?? 0) + 400);
    // The right column ends where the page ends.
    const end = await page
      .locator(".column")
      .last()
      .evaluate((column) => Math.round(column.getBoundingClientRect().right));
    expect(end).toBe(1280 - 32);
    await page.setViewportSize({ width: 390, height: 800 });
    expect(new Set(await columnLefts(page)).size).toBe(1);
    await page.setViewportSize({ width: 1280, height: 800 });
    expect(new Set(await columnLefts(page)).size).toBe(2);
    await double(page);
    expect(new Set(await columnLefts(page)).size).toBe(1);
    expect(await sideways(page)).toBeLessThanOrEqual(0);
  });

  test("a room with only one kind of column uses the whole width", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await house(page, "&room=a", [ROOM[4] as Thing, ROOM[3] as Thing]);
    await expect(page.locator(".column")).toHaveCount(1);
    const box = await page.locator(".column").boundingBox();
    expect(box?.width).toBe(1280 - 64);
  });

  test("rooms share a row on the Lamps page, and no lamp is shown twice in a group", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await house(page, "&page=lamps", [
      lamp("one", "a"),
      lamp("two", "b"),
      { ...lamp("all", "c"), attributes: { entity_id: ["light.one", "light.two"] } },
    ]);
    await expect(page.locator(".room")).toHaveCount(3);
    const tops = await page
      .locator(".room")
      .evaluateAll((all) => all.map((room) => Math.round(room.getBoundingClientRect().top)));
    expect(new Set(tops).size).toBe(1);
    await expect(page.getByRole("switch", { name: /Lamp one/ })).toHaveCount(1);
  });

  for (const lang of ["en", "nl"])
    for (const width of [320, 390, 820])
      test(`a row keeps its words whole and grows with double text, ${lang} at ${width} px`, async ({
        page,
      }) => {
        await page.setViewportSize({ width, height: 900 });
        await house(page, `&room=a&lang=${lang}`, ROOM);
        for (const twice of [false, true]) {
          if (twice) await double(page);
          // Luchtvochtigheid is wider than a phone at 200 %: there a break is the only way.
          const rows = page.locator('snugboard-card[form="row"] .row');
          await expect(rows).toHaveCount(4);
          const wrong = await rows.evaluateAll((all) => {
            const found: string[] = [];
            for (const row of all) {
              const box = row.getBoundingClientRect();
              if (box.height < 48) found.push(`${box.height} px high`);
              const walker = document.createTreeWalker(row, NodeFilter.SHOW_TEXT);
              for (let node = walker.nextNode(); node; node = walker.nextNode()) {
                if (node.parentElement?.closest(".sr-only") !== null) continue;
                for (const match of (node.textContent ?? "").matchAll(/\S+/g)) {
                  const range = document.createRange();
                  range.setStart(node, match.index);
                  range.setEnd(node, match.index + match[0].length);
                  const parts = range.getClientRects();
                  if (parts.length > 1 && match[0].length < 14) found.push(`${match[0]} is broken`);
                  for (const part of Array.from(parts))
                    if (part.right > box.right - 8 || part.left < box.left)
                      found.push(`${match[0]} leaves the row`);
                }
              }
              const icon = row.querySelector(".history > .sb-icon")?.getBoundingClientRect();
              if (icon && box.right - icon.right < 12) found.push("the chevron is at the edge");
              const value = row.querySelector(".value")?.getBoundingClientRect();
              if (icon && value && value.right > icon.left) found.push("the value is under it");
            }
            return found;
          });
          expect(wrong, `double text: ${twice}`).toEqual([]);
          expect(await sideways(page)).toBeLessThanOrEqual(0);
        }
      });
});

test("a row grows with its words, and its button says that it opens the history", async ({
  page,
}) => {
  const name = "Movement in the long hall behind the stairs, next to the door of the garden";
  await house(page, "&room=a", [{ id: "binary_sensor.use", state: "on", kind: "motion", name }]);
  await page.setViewportSize({ width: 320, height: 800 });
  await double(page);
  const row = page.locator('snugboard-card[form="row"] .row');
  await expect(row).toHaveCount(1);
  const [height, ends] = await row.evaluate((el) => {
    const box = el.getBoundingClientRect();
    const end = el.querySelector(".name")?.getBoundingClientRect().bottom ?? Number.NaN;
    return [box.height, box.bottom - end];
  });
  expect(height).toBeGreaterThan(100);
  expect(ends).toBeGreaterThanOrEqual(0);
  await expect(row.getByRole("button")).toHaveAccessibleName(/^Movement.*history/i);
});

test("a room puts an alarm in a row before a lock on a card", async ({ page }) => {
  await house(page, "&room=a", [
    { id: "lock.front", state: "unlocked", name: "Front lock" },
    { id: "binary_sensor.door", state: "on", kind: "door", name: "Door" },
    { id: "binary_sensor.glass", state: "on", kind: "glass_break", name: "Glass" },
  ]);
  const ids = page.locator("section[data-group=attention] snugboard-card");
  await expect(ids).toHaveCount(3);
  await expect(ids.first()).toHaveAttribute("item-id", "binary_sensor.glass");
  await expect(ids.first()).toHaveAttribute("form", "row");
});

// Decision 0026: what has no card of its own is as loud as the Security page finds it.
for (const [kind, word, tone] of [
  ["glass_break", "Glass breaking", "alarm"],
  ["tamper", "Tampering", "alarm"],
  ["safety", "Hazard", "alarm"],
  ["vibration", "Detected", "attention"],
] as const)
  test(`a ${kind} sensor that is on is ${tone} in its row and on the tile of the room`, async ({
    page,
  }) => {
    const thing: Thing = { id: "binary_sensor.x", state: "on", kind, name: "Sensor 3" };
    await house(page, "&page=security", [thing]);
    const row = page.locator('snugboard-security-page snugboard-card[form="row"] .row');
    await expect(row).toHaveAttribute("data-tone", tone);
    await expect(row.locator(".value")).toHaveText(word);
    await expect(row.locator(".value .sb-icon")).toBeVisible();
    const color = await row.locator(".value").evaluate((el) => getComputedStyle(el).color);
    await house(page, "", [thing]);
    await expect(tile(page)).toHaveAttribute("data-state", tone);
    await expect(page.locator("snugboard-room-tile .state-pill")).toHaveText(
      tone === "alarm" ? "Alarm" : "Needs attention",
    );
    expect(color).toBe(await token(page, tone === "alarm" ? "--sb-alarm" : "--sb-accent-text"));
    // Calm on old data: the tile does not know it either.
    await house(page, "", [{ ...thing, state: "off" }], { freshness: "stale" });
    await expect(page.locator("snugboard-room-tile .state-pill")).toHaveText("Not known");
  });

// Decision 0027: the state is the strong word, whole, and hostile text stays text.
for (const lang of ["en", "nl"])
  for (const width of [320, 390, 820])
    test(`the sentence of a device is the strong word of its row and wraps whole, ${lang} at ${width} px`, async ({
      page,
    }) => {
      const states: Readonly<Record<string, string>> = {
        "sensor.washer": "Running, 42 min left",
        "sensor.long": "Waiting for a person to take out the wash",
        "sensor.endless": "Verdiepingsvloerverwarmingsverdeler12345",
        "sensor.markup": "<img src=x onerror=window.__pwned=1>",
      };
      await page.setViewportSize({ width, height: 1000 });
      await house(
        page,
        `&room=a&lang=${lang}`,
        Object.entries(states).map(([id, state]) => ({ id, state, name: "Vaatwasser keuken" })),
      );
      for (const twice of [false, true]) {
        if (twice) await double(page);
        for (const [id, state] of Object.entries(states)) {
          const row = page.locator(`snugboard-card[item-id="${id}"] .row`);
          const value = row.locator(".value");
          await expect(value).toHaveText(state.length > 40 ? `${state.slice(0, 40)}\u2026` : state);
          await expect(row.locator(".quiet")).toHaveText(lang === "nl" ? "Meting" : "Measurement");
          const found = await row.evaluate((el) => {
            const box = el.getBoundingClientRect();
            const strong = el.querySelector(".value") as HTMLElement;
            const quiet = el.querySelector(".quiet") as HTMLElement;
            const range = document.createRange();
            range.selectNodeContents(el);
            const out = Array.from(range.getClientRects()).filter(
              (r) => r.right > box.right || r.left < box.left || r.bottom > box.bottom + 1,
            );
            return {
              out: out.length,
              strong: Number(getComputedStyle(strong).fontWeight),
              quiet: Number(getComputedStyle(quiet).fontWeight),
            };
          });
          expect(found.out, `${id}, double text: ${twice}`).toBe(0);
          expect(found.strong).toBeGreaterThan(found.quiet);
        }
        expect(await sideways(page)).toBeLessThanOrEqual(0);
      }
      await expect(page.locator("snugboard-room-page img")).toHaveCount(0);
      expect(await page.evaluate(() => (window as { __pwned?: number }).__pwned)).toBeUndefined();
    });

test("a group of the lamps of a room is not one more lamp, on the tile, in the calls and on Lamps", async ({
  page,
}) => {
  const group: Thing = {
    ...lamp("both"),
    attributes: { entity_id: ["light.one", "light.two"], supported_color_modes: ["brightness"] },
  };
  await house(page, "", [lamp("one"), lamp("two"), group]);
  await expect(page.locator("snugboard-room-tile .state-pill")).toHaveText("2 on");
  // The shell reports every call. A stand-in for the source of the tile would not last: the page
  // gives the tile its source again at each render.
  await page.evaluate(() => {
    const calls: string[] = [];
    Object.assign(window, { __called: calls });
    window.addEventListener("demo-call", (event) => {
      calls.push((event as CustomEvent<{ entityId: string }>).detail.entityId);
    });
  });
  await page.locator("snugboard-room-tile .lamp").click();
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { __called: string[] }).__called))
    .toEqual(["light.one", "light.two"]);
  await house(page, "&page=lamps", [lamp("one"), lamp("two"), group]);
  await expect(page.locator(".count")).toHaveText("2 of 2 on");
  // The group keeps its own card.
  await expect(page.locator('snugboard-card[item-id="light.both"]')).toHaveCount(1);
});

test("a room without a lamp has no lamp and no word on its tile, and stays in line", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const window_ = (room: string, state: string): Thing => ({
    id: `binary_sensor.window_${room}`,
    state,
    kind: "window",
    room,
  });
  const things = [window_("a", "off"), lamp("one", "b", "off"), window_("c", "on")];
  await house(page, "", things);
  const [bare, lit, open] = await page.locator("snugboard-room-tile").all();
  if (bare === undefined || lit === undefined || open === undefined) throw new Error("no tiles");
  await expect(bare.locator(".state-pill, .pill-space, .lamp, .sb-icon")).toHaveCount(0);
  await expect(bare.getByRole("button")).toHaveCount(1);
  await expect(bare.getByRole("button")).toHaveAccessibleName(/^Room a No temperature$/);
  await expect(lit.locator(".state-pill")).toHaveText("Off");
  await expect(open.locator(".state-pill")).toHaveText("Open");
  const boxes = await Promise.all([bare, lit].map((t) => t.locator(".tile").boundingBox()));
  expect(boxes[0]?.height).toBe(boxes[1]?.height);
  expect(boxes[0]?.y).toBe(boxes[1]?.y);
  const names = await Promise.all([bare, lit].map((t) => t.locator(".name").boundingBox()));
  expect(names[0]?.y).toBe(names[1]?.y);
  // What it must not be mistaken for keeps its word.
  const word = page.locator("snugboard-room-tile .state-pill");
  await house(page, "", [things[0] as Thing], { freshness: "stale" });
  await expect(word).toHaveText("Not known");
  await expect(page.locator("snugboard-room-tile .lamp")).toHaveCount(0);
  await house(page, "", [lamp("one", "a", "unavailable"), { id: "switch.a", state: "on" }]);
  await expect(word).toHaveText("Unavailable");
  await house(page, "", [{ id: "switch.a", state: "on" }], { freshness: "stale" });
  await expect(word).toHaveCount(0);
  await expect(page.locator("snugboard-room-tile .meta")).toContainText("Old data");
});

test("the first screen of a page is drawn in one turn, and a hidden page draws nothing", async ({
  page,
}) => {
  await openDemo(page, "?house=small");
  await page.evaluate(() => customElements.whenDefined("snugboard-lazy-cell"));
  const drawn = (hidden: boolean) =>
    page.evaluate((isHidden) => {
      Object.defineProperty(document, "hidden", { configurable: true, get: () => isHidden });
      const list = document.createElement("div");
      for (let i = 0; i < 100; i += 1) {
        const cell = document.createElement("snugboard-lazy-cell") as HTMLElement & {
          drawn: boolean;
        };
        list.append(cell);
      }
      document.body.append(list);
      const count = Array.from(list.children).filter(
        (c) => (c as unknown as { drawn: boolean }).drawn,
      );
      list.remove();
      return count.length;
    }, hidden);
  const { width, height } = page.viewportSize() as { width: number; height: number };
  expect(await drawn(false)).toBe(Math.floor((width * height) / 40_000));
  expect(await drawn(true)).toBe(0);
});

const tile = (page: Page) => page.locator("snugboard-room-tile .tile");
const border = (page: Page) => tile(page).evaluate((el) => getComputedStyle(el).borderTopColor);
const token = (page: Page, name: string) =>
  tile(page).evaluate((el, variable) => {
    const probe = document.createElement("span");
    probe.style.color = `var(${variable})`;
    el.append(probe);
    const color = getComputedStyle(probe).color;
    probe.remove();
    return color;
  }, name);

test("the ring says in use, and only a sensor makes it words and a dot", async ({ page }) => {
  for (const [things, words, dots] of [
    [[ROOM[3]], /In use/, 1],
    [[lamp("one")], /1 on/, 0],
    [[ROOM[2]], /Media playing/, 0],
  ] as [Thing[], RegExp, number][]) {
    await house(page, "", things);
    await expect(tile(page)).toHaveAttribute("data-in-use", "");
    expect(await border(page)).toBe(await token(page, "--sb-accent"));
    const main = tile(page)
      .getByRole("button", { name: /Room a/ })
      .first();
    await expect(main).toHaveAccessibleName(words);
    if (dots === 0) await expect(main).not.toHaveAccessibleName(/In use/);
    await expect(page.locator("snugboard-room-tile .top .dot")).toHaveCount(dots);
  }
  await house(page, "", [lamp("one", "a", "off")]);
  await expect(tile(page)).not.toHaveAttribute("data-in-use");
  expect(await border(page)).not.toBe(await token(page, "--sb-accent"));
  await expect(page.locator("snugboard-room-tile .state-pill")).toContainText("Off");
});

test("attention is a pill and no ring, and an alarm wins from everything", async ({ page }) => {
  const door: Thing = { id: "binary_sensor.door", state: "on", kind: "door" };
  const smoke: Thing = { id: "binary_sensor.smoke", state: "on", kind: "smoke" };
  const pill = page.locator("snugboard-room-tile .state-pill");
  const fill = () => pill.evaluate((el) => getComputedStyle(el).backgroundColor);
  await house(page, "", [door, lamp("one", "a", "off")]);
  await expect(pill).toContainText("Open");
  await expect(tile(page)).not.toHaveAttribute("data-in-use");
  expect(await border(page)).not.toBe(await token(page, "--sb-accent"));
  expect(await fill()).toBe(await token(page, "--sb-accent"));
  await expect(page.locator("snugboard-room-tile .lamp")).toHaveAccessibleName(/^Off, /);
  await house(page, "", [door, smoke, ...ROOM]);
  await expect(pill).toContainText("Alarm");
  expect(await border(page)).toBe(await token(page, "--sb-alarm"));
  expect(await fill()).toBe(await token(page, "--sb-alarm"));
  await expect(page.locator("snugboard-room-tile .lamp")).toHaveAccessibleName(/^2 on, /);
});

test("old data has no ring, no lit pill and no dot, on a tile with a lamp on", async ({ page }) => {
  for (const over of [{ freshness: "stale" }, { freshness: "stale", connection: "offline" }]) {
    await house(page, "", [lamp("one"), ROOM[2] as Thing], over);
    await expect(tile(page)).toHaveAttribute("data-state", "off");
    await expect(tile(page)).not.toHaveAttribute("data-in-use");
    const pill = page.locator("snugboard-room-tile .state-pill");
    await expect(pill).toContainText("1 on");
    expect(await pill.evaluate((el) => getComputedStyle(el).color)).not.toBe(
      await token(page, "--sb-accent-text"),
    );
    await expect(page.locator("snugboard-room-tile .lamp")).toHaveAttribute(
      "aria-disabled",
      "true",
    );
  }
});

test("on old data every tile without a warning is as quiet as one that is not known", async ({
  page,
}) => {
  const door = (state: string): Thing => ({ id: "binary_sensor.d", state, kind: "door" });
  const color = () => tile(page).evaluate((el) => getComputedStyle(el).color);
  for (const [things, word, quiet] of [
    [[lamp("one")], "1 on", true],
    [[lamp("one", "a", "off")], "Off", true],
    [[door("off")], "Not known", true],
    [[door("on")], "Open", false],
    [[{ ...door("on"), kind: "smoke" }], "Alarm", false],
  ] as const) {
    await house(page, "", things);
    if (word !== "Not known") expect(await color()).toBe(await token(page, "--sb-text-primary"));
    await house(page, "", things, { freshness: "stale" });
    await expect(page.locator("snugboard-room-tile .state-pill")).toHaveText(word);
    expect(await color(), word).toBe(
      await token(page, quiet ? "--sb-text-secondary" : "--sb-text-primary"),
    );
  }
});

test("old data takes the button of the colour temperature away too", async ({ page }) => {
  const white: Thing = {
    ...lamp("one"),
    attributes: {
      supported_color_modes: ["color_temp"],
      brightness: 128,
      color_temp_kelvin: 3000,
      min_color_temp_kelvin: 2200,
      max_color_temp_kelvin: 6500,
    },
  };
  const button = page.locator("snugboard-card .white");
  await house(page, "&room=a", [white]);
  await button.click();
  await expect(button).toHaveAttribute("aria-expanded", "true");
  await house(page, "&room=a", [white], { freshness: "stale" });
  await expect(button).toHaveAttribute("aria-disabled", "true");
  await button.click({ force: true });
  await expect(button).toHaveAttribute("aria-expanded", "false");
});

test("old data in rows: a calm safety state is not known, and nothing works", async ({
  page,
  baseURL,
}) => {
  const security = await openSecurity(page, baseURL, CALM_HOUSE, { freshness: "stale" });
  await security.drawAll();
  const doors = page.locator('snugboard-security-page snugboard-card[form="row"] .row');
  expect(await doors.count()).toBeGreaterThan(1);
  for (const row of await doors.all()) {
    await expect(row.locator(".value")).toHaveText("Not known");
    await expect(row.locator(".last")).toContainText("Last known");
  }
  await expect(page.locator('snugboard-security-page button[aria-disabled="false"]')).toHaveCount(
    0,
  );
});

test("an alarm in a row comes before a lock on a card, and then the page takes no press", async ({
  page,
  baseURL,
}) => {
  const open: ThingSpec = { id: "lock.front", state: "unlocked", name: "Front lock" };
  const smoke = (state: string): ThingSpec => ({
    id: "binary_sensor.smoke",
    state,
    attributes: { device_class: "smoke" },
    name: "Smoke",
  });
  const door = (state: string): ThingSpec => ({
    id: "binary_sensor.door",
    state,
    attributes: { device_class: "door" },
    name: "Door",
  });
  const security = await openSecurity(page, baseURL, [open, smoke("off"), door("off")]);
  await security.drawAll();
  expect(await security.cards("attention")).toEqual(["lock.front"]);
  const host = page.locator("snugboard-security-page");
  const press = () => host.evaluate((el) => (el as HTMLElement).style.pointerEvents);
  expect(await press()).toBe("");
  // A row moves here: the guard of decision 0024 sees rows as it sees cards.
  await security.change(smoke("on"));
  await expect
    .poll(() => security.cards("attention"))
    .toEqual(["binary_sensor.smoke", "lock.front"]);
  expect(await press()).toBe("none");
  const first = page.locator("section[data-section=attention] snugboard-card").first();
  await expect(first).toHaveAttribute("form", "row");
  await expect(first.locator(".row")).toHaveAttribute("data-tone", "alarm");
  await expect.poll(press).toBe("");
});
