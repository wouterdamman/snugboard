// A family house with Dutch names: three floors, sixteen rooms with a lamp, a temperature and some with a humidity,
// heating, speakers of which two play together, a garage door and machines that run. For Home with modules
// (docs/contracts/3.2-modules.md). Everything is invented. Fetched only when the address asks for it.
import type { Area, Entity, Floor } from "../../src/home/types.ts";
import { createHistory } from "../history.ts";
import type { DemoHouse } from "../types.ts";

const SEED = 20270101;
const CHANGED = Date.UTC(2026, 11, 29, 5, 30);

type Attributes = Readonly<Record<string, unknown>>;

const entity = (
  id: string,
  name: string,
  value: string,
  areaId: string | null,
  attributes: Attributes = {},
  more: Partial<Entity> = {},
): Entity => ({
  id,
  domain: id.slice(0, id.indexOf(".")),
  name,
  deviceId: null,
  areaId,
  hidden: false,
  category: null,
  registered: true,
  iconName: null,
  state: {
    value,
    availability: "available",
    attributes: new Map(Object.entries(attributes)),
    lastChanged: CHANGED,
  },
  ...more,
});

/** The name of a room, its floor, the temperature, the humidity, its lamps and how many of them are on. */
type Room = readonly [
  name: string,
  floor: string,
  temperature: number | null,
  humidity: number | null,
  lamps: number,
  on: number,
];
const ROOMS: readonly Room[] = [
  ["Woonkamer", "beneden", 20.8, 46, 4, 2],
  ["Keuken", "beneden", 21.3, 51, 3, 2],
  ["Eetkamer", "beneden", 20.6, null, 1, 0],
  ["Hal", "beneden", 18.4, 49, 1, 0],
  ["Bijkeuken", "beneden", 19.1, null, 1, 0],
  ["Garage", "beneden", 12.5, 62, 2, 0],
  ["Tuin", "beneden", 7.2, null, 2, 1],
  ["Slaapkamer", "boven", 17.9, 53, 2, 0],
  ["Kinderkamer", "boven", 19.5, 50, 2, 0],
  ["Badkamer", "boven", 21.7, 68, 2, 1],
  ["Werkkamer", "boven", 20.2, 44, 2, 0],
  ["Overloop", "boven", null, null, 1, 0],
  ["Logeerkamer", "zolder", 16.8, 55, 1, 0],
  ["Wasruimte", "zolder", 19.9, 58, 1, 0],
  ["Berging", "zolder", 15.1, null, 1, 0],
  ["Zolder", "zolder", 16.2, 57, 1, 0],
];
const FLOORS: readonly Floor[] = [
  { id: "beneden", name: "Beneden", level: 0 },
  { id: "boven", name: "Boven", level: 1 },
  { id: "zolder", name: "Zolder", level: 2 },
];

const key = (name: string) => name.toLowerCase();

/** Pause, volume, mute, previous, next, off, play and playing together. */
const SPEAKER = 1 + 4 + 8 + 16 + 32 + 16384 + 524288;
const TOGETHER = ["media_player.woonkamer", "media_player.keuken"];
const speaker = (name: string, value: string, more: Attributes) =>
  entity(
    `media_player.${key(name)}`,
    `Speaker ${key(name)}`,
    value,
    key(name),
    { supported_features: SPEAKER, device_class: "speaker", is_volume_muted: false, ...more },
    { platform: "sonos" },
  );
const SONG = {
  media_title: "Ochtendlicht",
  media_artist: "De Verzonnen Band",
  entity_picture: "/local/demo/cover.svg",
  group_members: TOGETHER,
};

