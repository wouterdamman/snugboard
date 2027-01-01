// What a room tile shows, worked out from the model of a snapshot (src/data). Pure functions, no
// DOM. Every name and state in the snapshot is hostile input: this file only compares and counts,
// it never builds markup or styles from them.

import { modelOf } from "../data/cache.ts";
import { countedLights } from "../data/groups.ts";
import { meaning } from "../data/meaning.ts";
import { numberAttr } from "../data/number-attr.ts";
import { type SecurityLevel, securityLevel, speaksOnTile } from "../data/security.ts";
import type { Item, RoomReading } from "../data/types.ts";
import type { StateName } from "../design/state-cues.ts";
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
  /** Something in the room measures the temperature, also when it says nothing now. */
  readonly thermometer: boolean;
  readonly humidity: number | null;
  /** Some room of the house has a humidity: then every narrow tile keeps a line for it. */
  readonly damp: boolean;
  readonly lightsOn: number;
  /** A motion, occupancy or presence sensor reports it now, on live data. False says nothing. */
  readonly motion: boolean;
  /** Media plays in the room now, on live data. */
  readonly playing: boolean;
  /** The ring: a sensor reports it, a lamp is on or media plays (decision 0025). Never on old data. */
  readonly inUse: boolean;
  /** The lights that the tile may switch: with a state that is not "unavailable", and none that asks first. */
  readonly lightIds: readonly string[];
  /** A light that could be switched asks first, so a tap on the tile leaves it alone. */
  readonly someAsk: boolean;
  /** Lights that are unavailable or have no state. They get no call, and the tile says so. */
  readonly lightsUnavailable: number;
  /** Why: something is open, something else needs a look, or what is watched does not report. */
  readonly attention: "open" | "look" | "sensor" | null;
  /** The data is old and the room has something to watch, so its calm state is not known now. */
  readonly notKnown: boolean;
  readonly connection: HomeSnapshot["connection"];
  readonly freshness: HomeSnapshot["freshness"];
}

/** What stands open, or moves: "Open" is true for it. A lock or a vibration only needs a look. */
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
    thermometer: false,
    humidity: null,
    damp: false,
    lightsOn: 0,
    motion: false,
    playing: false,
    inUse: false,
    lightIds: [] as readonly string[],
    someAsk: false,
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
  const model = modelOf(home);
  const room = model.rooms.get(areaId);
  const items = room?.items ?? [];
  const lights = countedLights(items, model);
  const lightsOn = lights.filter((i) => meaning(i) === "on");
  const callable = lights.filter(
    (i) => i.entity.state !== null && i.entity.state.availability !== "unavailable",
  );
  const fresh = home.connection === "connected" && home.freshness === "live";
  // Somebody can say what makes the room light up (contract 2.5a), also something from elsewhere.
  const by = home.settings?.rooms.get(areaId)?.inUseBy;
  const signs =
    by === undefined
      ? items
      : by.map((id) => model.items.get(id)).filter((i): i is Item => i !== undefined);
  const motion = fresh && signs.some((i) => i.kind === "motion" && meaning(i) === "detected");
  const playing = fresh && signs.some((i) => i.kind === "media" && PLAYS.includes(meaning(i)));
  const common = {
    name: room?.name ?? "",
    temperature: room === undefined ? null : temperatureOf(room.temperature, home.temperatureUnit),
    kelvin: unitOf(room?.temperature.item) === "K",
    thermometer:
      room?.temperature.item != null || home.areas.get(areaId)?.temperatureEntityId != null,
    humidity: numberOf(room?.humidity.item?.entity, HUMIDITY_LIMITS),
    damp: Array.from(model.rooms.values()).some((its) => its.humidity.item !== null),
    lightsOn: lightsOn.length,
    motion,
    playing,
    inUse:
      motion ||
      playing ||
      (fresh && (by === undefined ? lightsOn.length > 0 : signs.some((i) => meaning(i) === "on"))),
    // One that asks first is not for the tile, and neither is any until we know which those are.
    lightIds:
      home.settings?.safety === null ? [] : callable.filter((i) => !i.deliberate).map((i) => i.id),
    someAsk: callable.some((i) => i.deliberate),
    lightsUnavailable: lights.length - callable.length,
    connection: home.connection,
    freshness: home.freshness,
  };

  let state: RoomState;
  let attention: RoomSummary["attention"] = null;
  const live = items.filter(reports);
  // What watches over the house is judged over every item of the room, hidden or not: a hidden smoke
  // detector that goes off must still raise the alarm. How bad each one is comes from the rule of the
  // security page, so the tile, the page and the cards cannot disagree. `speaksOnTile` has the one
  // exception.
  const watched = (room?.safety ?? [])
    .filter(speaksOnTile)
    .map((i) => ({ item: i, level: securityLevel(i, fresh) }));
  const some = (level: SecurityLevel) => watched.some((w) => w.level === level);
  if (room === undefined || (items.length === 0 && watched.length === 0)) state = "empty";
  else if (some("alarm")) state = "alarm";
  else if (live.length === 0 && watched.every((w) => w.level === "silent")) state = "unavailable";
  else if (some("silent")) {
    // A watched sensor that says nothing we know is never "fine": the room must not say Off or on.
    state = "attention";
    attention = "sensor";
  } else if (some("open")) {
    state = "attention";
    attention = watched.some((w) => w.level === "open" && NOT_CLOSED.includes(meaning(w.item)))
      ? "open"
      : "look";
  } else if (lights.length > 0 && lights.every((i) => !speaks(i))) {
    // No light of the room reports, so "Off" would be a guess.
    state = "unavailable";
  } else if (lightsOn.length > 0) state = "on";
  else state = "off";
  // "Off" says that nothing needs attention. On old data nobody knows that about a door.
  const notKnown = some("unsure") && (state === "on" || state === "off");
  if (notKnown) state = "unavailable";
  return { ...common, state, attention, notKnown };
}

/** Only lights are switched from a tile. Locks, covers and alarm panels are shown, never toggled. */
export function switchableLights(summary: RoomSummary): readonly string[] {
  return summary.lightIds.filter((id) => id.startsWith("light."));
}
