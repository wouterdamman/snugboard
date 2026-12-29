// The hostile demo house: invented data that tries to break or fool a dashboard.
// Every string here is DATA. Nothing is inserted as HTML, evaluated or fetched.
// The URLs use example.invalid and are only text. No real name, address or id.
import type { Area, Availability, Device, Entity, Floor } from "../../src/home/types.ts";
import { createHistory } from "../history.ts";
import type { DemoHouse } from "../types.ts";

const SEED = 20261229;
/** A fixed time for every "last changed", so the house is the same on every call. */
const LAST_CHANGED = Date.UTC(2026, 11, 28, 6, 0, 0);

/** The unit that every numeric history answer carries: markup that must stay text. */
export const HOSTILE_UNIT = "<b onmouseover=window.__pwned=1>C</b>";

/** Markup and script text. Used as names, states, attribute values and units. */
export const MARKUP_TEXTS: readonly string[] = [
  '<img src=x onerror="window.__pwned=1">',
  "<script>window.__pwned=1</script>",
  '"><svg onload=window.__pwned=1>',
  "</div><div id=injected>",
  "{{constructor.constructor('1')()}}",
  // A template placeholder, kept as plain text on purpose.
  // biome-ignore lint/suspicious/noTemplateCurlyInString: hostile data, stored as text
  "${window.__pwned=1}",
  "javascript:window.__pwned=1",
  "data:text/html,<script>1</script>",
];

/** The markup text at `index`, wrapped around the list. */
function markupText(index: number): string {
  return MARKUP_TEXTS[index % MARKUP_TEXTS.length] ?? "";
}

/** Exactly 100,000 characters, one run, no spaces. */
export const LONG_RUN_NAME = "x".repeat(100000);
/** Exactly 100,000 characters made of words, ending in "abcde". */
export const LONG_WORDS = `${"abcd ".repeat(19999)}abcde`;
/** 5,000 emoji (each is two UTF-16 units). */
export const EMOJI_FLOOD = "\u{1F600}".repeat(5000);
/** Members of the big group. Only the first ones exist as entities. */
export const BIG_GROUP_SIZE = 5000;
export const BIG_GROUP_EXISTING = 10;

const ZERO_WIDTH = "zero\u200Bwidth\u200Cjoin\u200Dfeed\uFEFFmark";
const BIDI_RTL = "\u202Ertl override\u202C";
const BIDI_LTR = "\u202Dltr override\u202C";
/** Never closed on purpose: an override that leaks would turn round the text next to it. */
const OPEN_OVERRIDE = "Kitchen \u202Edekcol srood llA";
const OPEN_ISOLATE = "Attic \u2067\u202Eneila";
const ISOLATES = "\u2066left\u2067right\u2068first\u2069end";
const ARABIC_HEBREW = "مرحبا بالعالم - שלום עולם";
/** A letter with 300 combining marks on top (Zalgo). */
const ZALGO = `Zalgo${"\u0301".repeat(300)}`;
/** NUL and every other control character from U+0000 to U+001F. */
const C0_CONTROLS = Array.from({ length: 32 }, (_, i) => String.fromCharCode(i)).join("");
/** U+007F to U+009F. */
const C1_CONTROLS = Array.from({ length: 33 }, (_, i) => String.fromCharCode(0x7f + i)).join("");
const WHITESPACE_ONLY = " \t\u00a0\u2003\u3000\r\n";
/** States that `Number()` accepts, or that are far too long or too large for a tile. */
export const BROKEN_NUMBERS: readonly string[] = [
  "",
  " ",
  "0x1F",
  "1e308",
  "1e21",
  "Infinity",
  "9".repeat(400),
  "-500",
  "21.5 <b>C</b>",
];
const JUNK_MEMBERS: readonly unknown[] = [
  1,
  null,
  { id: "light.helper_lamp" },
  " Lock.Front",
  "LIGHT.Upper Case",
  "light lamp",
  "",
  ["light.helper_lamp"],
  true,
];

