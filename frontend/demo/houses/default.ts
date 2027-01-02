// The default demo house: an invented family home with generic names only. It has
// every entity type of phase 1 (cards 1.4 and 1.5) and the cases that the data
// layer must handle. Nothing here comes from a real home.
import type { Area, Availability, Device, Entity, Floor } from "../../src/home/types.ts";
import { createHistory } from "../history.ts";
import type { DemoHouse } from "../types.ts";

const SEED = 20261228;
/** A fixed moment that every "last changed" counts back from, so the house is the same on every call. */
const LAST_CHANGED = Date.UTC(2026, 11, 29, 6, 0, 0);

const MINUTE = 60_000;
/** Minutes before LAST_CHANGED for an entity that has no entry below: an ordinary, recent change. */
const DEFAULT_AGE_MINUTES = 90;
/**
 * How long ago each entity changed, so that the view shows the age rule: a door, a window, motion and
 * a lock always say it, a detector, an alarm panel, a temperature and a humidity only after a day,
 * and a device that says nothing says how long it has been quiet.
 */
const AGE_MINUTES: ReadonlyMap<string, number> = new Map([
  ["binary_sensor.front_door", 25],
  ["binary_sensor.bedroom_1_window", 180],
  ["binary_sensor.bedroom_2_window", 2900],
  ["binary_sensor.hall_motion", 8],
  ["binary_sensor.garage_motion", 600],
  ["binary_sensor.hall_smoke", 4320],
  ["binary_sensor.kitchen_carbon_monoxide", 2400],
  ["binary_sensor.bathroom_water_leak", 7200],
  ["binary_sensor.workshop_gas", 60],
  ["binary_sensor.workshop_heat", 1800],
  ["sensor.living_room_temperature", 12],
  ["sensor.living_room_humidity", 12],
  ["sensor.kitchen_temperature", 5],
  ["sensor.bedroom_1_temperature", 45],
  ["sensor.bedroom_1_humidity", 4300],
  ["lock.front_door", 240],
  ["lock.side_door", 2900],
  ["lock.shed", 8600],
  ["alarm_control_panel.home", 540],
  ["alarm_control_panel.workshop", 4400],
  ["cover.garage_door", 180],
  ["cover.side_gate", 300],
  ["binary_sensor.cellar_smoke", 420],
  ["binary_sensor.cellar_leak", 2900],
  ["binary_sensor.cellar_door", 20],
  ["lock.cellar_door", 3000],
]);

function lastChangedOf(id: string): number {
  return LAST_CHANGED - (AGE_MINUTES.get(id) ?? DEFAULT_AGE_MINUTES) * MINUTE;
}

type Value = string | number | boolean | readonly string[];

interface Spec {
  readonly id: string;
  readonly name: string;
  /** The raw state. Null means the registry has the entity but Home Assistant has no state. */
  readonly state: string | null;
  readonly device?: string;
  readonly area?: string;
  readonly attributes?: Readonly<Record<string, Value>>;
  readonly icon?: string;
  readonly hidden?: boolean;
  readonly diagnostic?: boolean;
  readonly unregistered?: boolean;
}

function availabilityOf(value: string): Availability {
  if (value === "unavailable") return "unavailable";
  if (value === "unknown") return "unknown";
  return "available";
}

function toEntity(spec: Spec): Entity {
  const domain = spec.id.slice(0, spec.id.indexOf("."));
  const state =
    spec.state === null
      ? null
      : {
          value: spec.state,
          availability: availabilityOf(spec.state),
          attributes: new Map<string, unknown>(Object.entries(spec.attributes ?? {})),
          lastChanged: lastChangedOf(spec.id),
        };
  return {
    id: spec.id,
    domain,
    name: spec.name,
    deviceId: spec.device ?? null,
    areaId: spec.area ?? null,
    hidden: spec.hidden ?? false,
    category: spec.diagnostic === true ? "diagnostic" : null,
    registered: spec.unregistered !== true,
    iconName: spec.icon ?? null,
    state,
  };
}

