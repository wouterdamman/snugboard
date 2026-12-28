// The huge demo house: 2,000 invented entities, for the speed budget (PROJECT.md 5.4).
// Names are generated and generic ("Light 345", "Room 12", "Device 87"). Every value
// comes from one seeded generator, so a seed always gives the same house. Nothing
// here reads the clock or Math.random.
import type { Area, Device, Entity, EntityState, Floor } from "../../src/home/types.ts";
import { createHistory } from "../history.ts";
import { createRandom, type Random } from "../random.ts";
import type { DemoHouse } from "../types.ts";

const DEFAULT_SEED = 2000;
/** A fixed time for every "last changed", so the house is the same on every call. */
const LAST_CHANGED = Date.UTC(2026, 11, 28, 6, 0, 0);

const FLOOR_COUNT = 6;
const AREA_COUNT = 60;
const DEVICE_COUNT = 300;
/** Share of the entities that belong to a device, and that sit in an area themselves. */
const DEVICE_SHARE = 0.7;
const AREA_SHARE = 0.3;
/** Domains whose states must stay usable, so the targets of the contract always exist. */
const KEPT_AVAILABLE: readonly string[] = ["lock", "alarm_control_panel", "group", "scene"];

interface Plan {
  readonly domain: string;
  readonly count: number;
  /** The word in the generated names: "Light" gives "Light 345" and "light.light_345". */
  readonly label: string;
}

/** How many entities of each domain. The sum is exactly 2,000. */
const PLAN: readonly Plan[] = [
  { domain: "light", count: 460, label: "Light" },
  { domain: "switch", count: 220, label: "Plug" },
  { domain: "sensor", count: 616, label: "Sensor" },
  { domain: "binary_sensor", count: 360, label: "Contact" },
  { domain: "cover", count: 120, label: "Blind" },
  { domain: "climate", count: 40, label: "Thermostat" },
  { domain: "lock", count: 30, label: "Lock" },
  { domain: "alarm_control_panel", count: 4, label: "Alarm" },
  { domain: "media_player", count: 40, label: "Speaker" },
  { domain: "camera", count: 30, label: "Camera" },
  { domain: "fan", count: 60, label: "Fan" },
  { domain: "vacuum", count: 10, label: "Vacuum" },
  { domain: "group", count: 6, label: "Group" },
  { domain: "scene", count: 4, label: "Scene" },
];

/** What one entity looks like before its placement and special states are chosen. */
interface Shape {
  readonly value: string;
  readonly attributes: Record<string, unknown>;
  readonly icon: string;
  readonly diagnostic: boolean;
}

function plain(value: string, attributes: Record<string, unknown>, icon: string): Shape {
  return { value, attributes, icon, diagnostic: false };
}

function onOff(rng: Random): string {
  return rng.next() < 0.5 ? "on" : "off";
}

function sensorShape(rng: Random): Shape {
  const kind = rng.pick(["temperature", "humidity", "power", "battery", "signal"]);
  if (kind === "temperature") {
    return plain(
      (rng.int(150, 280) / 10).toFixed(1),
      { device_class: "temperature", unit_of_measurement: "°C" },
      "mdi:thermometer",
    );
  }
  if (kind === "humidity") {
    return plain(
      String(rng.int(30, 70)),
      { device_class: "humidity", unit_of_measurement: "%" },
      "mdi:water-percent",
    );
  }
  if (kind === "power") {
    return plain(
      String(rng.int(0, 2400)),
      { device_class: "power", unit_of_measurement: "W" },
      "mdi:flash",
    );
  }
  if (kind === "battery") {
    return plain(
      String(rng.int(5, 100)),
      { device_class: "battery", unit_of_measurement: "%" },
      "mdi:battery",
    );
  }
  return {
    ...plain(String(rng.int(-95, -40)), { unit_of_measurement: "dBm" }, "mdi:wifi"),
    diagnostic: true,
  };
}

function binarySensorShape(rng: Random): Shape {
  const deviceClass = rng.pick([
    "door",
    "window",
    "motion",
    "smoke",
    "moisture",
    "occupancy",
    "connectivity",
    "problem",
  ]);
  return {
    value: onOff(rng),
    attributes: { device_class: deviceClass },
    icon: `mdi:${deviceClass}`,
    diagnostic: deviceClass === "connectivity",
  };
}