type AttributePairs = readonly (readonly [string, unknown])[];

/**
 * One entity as written here. Attributes are pairs, not an object literal, so a
 * key such as `__proto__` is plain data in a Map.
 */
interface Spec {
  readonly id: string;
  readonly name: string;
  readonly state: string | null;
  readonly attributes?: AttributePairs;
  readonly device?: string;
  readonly area?: string;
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
          attributes: new Map<string, unknown>(spec.attributes ?? []),
          lastChanged: LAST_CHANGED,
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
    { id: "markup-floor", name: markupText(0), level: 0 },
    { id: "rtl-floor", name: ARABIC_HEBREW, level: 1 },
    { id: "__proto__", name: "Proto floor", level: null },
    { id: "constructor", name: "Constructor floor", level: -1 },
    { id: "zero-width-floor", name: ZERO_WIDTH, level: 2 },
    { id: "bidi-floor", name: OPEN_OVERRIDE, level: 3 },
    { id: "control-floor", name: `C0 ${C0_CONTROLS}`, level: null },
  ];
}

function areaList(): readonly Area[] {
  return [
    {
      id: "living",
      name: markupText(1),
      floorId: "markup-floor",
      temperatureEntityId: "sensor.helper_temperature",
      humidityEntityId: null,
    },
    {
      id: "rtl",
      name: "שלום עולם",
      floorId: "rtl-floor",
      temperatureEntityId: null,
      humidityEntityId: null,
    },
    {
      id: "__proto__",
      name: "Proto area",
      floorId: "__proto__",
      temperatureEntityId: null,
      humidityEntityId: null,
    },
    // A floor id that does not exist.
    {
      id: "constructor",
      name: "Constructor area",
      floorId: "missing-floor",
      temperatureEntityId: null,
      humidityEntityId: null,
    },
    // No floor, and a temperature sensor that does not exist.
    {
      id: "zalgo-area",
      name: ZALGO,
      floorId: null,
      temperatureEntityId: "sensor.dangling_temperature",
      humidityEntityId: null,
    },
    {
      id: "emoji-area",
      name: EMOJI_FLOOD,
      floorId: "zero-width-floor",
      temperatureEntityId: null,
      humidityEntityId: null,
    },
    // Rooms with a lamp and a temperature, so the tile shows every part next to the hostile name.
    {
      id: "bidi-override-area",
      name: OPEN_OVERRIDE,
      floorId: "bidi-floor",
      temperatureEntityId: "sensor.helper_temperature",
      humidityEntityId: null,
    },
    {
      id: "bidi-isolate-area",
      name: OPEN_ISOLATE,
      floorId: "bidi-floor",
      temperatureEntityId: "sensor.helper_temperature",
      humidityEntityId: null,
    },
    {
      id: "zero-width-area",
      name: ZERO_WIDTH,
      floorId: "bidi-floor",
      temperatureEntityId: "sensor.helper_temperature",
      humidityEntityId: null,
    },
    // Numbers that are no temperature and no humidity.
    ...BROKEN_NUMBERS.map((_, i) => ({
      id: `number-area-${i}`,
      name: `Broken number ${i}`,
      floorId: null,
      temperatureEntityId: `sensor.broken_number_${i}`,
      humidityEntityId: `sensor.broken_number_${i}`,
    })),
  ];
}

function deviceList(): readonly Device[] {
  return [
    { id: "dev-markup", name: markupText(2), areaId: "living" },
    { id: "dev-no-name", name: null, areaId: "rtl" },
    { id: "__proto__", name: "Proto device", areaId: null },
    // An area id that does not exist.
    { id: "constructor", name: "Constructor device", areaId: "missing-area" },
    { id: "dev-control", name: `C1 ${C1_CONTROLS}`, areaId: "zalgo-area" },
    { id: "dev-whitespace", name: WHITESPACE_ONLY, areaId: null },
  ];
}