function floorList(): readonly Floor[] {
  return [
    { id: "ground", name: "Ground floor", level: 0 },
    { id: "first", name: "First floor", level: 1 },
    { id: "outside", name: "Outside", level: null },
  ];
}

function areaList(): readonly Area[] {
  return [
    {
      id: "living-room",
      name: "Living room",
      floorId: "ground",
      temperatureEntityId: "sensor.living_room_temperature",
      humidityEntityId: "sensor.living_room_humidity",
    },
    {
      id: "kitchen",
      name: "Kitchen",
      floorId: "ground",
      temperatureEntityId: "sensor.kitchen_temperature",
      humidityEntityId: null,
    },
    {
      id: "hall",
      name: "Hall",
      floorId: "ground",
      temperatureEntityId: null,
      humidityEntityId: null,
    },
    {
      id: "bedroom-1",
      name: "Bedroom 1",
      floorId: "first",
      temperatureEntityId: "sensor.bedroom_1_temperature",
      humidityEntityId: "sensor.bedroom_1_humidity",
    },
    {
      id: "bedroom-2",
      name: "Bedroom 2",
      floorId: "first",
      temperatureEntityId: null,
      humidityEntityId: null,
    },
    {
      id: "bathroom",
      name: "Bathroom",
      floorId: "first",
      temperatureEntityId: null,
      humidityEntityId: null,
    },
    // An area without a floor.
    {
      id: "garage",
      name: "Garage",
      floorId: null,
      temperatureEntityId: null,
      humidityEntityId: null,
    },
    {
      id: "garden",
      name: "Garden",
      floorId: "outside",
      temperatureEntityId: null,
      humidityEntityId: null,
    },
  ];
}

function deviceList(): readonly Device[] {
  const rows: readonly (readonly [string, string, string | null])[] = [
    ["dev-living-lights", "Living room lights", "living-room"],
    ["dev-living-blinds", "Living room blinds", "living-room"],
    ["dev-living-thermostat", "Thermostat", "living-room"],
    ["dev-living-tv", "Living room TV", "living-room"],
    ["dev-living-climate", "Living room climate sensor", "living-room"],
    ["dev-kitchen-climate", "Kitchen climate sensor", "kitchen"],
    ["dev-kitchen-plug", "Kitchen plug", "kitchen"],
    ["dev-kitchen-co", "Kitchen CO alarm", "kitchen"],
    ["dev-hall-door", "Front door sensor", "hall"],
    ["dev-hall-lock", "Front door lock", "hall"],
    ["dev-hall-alarm", "Alarm panel", "hall"],
    ["dev-hall-vacuum", "Robot vacuum", "hall"],
    ["dev-hall-smoke", "Hall smoke alarm", "hall"],
    ["dev-hall-motion", "Hall motion sensor", "hall"],
    ["dev-bedroom-1-window", "Bedroom 1 window sensor", "bedroom-1"],
    ["dev-bedroom-1-climate", "Bedroom 1 climate sensor", "bedroom-1"],
    ["dev-bedroom-1-lamp", "Bedroom 1 lamp", "bedroom-1"],
    ["dev-bedroom-2-window", "Bedroom 2 window sensor", "bedroom-2"],
    ["dev-bathroom-fan", "Bathroom fan", "bathroom"],
    ["dev-bathroom-leak", "Bathroom water sensor", "bathroom"],
    ["dev-garage-door", "Garage door", "garage"],
    ["dev-garage-motion", "Garage motion sensor", "garage"],
    ["dev-garden-camera", "Garden camera", "garden"],
    ["dev-parent-1-phone", "Parent 1 phone", null],
  ];
  return rows.map(([id, name, areaId]) => ({ id, name, areaId }));
}

