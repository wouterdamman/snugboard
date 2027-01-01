// The demo with controls (docs/contracts/3.3a-controls.md): invented helpers, scripts and scenes, on the page of
// the first room and in a row on Home. Fetched only when the address asks for it, so no other visit pays.
import type { Entity } from "../src/home/types.ts";
import type { DemoHouse } from "./types.ts";

type Layer = Record<string, unknown>;

/** An hour before the demo starts. Not from clock.ts: that would put it in a file of its own for every visit. */
const EARLIER = Date.UTC(2026, 11, 29, 5);

export const thing = (
  id: string,
  name: string,
  value: string,
  attributes: Layer = {},
  more: Partial<Entity> = {},
): Entity => ({
  id,
  domain: id.split(".")[0] ?? "",
  name,
  deviceId: null,
  areaId: null,
  hidden: false,
  category: null,
  registered: true,
  iconName: null,
  state: {
    value,
    availability: value === "unavailable" || value === "unknown" ? value : "available",
    attributes: new Map(Object.entries(attributes)),
    lastChanged: EARLIER,
  },
  ...more,
});

const THINGS: readonly Entity[] = [
  thing("input_boolean.demo_guests", "Guests are staying", "off"),
  thing("scene.demo_film", "Film night", "2026-12-28T19:30:00+00:00", {
    entity_id: ["light.demo_gone"],
  }),
  thing("script.demo_garden", "Water the garden", "off", { mode: "single" }),
  thing("input_select.demo_mode", "House mode", "At home", {
    options: ["At home", "Away", "Holiday", "Only the cat is at home"],
  }),
  thing("input_number.demo_evening", "Evening temperature", "19.5", {
    min: 15,
    max: 23,
    step: 0.5,
    unit_of_measurement: "\u00b0C",
  }),
  thing("button.demo_filter", "The filter was cleaned", "unknown"),
  thing("automation.demo_blinds", "Blinds follow the sun", "on"),
  thing("number.demo_power", "Most power to charge with", "3680", {
    min: 1380,
    max: 11000,
    step: 0.0001,
    unit_of_measurement: "W",
  }),
  thing("select.demo_silent", "Program of the dryer", "unavailable", { options: ["cotton"] }),
  thing("input_select.demo_strange", "<b>A strange list</b>", "one", {
    options: ["two", "<img src=x>", "\u202eright to left", "", 4, "a".repeat(300)],
  }),
  thing("input_select.demo_long", "Hour of the alarm clock", "7 o'clock", {
    options: Array.from({ length: 12 }, (_, hour) => `${hour + 1} o'clock`),
  }),
];
/** The choices of the house: what need not ask, and which scripts ask as everything of their kind. */
export const NOT_ASKED = ["scene.demo_film", "button.demo_filter"];

/** The house with these things. They are in no room, like most scripts and helpers. */
export const withControls = (house: DemoHouse): DemoHouse => ({
  ...house,
  entities: [...house.entities, ...THINGS],
});

export function controlsFor(house: DemoHouse): Layer {
  const ids = THINGS.map(({ id }) => id);
  const rooms: Layer = Object.create(null);
  const [room] = house.areas;
  if (room !== undefined) rooms[room.id] = { extra_items: ids };
  return { rooms, modules: { controls: { on: true, items: ids.slice(0, 5) } } };
}