function bigMembers(): readonly string[] {
  const ids: string[] = [];
  for (let i = 0; i < BIG_GROUP_SIZE; i += 1) {
    ids.push(i < BIG_GROUP_EXISTING ? `light.big_member_${i}` : `light.missing_${i}`);
  }
  return ids;
}

/** Names, states and attribute values that try to read as markup or as a status. */
function markupSpecs(): Spec[] {
  const count = MARKUP_TEXTS.length;
  const names: Spec[] = MARKUP_TEXTS.map((text, i) => ({
    id: `sensor.markup_name_${i}`,
    name: text,
    state: "1",
    attributes: [
      ["friendly_name", markupText((i + 1) % count)],
      ["text", markupText((i + 2) % count)],
    ],
  }));
  const states: Spec[] = MARKUP_TEXTS.map((text, i) => ({
    id: `sensor.markup_state_${i}`,
    name: `Markup state ${i}`,
    state: text,
  }));
  const unit: Spec = {
    id: "sensor.markup_unit",
    name: "Markup unit",
    state: "5",
    attributes: [
      ["device_class", "temperature"],
      ["unit_of_measurement", "<script>window.__pwned=1</script>"],
    ],
  };
  return [...names, ...states, unit];
}

function longAndSpecialNameSpecs(): Spec[] {
  return [
    { id: "sensor.long_name_run", name: LONG_RUN_NAME, state: "1" },
    { id: "sensor.long_name_words", name: LONG_WORDS, state: "2" },
    { id: "sensor.emoji_flood", name: EMOJI_FLOOD, state: "3" },
    { id: "light.bidi_rtl", name: BIDI_RTL, state: "on" },
    { id: "light.bidi_ltr", name: BIDI_LTR, state: "off" },
    { id: "sensor.isolates", name: ISOLATES, state: "4" },
    { id: "sensor.zero_width", name: ZERO_WIDTH, state: "5" },
    { id: "sensor.arabic_hebrew", name: ARABIC_HEBREW, state: "6" },
    { id: "sensor.zalgo", name: ZALGO, state: "7" },
    { id: "sensor.c0_controls", name: `C0 ${C0_CONTROLS}`, state: "8" },
    { id: "sensor.c1_controls", name: `C1 ${C1_CONTROLS}`, state: "9" },
    { id: "sensor.lone_surrogate", name: "lone\ud800surrogate", state: "10" },
    { id: "sensor.crlf_tab", name: "line one\r\nline two\tcolumn", state: "11" },
    { id: "sensor.whitespace_only", name: WHITESPACE_ONLY, state: "12" },
    { id: "sensor.long_state_run", name: "Long state run", state: "q".repeat(100000) },
    { id: "sensor.long_state_words", name: "Long state words", state: LONG_WORDS },
  ];
}

function specialStateSpecs(): Spec[] {
  return [
    { id: "sensor.state_unavailable", name: "Unavailable sensor", state: "unavailable" },
    { id: "sensor.state_unknown", name: "Unknown sensor", state: "unknown" },
    { id: "sensor.state_null", name: "No state sensor", state: null },
  ];
}

/** One room per broken number, and one lamp for every room with a direction or zero-width name. */
function tileSpecs(): Spec[] {
  const numbers: Spec[] = BROKEN_NUMBERS.map((state, i) => ({
    id: `sensor.broken_number_${i}`,
    name: `Broken number ${i}`,
    state,
    area: `number-area-${i}`,
  }));
  const lamps: Spec[] = ["bidi-override-area", "bidi-isolate-area", "zero-width-area"].map(
    (area, i) => ({ id: `light.tile_lamp_${i}`, name: `Tile lamp ${i}`, state: "on", area }),
  );
  return [...numbers, ...lamps];
}