/** Every 20th cover is a garage door, so garage doors are always present. */
function coverShape(rng: Random, index: number): Shape {
  if (index % 20 === 0) {
    const position = rng.pick([0, 100]);
    return plain(
      position === 0 ? "closed" : "open",
      { device_class: "garage", current_position: position },
      "mdi:garage",
    );
  }
  const position = rng.int(0, 100);
  return plain(
    position === 0 ? "closed" : "open",
    { device_class: "blind", current_position: position },
    "mdi:blinds",
  );
}

function groupShape(rng: Random, lightIds: readonly string[]): Shape {
  const wanted = rng.int(3, 8);
  const members: string[] = [];
  while (members.length < wanted) {
    const id = rng.pick(lightIds);
    if (!members.includes(id)) members.push(id);
  }
  return plain(onOff(rng), { entity_id: members }, "mdi:lightbulb-group");
}

/** A scene that switches on two lamps and sets a lock. */
function sceneShape(rng: Random, lightIds: readonly string[], lockIds: readonly string[]): Shape {
  const members = [rng.pick(lightIds), rng.pick(lightIds), rng.pick(lockIds)];
  return plain("2026-01-01T00:00:00+00:00", { entity_id: members }, "mdi:weather-night");
}

function shapeOf(
  rng: Random,
  domain: string,
  index: number,
  lightIds: readonly string[],
  lockIds: readonly string[],
): Shape {
  switch (domain) {
    case "light": {
      const on = rng.next() < 0.4;
      return plain(on ? "on" : "off", on ? { brightness: rng.int(1, 255) } : {}, "mdi:lightbulb");
    }
    case "switch":
      return plain(onOff(rng), {}, "mdi:power-socket-eu");
    case "sensor":
      return sensorShape(rng);
    case "binary_sensor":
      return binarySensorShape(rng);
    case "cover":
      return coverShape(rng, index);
    case "climate":
      return plain(
        rng.pick(["off", "heat", "cool", "auto"]),
        {
          hvac_modes: ["off", "heat", "cool", "auto"],
          temperature: rng.int(18, 24),
          current_temperature: rng.int(170, 260) / 10,
        },
        "mdi:thermostat",
      );
    case "lock":
      return plain(
        rng.pick(["locked", "unlocked"]),
        { battery_level: rng.int(10, 100) },
        "mdi:lock",
      );
    case "alarm_control_panel":
      return plain(
        rng.pick(["disarmed", "armed_home", "armed_away"]),
        { code_arm_required: false },
        "mdi:shield-home",
      );
    case "media_player":
      return plain(
        rng.pick(["playing", "paused", "idle", "off"]),
        {
          volume_level: rng.int(0, 100) / 100,
          source: rng.pick(["Input 1", "Input 2", "Streaming"]),
        },
        "mdi:speaker",
      );
    case "camera":
      return plain(
        rng.pick(["idle", "recording", "streaming"]),
        { motion_detection: rng.next() < 0.7 },
        "mdi:cctv",
      );
    case "fan": {
      const on = rng.next() < 0.5;
      return plain(
        on ? "on" : "off",
        { percentage: on ? rng.int(1, 100) : 0, preset_modes: ["low", "high"] },
        "mdi:fan",
      );
    }
    case "vacuum":
      return plain(
        rng.pick(["docked", "cleaning", "returning"]),
        { battery_level: rng.int(20, 100) },
        "mdi:robot-vacuum",
      );
    case "group":
      return groupShape(rng, lightIds);
    case "scene":
      return sceneShape(rng, lightIds, lockIds);
    default:
      throw new RangeError(`no shape for domain ${domain}`);
  }
}

function availabilityOf(value: string): EntityState["availability"] {
  if (value === "unavailable") return "unavailable";
  if (value === "unknown") return "unknown";
  return "available";
}

function stateOf(value: string | null, attributes: Record<string, unknown>): EntityState | null {
  if (value === null) return null;
  return {
    value,
    availability: availabilityOf(value),
    attributes: new Map<string, unknown>(Object.entries(attributes)),
    lastChanged: LAST_CHANGED,
  };
}

