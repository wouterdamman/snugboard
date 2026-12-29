// What a room tile shows, worked out from the model of a snapshot (src/data). Pure functions, no
// DOM. Every name and state in the snapshot is hostile input: this file only compares and counts,
// it never builds markup or styles from them.

import { modelOf } from "../data/cache.ts";
import { numberAttr } from "../data/features.ts";
import { countedLights } from "../data/groups.ts";
import type { ItemKind } from "../data/kinds.ts";
import { meaning } from "../data/meaning.ts";
import type { Item, RoomReading } from "../data/types.ts";
import type { StateName } from "../design/states.ts";
import { cleanName, parseDecimal } from "../home/text.ts";
import type { Entity, HomeSnapshot } from "../home/types.ts";

/** The states a room tile can be in, without focus (focus belongs to the person, not the room). */
export type RoomState = Exclude<StateName, "focus">;

export interface RoomSummary {
  readonly state: RoomState;
  /** Name of the area. Empty when the area is missing. */
  readonly name: string;
  readonly temperature: number | null;
  /** The temperature is in kelvin, which has no degree sign. */
  readonly kelvin: boolean;
  readonly humidity: number | null;
  readonly lightsOn: number;
  /** A motion, occupancy or presence sensor reports it now, on live data. False says nothing. */
  readonly motion: boolean;
  /** Media plays in the room now, on live data. */
  readonly playing: boolean;
  /** The ring: a sensor reports it, a lamp is on or media plays (decision 0025). Never on old data. */
  readonly inUse: boolean;
  /** The lights that can take a call: Home Assistant has a state for them that is not "unavailable". */
  readonly lightIds: readonly string[];
  /** Lights that are unavailable or have no state. They get no call, and the tile says so. */
  readonly lightsUnavailable: number;
  /** Why the room needs attention: something is open, or a watched sensor does not report. */
  readonly attention: "open" | "sensor" | null;
  /** The data is old and the room has something to watch, so its calm state is not known now. */
  readonly notKnown: boolean;
  readonly connection: HomeSnapshot["connection"];
  readonly freshness: HomeSnapshot["freshness"];
}

/** Binary sensors that raise the alarm when they are on. */
const ALARM_KINDS: readonly ItemKind[] = ["smoke", "co", "gas", "heat", "water_leak"];
/**
 * Things that ask for attention when they are open, as a binary sensor or as a cover. A garage door
 * and a gate count like a door: the room must not look fine while its garage is open.
 */
const OPEN_KINDS: readonly ItemKind[] = ["door", "window", "garage_door", "gate"];

/** A cover that is moving is not closed either. */
const NOT_CLOSED = ["open", "opening", "closing"];

/** The states of a media player that sounds, as its card says it. */
const PLAYS = ["playing", "buffering"];

interface Limits {
  readonly min: number;
  readonly max: number;
}

/** A room or a sauna, in degrees Celsius, Fahrenheit or kelvin. Anything else is a broken sensor. */
export const TEMPERATURE_LIMITS: Limits = { min: -100, max: 400 };
export const HUMIDITY_LIMITS: Limits = { min: 0, max: 100 };
/** In degrees Celsius. A sensor that nobody named can be in a fridge, a freezer or an oven. */
const ROOM_CELSIUS: Limits = { min: 10, max: 40 };

/** The value of a sensor, or null when it is not a plain decimal that can be true. */
function numberOf(entity: Entity | undefined, limits: Limits): number | null {
  if (entity === undefined || entity.state === null) return null;
  if (entity.state.availability !== "available") return null;
  const value = parseDecimal(entity.state.value);
  return value !== null && value >= limits.min && value <= limits.max ? value : null;
}

const unitOf = (item: Item | null | undefined) =>
  cleanName(item?.entity.state?.attributes.get("unit_of_measurement"));

function celsius(unit: unknown, value: number): number {
  if (unit === "K") return value - 273.15;
  return unit === "\u00b0F" ? ((value - 32) * 5) / 9 : value;
}

/** A thermostat reports in the unit of Home Assistant (`houseUnit`), a sensor in its own. */
function temperatureOf({ item, from }: RoomReading, houseUnit: unknown): number | null {
  if (item === null) return null;
  const thermostat = from === "thermostat";
  const value = !thermostat
    ? numberOf(item.entity, TEMPERATURE_LIMITS)
    : item.report === "live"
      ? numberAttr(item, "current_temperature", TEMPERATURE_LIMITS)
      : null;
  if (value === null || from === "named") return value;
  const degrees = celsius(thermostat ? houseUnit : unitOf(item), value);
  return degrees >= ROOM_CELSIUS.min && degrees <= ROOM_CELSIUS.max ? value : null;
}