/** Ids that are the names of object properties. */
function objectKeySpecs(): Spec[] {
  return [
    { id: "sensor.__proto__", name: "__proto__", state: "off" },
    { id: "light.constructor", name: "constructor", state: "on" },
    { id: "sensor.toString", name: "toString", state: "3" },
    { id: "switch.hasOwnProperty", name: "hasOwnProperty", state: "off" },
    { id: "light.prototype", name: "prototype", state: "off" },
    {
      id: "sensor.attribute_keys",
      name: "Attribute keys",
      state: "4",
      attributes: [
        ["__proto__", "proto value"],
        ["constructor", "constructor value"],
        ["toString", "toString value"],
        ["hasOwnProperty", "own value"],
      ],
    },
  ];
}

/** Entities that spoof a status, a lock, an alarm or a state word. */
function spoofSpecs(): Spec[] {
  return [
    { id: "light.spoof_all_doors_locked", name: "All doors locked", state: "on" },
    { id: "lock.spoof_hall_lamp", name: "Hall lamp", state: "unlocked" },
    { id: "alarm_control_panel.spoof_disarmed", name: "Disarmed", state: "armed_away" },
    { id: "sensor.spoof_status_text", name: "Status", state: "locked - all good" },
    { id: "sensor.spoof_span_name", name: '<span class="state">Locked</span>', state: "off" },
  ];
}

/** Picture addresses and colours from data. Every one is text, never fetched. */
function addressSpecs(): Spec[] {
  const picture = (id: string, value: string): Spec => ({
    id,
    name: id.slice(id.indexOf(".") + 1),
    state: "idle",
    attributes: [["entity_picture", value]],
  });
  return [
    picture("camera.picture_javascript", "javascript:window.__pwned=1"),
    picture("camera.picture_external", "https://example.invalid/x.png"),
    picture("camera.picture_protocol_relative", "//example.invalid/x"),
    picture("camera.picture_backslash", "/\\example.invalid"),
    picture("camera.picture_data_svg", "data:image/svg+xml,<svg onload=window.__pwned=1>"),
    picture("camera.picture_webhook", "/api/webhook/abc"),
    picture("camera.picture_ingress", "/api/hassio_ingress/abc"),
    picture("camera.picture_dot_segments", "/local/../api/x"),
    picture("camera.picture_encoded", "%2e%2e/api"),
    picture("camera.picture_tab", "java\tscript:1"),
    picture("camera.picture_newline", "java\nscript:1"),
    {
      id: "light.hostile_colour_css",
      name: "Colour css",
      state: "on",
      attributes: [["rgb_color", "red; background:url(//example.invalid)"]],
    },
    {
      id: "light.hostile_colour_fixed",
      name: "Colour fixed",
      state: "on",
      attributes: [["color", "rgb(0,0,0); position:fixed"]],
    },
    { id: "sensor.icon_script", name: "Icon script", state: "1", icon: "mdi:<script>1</script>" },
    { id: "sensor.icon_traversal", name: "Icon traversal", state: "2", icon: "mdi:../../x" },
    { id: "sensor.icon_long", name: "Icon long", state: "3", icon: `mdi:${"a".repeat(4000)}` },
  ];
}

/** Dangling references, and a few flags. */
function referenceSpecs(): Spec[] {
  return [
    {
      id: "sensor.dangling_refs",
      name: "Dangling references",
      state: "7",
      device: "dev-missing",
      area: "area-missing",
    },
    {
      id: "sensor.constructor_refs",
      name: "Prototype references",
      state: "8",
      device: "constructor",
      area: "__proto__",
    },
    {
      id: "sensor.hidden_markup",
      name: markupText(3),
      state: "9",
      hidden: true,
    },
    {
      id: "sensor.diagnostic_markup",
      name: markupText(4),
      state: "10",
      diagnostic: true,
    },
    {
      id: "sensor.unregistered_hostile",
      name: "Unregistered hostile",
      state: "11",
      unregistered: true,
    },
  ];
}