function entityList(): readonly Entity[] {
  const specs: readonly Spec[] = [
    // Lamps and lamp groups
    {
      id: "light.living_room_ceiling",
      name: "Living room ceiling",
      state: "on",
      device: "dev-living-lights",
      attributes: {
        brightness: 180,
        supported_color_modes: ["color_temp"],
        color_mode: "color_temp",
        color_temp_kelvin: 3000,
        min_color_temp_kelvin: 2000,
        max_color_temp_kelvin: 6500,
      },
      icon: "mdi:ceiling-light",
    },
    {
      id: "light.ground_floor_lamps",
      name: "Ground floor lamps",
      state: "on",
      area: "living-room",
      attributes: {
        entity_id: ["light.living_room_ceiling", "light.kitchen_counter", "light.hall"],
        supported_color_modes: ["brightness"],
        brightness: 150,
      },
      icon: "mdi:lightbulb-group",
    },
    {
      id: "light.kitchen_counter",
      name: "Kitchen counter",
      state: "off",
      area: "kitchen",
      attributes: { supported_color_modes: ["onoff"] },
      icon: "mdi:lightbulb",
    },
    { id: "light.hall", name: "Hall light", state: "off", area: "hall", icon: "mdi:lightbulb" },
    {
      id: "light.bedroom_1",
      name: "Bedroom 1 lamp",
      state: "on",
      device: "dev-bedroom-1-lamp",
      icon: "mdi:lamp",
    },
    {
      id: "light.bathroom",
      name: "Bathroom light",
      state: "off",
      area: "bathroom",
      icon: "mdi:lightbulb",
    },
    {
      id: "light.garage",
      name: "Garage light",
      state: "off",
      area: "garage",
      icon: "mdi:lightbulb",
    },
    // The area "garden-old" is not in the house: a deliberately dangling reference.
    {
      id: "light.garden_lamp",
      name: "Garden lamp",
      state: "off",
      area: "garden-old",
      icon: "mdi:lamp-outline",
    },
    // The old-style group, with members that are lights.
    {
      id: "group.all_lights",
      name: "All lights",
      state: "on",
      attributes: {
        entity_id: [
          "light.living_room_ceiling",
          "light.ground_floor_lamps",
          "light.kitchen_counter",
          "light.hall",
          "light.bedroom_1",
          "light.bathroom",
          "light.garage",
          "light.garden_lamp",
        ],
      },
    },
    // Switch, and a switch that is not in the registry
    {
      id: "switch.kitchen_plug",
      name: "Kitchen plug",
      state: "on",
      device: "dev-kitchen-plug",
      icon: "mdi:power-socket-eu",
    },
    { id: "switch.spare_socket", name: "Spare socket", state: "off", unregistered: true },
    // Covers: blinds and the garage door
    {
      id: "cover.living_room_blinds",
      name: "Living room blinds",
      state: "open",
      device: "dev-living-blinds",
      // 15 = open, close, set position, stop
      attributes: { device_class: "blind", current_position: 60, supported_features: 15 },
      icon: "mdi:blinds",
    },
    {
      id: "cover.garage_door",
      name: "Garage door",
      state: "closed",
      device: "dev-garage-door",
      // 11 = open, close, stop
      attributes: { device_class: "garage", current_position: 0, supported_features: 11 },
      icon: "mdi:garage",
    },
    // Door, window and motion sensors
    {
      id: "binary_sensor.front_door",
      name: "Front door",
      state: "off",
      device: "dev-hall-door",
      attributes: { device_class: "door" },
      icon: "mdi:door",
    },
    {
      id: "binary_sensor.bedroom_1_window",
      name: "Bedroom 1 window",
      state: "on",
      device: "dev-bedroom-1-window",
      attributes: { device_class: "window" },
      icon: "mdi:window-open",
    },
    {
      id: "binary_sensor.bedroom_2_window",
      name: "Bedroom 2 window",
      state: "off",
      device: "dev-bedroom-2-window",
      attributes: { device_class: "window" },
      icon: "mdi:window-closed",
    },
    {
      id: "binary_sensor.hall_motion",
      name: "Hall motion",
      state: "off",
      device: "dev-hall-motion",
      attributes: { device_class: "motion" },
      icon: "mdi:motion-sensor",
    },
    {
      id: "binary_sensor.garage_motion",
      name: "Garage motion",
      state: "on",
      device: "dev-garage-motion",
      attributes: { device_class: "motion" },
      icon: "mdi:motion-sensor",
    },
    // Smoke, carbon monoxide and water leak
    {
      id: "binary_sensor.hall_smoke",
      name: "Hall smoke",
      state: "off",
      device: "dev-hall-smoke",
      attributes: { device_class: "smoke" },
      icon: "mdi:smoke-detector",
    },
    {
      id: "binary_sensor.kitchen_carbon_monoxide",
      name: "Kitchen carbon monoxide",
      state: "off",
      device: "dev-kitchen-co",
      attributes: { device_class: "carbon_monoxide" },
      icon: "mdi:molecule-co",
    },
    {
      id: "binary_sensor.bathroom_water_leak",
      name: "Bathroom water leak",
      state: "off",
      device: "dev-bathroom-leak",
      attributes: { device_class: "moisture" },
      icon: "mdi:water-alert",
    },
    // Temperature and humidity
    {
      id: "sensor.living_room_temperature",
      name: "Living room temperature",
      state: "21.4",
      device: "dev-living-climate",
      attributes: { device_class: "temperature", unit_of_measurement: "°C" },
    },
    {
      id: "sensor.living_room_humidity",
      name: "Living room humidity",
      state: "48",
      device: "dev-living-climate",
      attributes: { device_class: "humidity", unit_of_measurement: "%" },
    },
    {
      id: "sensor.kitchen_temperature",
      name: "Kitchen temperature",
      state: "22.8",
      device: "dev-kitchen-climate",
      attributes: { device_class: "temperature", unit_of_measurement: "°C" },
    },
    {
      id: "sensor.bedroom_1_temperature",
      name: "Bedroom 1 temperature",
      state: "19.6",
      device: "dev-bedroom-1-climate",
      attributes: { device_class: "temperature", unit_of_measurement: "°C" },
    },
    {
      id: "sensor.bedroom_1_humidity",
      name: "Bedroom 1 humidity",
      state: "52",
      device: "dev-bedroom-1-climate",
      attributes: { device_class: "humidity", unit_of_measurement: "%" },
    },
    // Batteries: one of a device in a room, one of a phone that has no area
    {
      id: "sensor.bedroom_2_window_battery",
      name: "Bedroom 2 window battery",
      state: "87",
      device: "dev-bedroom-2-window",
      attributes: { device_class: "battery", unit_of_measurement: "%" },
    },
    {
      id: "sensor.parent_1_phone_battery",
      name: "Parent 1 phone battery",
      state: "64",
      device: "dev-parent-1-phone",
      attributes: { device_class: "battery", unit_of_measurement: "%" },
    },
    // Diagnostic, hidden, and the special states
    {
      id: "sensor.kitchen_sensor_signal",
      name: "Kitchen sensor signal",
      state: "-62",
      device: "dev-kitchen-climate",
      attributes: { unit_of_measurement: "dBm" },
      diagnostic: true,
    },
    {
      id: "sensor.hall_device_uptime",
      name: "Hall device uptime",
      state: "3412",
      area: "hall",
      attributes: { unit_of_measurement: "h" },
      hidden: true,
    },
    { id: "sensor.garage_counter", name: "Garage counter", state: null, area: "garage" },
    {
      id: "sensor.garden_rain_gauge",
      name: "Garden rain gauge",
      state: "unavailable",
      area: "garden",
      attributes: { unit_of_measurement: "mm" },
    },
    {
      id: "sensor.garden_soil_moisture",
      name: "Garden soil moisture",
      state: "unknown",
      area: "garden",
      attributes: { unit_of_measurement: "%" },
    },
    // Climate, media, camera
    {
      id: "climate.living_room_thermostat",
      name: "Living room thermostat",
      state: "heat",
      device: "dev-living-thermostat",
      // 17 = target temperature, preset mode
      attributes: {
        hvac_modes: ["off", "heat", "auto"],
        temperature: 21,
        current_temperature: 21.4,
        supported_features: 17,
        min_temp: 7,
        max_temp: 30,
        target_temp_step: 0.5,
        hvac_action: "heating",
        preset_modes: ["eco", "comfort", "away"],
        preset_mode: "comfort",
      },
      icon: "mdi:thermostat",
    },
    {
      id: "media_player.living_room_tv",
      name: "Living room TV",
      state: "paused",
      device: "dev-living-tv",
      // 20925 = pause, volume, mute, previous, next, turn on, turn off, stop, play
      attributes: {
        volume_level: 0.3,
        source: "Input 1",
        supported_features: 20925,
        is_volume_muted: false,
      },
      icon: "mdi:television",
    },
    {
      id: "camera.garden",
      name: "Garden camera",
      state: "idle",
      device: "dev-garden-camera",
      attributes: {
        motion_detection: true,
        entity_picture: "/api/camera_proxy/camera.garden?token=demo",
      },
      icon: "mdi:cctv",
    },
    // Lock, alarm, fan, vacuum
    {
      id: "lock.front_door",
      name: "Front door lock",
      state: "locked",
      device: "dev-hall-lock",
      attributes: { battery_level: 80 },
      icon: "mdi:lock",
    },
    {
      id: "alarm_control_panel.home",
      name: "Home alarm",
      state: "disarmed",
      device: "dev-hall-alarm",
      // 7 = arm home, away, night
      attributes: { code_arm_required: false, supported_features: 7 },
      icon: "mdi:shield-home",
    },
    // A scene that switches on a lamp and sets the front door lock
    {
      id: "scene.good_night",
      name: "Good night",
      state: "2026-01-01T00:00:00+00:00",
      attributes: { entity_id: ["light.living_room_ceiling", "lock.front_door"] },
      icon: "mdi:weather-night",
    },
    {
      id: "fan.bathroom_fan",
      name: "Bathroom fan",
      state: "off",
      device: "dev-bathroom-fan",
      // 51 = set speed, oscillate, turn off, turn on
      attributes: {
        percentage: 0,
        preset_modes: ["low", "high"],
        supported_features: 51,
        oscillating: false,
      },
      icon: "mdi:fan",
    },
    {
      id: "vacuum.hall_robot",
      name: "Robot vacuum",
      state: "docked",
      device: "dev-hall-vacuum",
      // 8732 = start, pause, stop, return home, locate
      attributes: { battery_level: 96, supported_features: 8732 },
      icon: "mdi:robot-vacuum",
    },
    // Things for the cards (1.4 to 1.7). None of them has an area or a device, so no room tile
    // changes: they show in the view "Cards" and in the list under "Other".
    {
      id: "light.workshop_lamp",
      name: "Workshop lamp",
      state: "on",
      attributes: {
        brightness: 128,
        supported_color_modes: ["color_temp", "xy"],
        color_mode: "color_temp",
        color_temp_kelvin: 3000,
        min_color_temp_kelvin: 2000,
        max_color_temp_kelvin: 6500,
      },
    },
    {
      id: "cover.workshop_blind",
      name: "Workshop blind",
      state: "open",
      // 255 = open, close, position, stop, and the same four for the slats
      attributes: {
        device_class: "blind",
        current_position: 40,
        current_tilt_position: 50,
        supported_features: 255,
      },
    },
    {
      id: "cover.side_gate",
      name: "Side gate",
      state: "closed",
      attributes: { device_class: "gate", supported_features: 11 },
    },
    { id: "siren.workshop_siren", name: "Workshop siren", state: "off" },
    {
      id: "valve.garden_tap",
      name: "Garden tap",
      state: "closed",
      attributes: { device_class: "water", supported_features: 3 },
    },
    {
      id: "climate.workshop_thermostat",
      name: "Workshop thermostat",
      state: "heat_cool",
      // 18 = target range, preset mode
      attributes: {
        hvac_modes: ["off", "heat", "cool", "heat_cool"],
        target_temp_low: 19,
        target_temp_high: 24,
        current_temperature: 22.1,
        supported_features: 18,
        min_temp: 7,
        max_temp: 30,
        target_temp_step: 0.5,
        hvac_action: "idle",
        preset_modes: ["eco", "comfort", "away"],
        preset_mode: "eco",
      },
    },
    {
      id: "media_player.workshop_speaker",
      name: "Workshop speaker",
      state: "playing",
      attributes: {
        media_title: "Morning mix",
        media_artist: "Demo band",
        app_name: "Demo player",
        entity_picture: "/local/demo/cover.svg",
        volume_level: 0.4,
        is_volume_muted: false,
        supported_features: 20925,
      },
    },
    {
      id: "lock.side_door",
      name: "Side door lock",
      state: "locked",
      // 1 = can open the latch
      attributes: { supported_features: 1 },
    },
    {
      id: "lock.shed",
      name: "Shed lock",
      state: "locked",
      // A text from the house: we only look whether it is there, and never run it.
      attributes: { code_format: "^\\d{4}$" },
    },
    {
      id: "alarm_control_panel.workshop",
      name: "Workshop alarm",
      state: "armed_away",
      // 39 = arm home, away, night, vacation
      attributes: { code_format: "number", code_arm_required: true, supported_features: 39 },
    },
    {
      id: "vacuum.workshop_robot",
      name: "Workshop robot",
      state: "error",
      attributes: { battery_level: 12, supported_features: 8732 },
    },
    {
      id: "binary_sensor.remote_battery",
      name: "Remote battery",
      state: "on",
      attributes: { device_class: "battery" },
    },
    {
      id: "binary_sensor.workshop_gas",
      name: "Workshop gas",
      state: "off",
      attributes: { device_class: "gas" },
    },
    {
      id: "binary_sensor.workshop_heat",
      name: "Workshop heat",
      state: "off",
      attributes: { device_class: "heat" },
    },
    {
      id: "select.washer_program",
      name: "Washer program",
      state: "eco",
      attributes: { options: ["eco", "quick", "cotton"] },
    },
    // Safety devices that say nothing: the cards must never show them as fine.
    {
      id: "binary_sensor.cellar_smoke",
      name: "Cellar smoke",
      state: "unavailable",
      attributes: { device_class: "smoke" },
    },
    {
      id: "binary_sensor.cellar_leak",
      name: "Cellar water leak",
      state: "unknown",
      attributes: { device_class: "moisture" },
    },
    {
      id: "binary_sensor.cellar_door",
      name: "Cellar door",
      state: "unavailable",
      attributes: { device_class: "door" },
    },
    { id: "lock.cellar_door", name: "Cellar door lock", state: "unavailable" },
    // What the fallback card shows in our words: states that Home Assistant defines, and moments.
    { id: "sun.sun", name: "Sun", state: "above_horizon" },
    {
      id: "weather.home",
      name: "Weather",
      state: "partlycloudy",
      attributes: { temperature: 7.4, temperature_unit: "°C" },
    },
    { id: "update.hub", name: "Hub update", state: "on" },
    {
      id: "binary_sensor.dryer_running",
      name: "Dryer cycle",
      state: "off",
      attributes: { device_class: "running" },
    },
    { id: "button.doorbell", name: "Doorbell button", state: "2026-12-29T05:40:00+00:00" },
    {
      id: "sensor.router_restart",
      name: "Router last restart",
      state: "2026-12-27T21:15:00+00:00",
      attributes: { device_class: "timestamp" },
    },
    // Persons, without a device or an area
    { id: "person.parent_1", name: "Parent 1", state: "home" },
    { id: "person.child_1", name: "Child 1", state: "not_home" },
  ];
  return specs.map(toEntity);
}

/** A new, equal house on every call. The history answers from the same seed. */
export function createDefaultHouse(): DemoHouse {
  const entities = entityList();
  return {
    id: "default",
    seed: SEED,
    floors: floorList(),
    areas: areaList(),
    devices: deviceList(),
    entities,
    history: createHistory(SEED, entities),
  };
}