export function createFamilyHouse(): DemoHouse {
  const areas: readonly Area[] = ROOMS.map(([name, floorId, temperature, humidity]) => ({
    id: key(name),
    name,
    floorId,
    temperatureEntityId: temperature === null ? null : `sensor.${key(name)}_temperatuur`,
    humidityEntityId: humidity === null ? null : `sensor.${key(name)}_vocht`,
  }));
  const entities: Entity[] = [];
  for (const [name, , temperature, humidity, lamps, on] of ROOMS) {
    const id = key(name);
    for (let at = 0; at < lamps; at += 1)
      entities.push(
        entity(`light.${id}_${at + 1}`, `Lamp ${at + 1}`, at < on ? "on" : "off", id, {
          supported_color_modes: ["brightness"],
          ...(at < on ? { brightness: 180 } : {}),
        }),
      );
    if (temperature !== null)
      entities.push(
        entity(`sensor.${id}_temperatuur`, "Temperatuur", String(temperature), id, {
          device_class: "temperature",
          unit_of_measurement: "\u00b0C",
        }),
      );
    if (humidity !== null)
      entities.push(
        entity(`sensor.${id}_vocht`, "Vochtigheid", String(humidity), id, {
          device_class: "humidity",
          unit_of_measurement: "%",
        }),
      );
  }
  entities.push(
    entity("climate.verwarming", "Verwarming", "heat", "woonkamer", {
      supported_features: 1,
      current_temperature: 20.8,
      temperature: 21,
      min_temp: 7,
      max_temp: 30,
      target_temp_step: 0.5,
      hvac_modes: ["off", "heat"],
      hvac_action: "heating",
    }),
    speaker("Woonkamer", "playing", { ...SONG, volume_level: 0.34 }),
    speaker("Keuken", "playing", { ...SONG, volume_level: 0.22 }),
    speaker("Badkamer", "idle", { volume_level: 0.3, group_members: ["media_player.badkamer"] }),
    entity("cover.garagedeur", "Garagedeur", "closed", "garage", {
      device_class: "garage",
      supported_features: 11,
    }),
    entity("binary_sensor.voordeur", "Voordeur", "off", "hal", { device_class: "door" }),
    entity("binary_sensor.keukenraam", "Keukenraam", "off", "keuken", { device_class: "window" }),
    entity("binary_sensor.rookmelder_keuken", "Rookmelder keuken", "off", "keuken", {
      device_class: "smoke",
    }),
    entity("binary_sensor.rookmelder", "Rookmelder", "off", "overloop", { device_class: "smoke" }),
    entity("binary_sensor.hal_beweging", "Beweging", "on", "hal", { device_class: "motion" }),
    entity(
      "sensor.wasmachine",
      "Wasmachine",
      "42",
      "wasruimte",
      { device_class: "duration", unit_of_measurement: "min" },
      { iconName: "mdi:washing-machine" },
    ),
    entity(
      "sensor.vaatwasser",
      "Vaatwasser",
      "1",
      "keuken",
      { device_class: "duration", unit_of_measurement: "h" },
      { iconName: "mdi:dishwasher" },
    ),
    entity(
      "sensor.auto_laden",
      "Auto laadt",
      "3.7",
      "garage",
      { device_class: "power", unit_of_measurement: "kW" },
      { iconName: "mdi:car-electric" },
    ),
    entity("sensor.afval", "Afval", "Papier, morgen", "tuin", {}, { iconName: "mdi:trash-can" }),
    entity("vacuum.stofzuiger", "Stofzuiger", "cleaning", "woonkamer", {
      supported_features: 8192 + 4 + 8 + 16,
      battery_level: 76,
    }),
    entity("script.alles_uit", "Alles klaar voor de nacht", "off", null, { mode: "single" }),
    entity("weather.thuis", "Weer", "partlycloudy", null, {
      temperature: 7,
      temperature_unit: "\u00b0C",
    }),
  );
  return {
    id: "family",
    seed: SEED,
    floors: FLOORS,
    areas,
    devices: [],
    entities,
    history: createHistory(SEED, entities),
  };
}

/** What is on Home in this house: rows for what runs, and the things to operate in the order of the sketch. */
export const FAMILY_MODULES = {
  media: { on: true },
  greeting: { on: true, weather: ["weather.thuis"] },
  now: {
    on: true,
    lamps: true,
    rows: {
      was: { entity: "sensor.wasmachine", is_not: ["uit"], open: "room" },
      vaat: { entity: "sensor.vaatwasser", is_not: ["uit"], open: "room" },
      auto: { entity: "sensor.auto_laden", above: 0.1, open: "details" },
      muziek: {
        entity: "media_player.woonkamer",
        title: "Muziek in de woonkamer",
        open: "room",
      },
      stof: { entity: "vacuum.stofzuiger", open: "room" },
      garage: { entity: "cover.garagedeur", open: "security" },
      afval: { entity: "sensor.afval", is_not: ["geen"] },
    },
  },
  controls: {
    on: true,
    items: ["climate.verwarming", "media_player.woonkamer", "cover.garagedeur"],
    lamps: true,
  },
};