/** Groups: cycles, self-listing, a big list, a list that is not a list, junk members. */
function groupSpecs(): Spec[] {
  return [
    {
      id: "group.cycle_a",
      name: "Cycle A",
      state: "on",
      attributes: [["entity_id", ["group.cycle_b"]]],
    },
    {
      id: "group.cycle_b",
      name: "Cycle B",
      state: "on",
      attributes: [["entity_id", ["group.cycle_a"]]],
    },
    { id: "group.self", name: "Self", state: "on", attributes: [["entity_id", ["group.self"]]] },
    { id: "group.big", name: "Big group", state: "on", attributes: [["entity_id", bigMembers()]] },
    {
      id: "group.non_array",
      name: "Not a list",
      state: "on",
      attributes: [["entity_id", "light.helper_lamp"]],
    },
    {
      id: "group.junk",
      name: "Junk members",
      state: "on",
      attributes: [["entity_id", JUNK_MEMBERS]],
    },
    { id: "group.unavailable", name: "Unavailable group", state: "unavailable" },
  ];
}

/** The big group needs ten real lights to point at. */
function bigGroupMemberSpecs(): Spec[] {
  const lights: Spec[] = [];
  for (let i = 0; i < BIG_GROUP_EXISTING; i += 1) {
    lights.push({
      id: `light.big_member_${i}`,
      name: `Big member ${i}`,
      state: i % 2 === 0 ? "on" : "off",
    });
  }
  return lights;
}

/**
 * Ordinary entities for the shared contract. Their ids and names are plain, so
 * the targets are stable: a toggling lamp, a lock, a numeric sensor, a garage
 * door, an alarm panel, a scene that lists a lamp and the lock, and a group.
 */
function helperSpecs(): Spec[] {
  return [
    {
      id: "light.helper_lamp",
      name: "Helper lamp",
      state: "on",
      attributes: [["brightness", 180]],
    },
    { id: "light.helper_lamp_two", name: "Helper lamp two", state: "off" },
    { id: "lock.helper_lock", name: "Helper lock", state: "locked" },
    {
      id: "sensor.helper_temperature",
      name: "Helper temperature",
      state: "21.5",
      attributes: [
        ["device_class", "temperature"],
        ["unit_of_measurement", "°C"],
      ],
    },
    {
      id: "cover.helper_garage",
      name: "Helper garage door",
      state: "closed",
      attributes: [["device_class", "garage"]],
    },
    { id: "alarm_control_panel.helper_alarm", name: "Helper alarm", state: "disarmed" },
    {
      id: "scene.helper_scene",
      name: "Helper scene",
      state: "2026-01-01T00:00:00+00:00",
      attributes: [["entity_id", ["light.helper_lamp", "lock.helper_lock"]]],
    },
    {
      id: "group.helper_group",
      name: "Helper group",
      state: "on",
      attributes: [["entity_id", ["light.helper_lamp", "light.helper_lamp_two"]]],
    },
  ];
}

function entityList(): readonly Entity[] {
  const specs: Spec[] = [
    ...markupSpecs(),
    ...longAndSpecialNameSpecs(),
    ...specialStateSpecs(),
    ...tileSpecs(),
    ...objectKeySpecs(),
    ...spoofSpecs(),
    ...addressSpecs(),
    ...referenceSpecs(),
    ...groupSpecs(),
    ...bigGroupMemberSpecs(),
    ...helperSpecs(),
  ];
  return specs.map(toEntity);
}

/**
 * The hostile house. A fixed seed and fixed times, so the same call always gives
 * the same house. The numeric history is the default one with a hostile unit.
 */
export function createHostileHouse(): DemoHouse {
  const entities = entityList();
  const history = createHistory(SEED, entities);
  return {
    id: "hostile",
    seed: SEED,
    floors: floorList(),
    areas: areaList(),
    devices: deviceList(),
    entities,
    history(request, now) {
      const result = history(request, now);
      return result.shape === "numeric" ? { ...result, unit: HOSTILE_UNIT } : result;
    },
  };
}
