// A house of invented rooms, one for every combination that a room tile can show, drawn on the real Home.
import type { Page } from "@playwright/test";
import { openDemo } from "../demo-page.ts";
import { expect } from "../fixtures.ts";

export type Thing = readonly [domain: string, state: string, kind?: string, unit?: string];
export const USED: Thing = ["binary_sensor", "on", "occupancy"];
export const MUSIC: Thing = ["media_player", "playing"];
export const DAMP: Thing = ["sensor", "48", "humidity", "%"];
export const WARM: Thing = ["sensor", "20.5", "temperature", "°C"];
export const LAMP: Thing = ["light", "on"];
export const DARK: Thing = ["light", "off"];
export const DOOR: Thing = ["binary_sensor", "on", "door"];
export const SMOKE: Thing = ["binary_sensor", "on", "smoke"];

export const ROOMS: Readonly<Record<string, readonly Thing[]>> = {
  Study: [WARM],
  Hall: [USED],
  Kitchen: [WARM, DARK, MUSIC],
  "Living room": [WARM, LAMP, LAMP, MUSIC, USED],
  Bathroom: [WARM, DAMP, DARK],
  Bedroom: [WARM, DAMP, LAMP, MUSIC, USED],
  Garage: [WARM, DOOR, LAMP, MUSIC, USED],
  "Main bedroom": [WARM, DOOR, DARK],
  Attic: [WARM, DAMP, SMOKE, LAMP, MUSIC, USED],
  "The large playroom of the children upstairs": [WARM, DAMP, LAMP, MUSIC, USED],
  Shed: [],
};

export interface Look {
  readonly words: boolean;
  readonly scale: number;
  readonly language: "en" | "nl";
  readonly theme?: string;
}

export async function house(
  page: Page,
  { words, scale, language, theme = "black" }: Look,
  rooms = ROOMS,
) {
  await openDemo(page, `?house=empty&lang=${language}&theme=${theme}`);
  await page.evaluate(
    ([rooms, look]) => {
      const root = document.querySelector("snugboard-demo-root") as unknown as {
        home: { revision: number; settings: { look: object } };
        updateComplete: Promise<unknown>;
      };
      const names = Object.keys(rooms);
      const things = names.flatMap((name, room) =>
        (rooms[name] ?? []).map(([domain, value, kind, unit], index) => {
          const id = `${domain}.r${room}_${index}`;
          const attributes = new Map<string, unknown>();
          if (kind !== undefined) attributes.set("device_class", kind);
          if (unit !== undefined) attributes.set("unit_of_measurement", unit);
          const state = { value, availability: "available", attributes, lastChanged: Date.now() };
          const plain = { deviceId: null, hidden: false, category: null, registered: true };
          return [
            id,
            { ...plain, id, domain, name: id, areaId: `r${room}`, iconName: null, state },
          ];
        }),
      ) as [string, object][];
      const no = { temperatureEntityId: null, humidityEntityId: null };
      const next = {
        connection: "connected",
        freshness: "live",
        revision: root.home.revision + 1,
        floors: new Map([["f", { id: "f", name: "Ground floor", level: 0 }]]),
        areas: new Map(
          names.map((name, i) => [`r${i}`, { id: `r${i}`, name, floorId: "f", ...no }]),
        ),
        entities: new Map(things),
        settings: { ...root.home.settings, look: { ...root.home.settings.look, ...look } },
      };
      root.home = { ...root.home, ...next };
      return root.updateComplete;
    },
    [rooms, { textScale: scale, wishes: words ? "extra_labels" : "" }] as const,
  );
  await expect(page.locator("snugboard-room-tile .tile")).toHaveCount(Object.keys(rooms).length);
  await page.evaluate(() => document.fonts.ready);
}

/** Every line of text and every sign that somebody sees, per tile, in whole parts of a pixel. */
export const tiles = (page: Page) =>
  page.locator("snugboard-room-tile").evaluateAll((all) =>
    all.map((tile) => {
      const root = tile.shadowRoot as ShadowRoot;
      const box = (rect: DOMRect) => ({
        left: rect.left,
        right: rect.right,
        top: rect.top,
        bottom: rect.bottom,
      });
      const lines = (element: Element | null) => {
        if (element === null) return [];
        const found: ReturnType<typeof box>[] = [];
        const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
        while (walker.nextNode()) {
          if (walker.currentNode.textContent?.trim() === "") continue;
          const range = document.createRange();
          range.selectNode(walker.currentNode);
          for (const rect of Array.from(range.getClientRects()))
            if (rect.width > 1 && rect.height > 1) found.push(box(rect));
        }
        return found;
      };
      const signs = (query: string) =>
        Array.from(root.querySelectorAll(query))
          .filter((sign) => sign.getBoundingClientRect().width > 1)
          .map((sign) => box(sign.getBoundingClientRect()));
      return {
        room: root.querySelector(".name")?.textContent?.trim() ?? "",
        tile: box((root.querySelector(".tile") as Element).getBoundingClientRect()),
        name: lines(root.querySelector(".name")),
        temp: lines(root.querySelector(".temp")),
        pill: signs(".state-pill"),
        lone: signs(".signs > .sb-icon, .signs > .dot"),
        corner: signs(".lamp-icon .sb-icon"),
        damp: signs(".damp .sb-icon").concat(lines(root.querySelector(".damp"))),
        /** The lamp button that is a sign: alone, or with its word. */
        lamp: signs(".lamp-icon, .lamp.unit"),
        press: signs(".lamp"),
        units: Array.from(root.querySelectorAll(".unit")).map((unit) => ({
          word: unit.textContent?.trim() ?? "",
          all: box(unit.getBoundingClientRect()),
          sign: box((unit.firstElementChild as Element).getBoundingClientRect()),
          lines: lines(unit),
        })),
      };
    }),
  );

export type Box = Awaited<ReturnType<typeof tiles>>[number]["tile"];
export const over = (a: Box, b: Box) =>
  a.left < b.right - 0.5 &&
  b.left < a.right - 0.5 &&
  a.top < b.bottom - 0.5 &&
  b.top < a.bottom - 0.5;
/** The box around all of them. */
export const around = (all: readonly Box[]): Box => ({
  left: Math.min(...all.map(({ left }) => left)),
  right: Math.max(...all.map(({ right }) => right)),
  top: Math.min(...all.map(({ top }) => top)),
  bottom: Math.max(...all.map(({ bottom }) => bottom)),
});
export const middle = ({ top, bottom }: Box) => (top + bottom) / 2;