function makeFloors(): Floor[] {
  const floors: Floor[] = [];
  for (let i = 0; i < FLOOR_COUNT; i += 1) {
    floors.push({ id: `floor-${i + 1}`, name: `Floor ${i + 1}`, level: i });
  }
  return floors;
}

function makeDevices(rng: Random): Device[] {
  const devices: Device[] = [];
  for (let k = 1; k <= DEVICE_COUNT; k += 1) {
    devices.push({
      id: `device-${k}`,
      name: `Device ${k}`,
      areaId: `room-${rng.int(1, AREA_COUNT)}`,
    });
  }
  return devices;
}

function makeEntities(rng: Random): Entity[] {
  const entities: Entity[] = [];
  const lightIds: string[] = [];
  const lockIds: string[] = [];
  let number = 0;
  for (const plan of PLAN) {
    for (let index = 0; index < plan.count; index += 1) {
      number += 1;
      const id = `${plan.domain}.${plan.label.toLowerCase()}_${number}`;
      const shape = shapeOf(rng, plan.domain, index, lightIds, lockIds);
      // Every roll is drawn, in the same order, so a seed always gives the same house.
      const special = rng.next();
      const hasDevice = rng.next() < DEVICE_SHARE;
      const deviceNo = rng.int(1, DEVICE_COUNT);
      const hasArea = rng.next() < AREA_SHARE;
      const areaNo = rng.int(1, AREA_COUNT);
      const hidden = rng.next() < 0.03;
      const registered = rng.next() >= 0.02;

      let value: string | null = shape.value;
      if (!KEPT_AVAILABLE.includes(plan.domain)) {
        if (special < 0.02) value = "unavailable";
        else if (special < 0.03) value = "unknown";
        else if (special < 0.035) value = null;
      }
      const attributes = value === "unavailable" || value === "unknown" ? {} : shape.attributes;

      if (plan.domain === "light") lightIds.push(id);
      if (plan.domain === "lock") lockIds.push(id);
      entities.push({
        id,
        domain: plan.domain,
        name: `${plan.label} ${number}`,
        deviceId: registered && hasDevice ? `device-${deviceNo}` : null,
        areaId: registered && hasArea ? `room-${areaNo}` : null,
        hidden,
        category: shape.diagnostic ? "diagnostic" : null,
        registered,
        iconName: shape.icon,
        state: stateOf(value, attributes),
      });
    }
  }
  return entities;
}

function makeAreas(entities: readonly Entity[]): Area[] {
  // The first available sensor of each kind that sits in a room is the room's sensor.
  const temperatures = new Map<string, string>();
  const humidities = new Map<string, string>();
  for (const entity of entities) {
    const state = entity.state;
    if (entity.domain !== "sensor" || entity.areaId === null || state === null) continue;
    if (state.availability !== "available") continue;
    const deviceClass = state.attributes.get("device_class");
    if (deviceClass === "temperature" && !temperatures.has(entity.areaId)) {
      temperatures.set(entity.areaId, entity.id);
    }
    if (deviceClass === "humidity" && !humidities.has(entity.areaId)) {
      humidities.set(entity.areaId, entity.id);
    }
  }
  const perFloor = AREA_COUNT / FLOOR_COUNT;
  const areas: Area[] = [];
  for (let k = 1; k <= AREA_COUNT; k += 1) {
    const id = `room-${k}`;
    areas.push({
      id,
      name: `Room ${k}`,
      floorId: `floor-${Math.floor((k - 1) / perFloor) + 1}`,
      temperatureEntityId: temperatures.get(id) ?? null,
      humidityEntityId: humidities.get(id) ?? null,
    });
  }
  return areas;
}

/** A new, equal house on every call with the same seed. The history answers from the same seed. */
export function createHugeHouse(seed: number = DEFAULT_SEED): DemoHouse {
  const rng = createRandom(seed);
  const floors = makeFloors();
  const devices = makeDevices(rng);
  const entities = makeEntities(rng);
  return {
    id: "huge",
    seed,
    floors,
    areas: makeAreas(entities),
    devices,
    entities,
    history: createHistory(seed, entities),
  };
}