const reports = (item: Item) => item.report === "live";
/** Reports a state that Home Assistant defines for its kind. Any other text claims nothing. */
const speaks = (item: Item) => meaning(item) !== "unreported";

export function summariseRoom(home: HomeSnapshot | undefined, areaId: string): RoomSummary {
  const base = {
    name: "",
    temperature: null,
    kelvin: false,
    humidity: null,
    lightsOn: 0,
    motion: false,
    playing: false,
    inUse: false,
    lightIds: [] as readonly string[],
    lightsUnavailable: 0,
    attention: null,
    notKnown: false,
  };
  if (home === undefined || home.freshness === "loading") {
    return {
      ...base,
      state: "loading",
      connection: home?.connection ?? "offline",
      freshness: "loading",
    };
  }
  const room = modelOf(home).rooms.get(areaId);
  const items = room?.items ?? [];
  const lights = countedLights(items);
  const lightsOn = lights.filter((i) => meaning(i) === "on");
  const callable = lights.filter(
    (i) => i.entity.state !== null && i.entity.state.availability !== "unavailable",
  );
  const fresh = home.connection === "connected" && home.freshness === "live";
  const motion = fresh && items.some((i) => i.kind === "motion" && meaning(i) === "detected");
  const playing = fresh && items.some((i) => i.kind === "media" && PLAYS.includes(meaning(i)));
  const common = {
    name: room?.name ?? "",
    temperature: room === undefined ? null : temperatureOf(room.temperature, home.temperatureUnit),
    kelvin: unitOf(room?.temperature.item) === "K",
    humidity: numberOf(room?.humidity.item?.entity, HUMIDITY_LIMITS),
    lightsOn: lightsOn.length,
    motion,
    playing,
    inUse: motion || playing || (fresh && lightsOn.length > 0),
    lightIds: callable.map((i) => i.id),
    lightsUnavailable: lights.length - callable.length,
    connection: home.connection,
    freshness: home.freshness,
  };

  let state: RoomState;
  let attention: RoomSummary["attention"] = null;
  const live = items.filter(reports);
  // Safety sensors are judged over every item of the room, hidden or not: a hidden smoke detector
  // that goes off must still raise the alarm.
  const sensors = (room?.safety ?? []).filter(
    (i) => i.entity.domain === "binary_sensor" || OPEN_KINDS.includes(i.kind),
  );
  const watched = sensors.filter(
    (i) => ALARM_KINDS.includes(i.kind) || OPEN_KINDS.includes(i.kind),
  );
  // A binary sensor without any state has no class either: it could be the smoke detector.
  const nameless = items.some(
    (i) => i.entity.domain === "binary_sensor" && i.entity.state === null,
  );
  // An unavailable binary sensor that arrives without a class could be the smoke detector too:
  // Home Assistant keeps the class of an unavailable entity when its registry knows one, so a
  // missing class means it knows none. `unknown` and a live state without a class are different:
  // Home Assistant really has no class for those, and the sensor says what it is.
  const classless = items.some((i) => {
    const state = i.entity.state;
    if (i.entity.domain !== "binary_sensor" || state === null) return false;
    const kind: unknown = state.attributes.get("device_class");
    return state.availability === "unavailable" && (typeof kind !== "string" || kind === "");
  });
  const alarming = sensors.some(
    (i) =>
      i.entity.domain === "binary_sensor" &&
      ALARM_KINDS.includes(i.kind) &&
      meaning(i) === "detected",
  );
  if (room === undefined || (items.length === 0 && room.safety.length === 0)) state = "empty";
  else if (alarming) state = "alarm";
  else if (live.length === 0 && watched.every((i) => !speaks(i))) state = "unavailable";
  else if (nameless || classless || watched.some((i) => !speaks(i))) {
    // A watched sensor that says nothing we know is never "fine": the room must not say Off or on.
    state = "attention";
    attention = "sensor";
  } else if (sensors.some((i) => OPEN_KINDS.includes(i.kind) && NOT_CLOSED.includes(meaning(i)))) {
    state = "attention";
    attention = "open";
  } else if (lights.length > 0 && lights.every((i) => !speaks(i))) {
    // No light of the room reports, so "Off" would be a guess.
    state = "unavailable";
  } else if (lightsOn.length > 0) state = "on";
  else state = "off";
  // "Off" says that nothing needs attention. On old data nobody knows that about a door.
  const notKnown = !fresh && watched.length > 0 && (state === "on" || state === "off");
  if (notKnown) state = "unavailable";
  return { ...common, state, attention, notKnown };
}

/** Only lights are switched from a tile. Locks, covers and alarm panels are shown, never toggled. */
export function switchableLights(summary: RoomSummary): readonly string[] {
  return summary.lightIds.filter((id) => id.startsWith("light."));
}
