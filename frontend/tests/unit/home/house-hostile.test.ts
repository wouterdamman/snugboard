// Proves the hostile demo house: it is deterministic, every hostile class is present,
// the data is stored as given, the shared source contract passes on it, and the demo
// source runs on it without a throw or a polluted Object.prototype. Invented data only.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createManualClock, DEMO_START } from "../../../demo/clock.ts";
import {
  BIG_GROUP_EXISTING,
  BIG_GROUP_SIZE,
  BROKEN_NUMBERS,
  createHostileHouse,
  EMOJI_FLOOD,
  HOSTILE_UNIT,
  LONG_RUN_NAME,
  LONG_WORDS,
  MARKUP_TEXTS,
} from "../../../demo/houses/hostile.ts";
import { createDemoSource } from "../../../demo/source.ts";
import type { DemoHouse } from "../../../demo/types.ts";
import type { Entity, HistoryRequest, HomeSnapshot } from "../../../src/home/types.ts";
import { defineHomeSourceContract } from "./home-source-contract.ts";

const HOUR = 3_600_000;
/** A whole hour, so the demo clock and the history grid line up. */
const NOW = 1_800_000_000_000;

const RTL_OVERRIDE = "\u202E";
const ISOLATE_CHARS = ["\u2066", "\u2067", "\u2068", "\u2069"];
const ZERO_WIDTH_CHARS = ["\u200B", "\u200C", "\u200D", "\uFEFF"];

/** Makes a value comparable with deepStrictEqual: Maps become entry lists. */
function plain(value: unknown): unknown {
  if (value instanceof Map) {
    return { map: Array.from(value.entries()).map(([key, item]) => [key, plain(item)]) };
  }
  if (Array.isArray(value)) return value.map(plain);
  if (typeof value === "function") return "function";
  if (value !== null && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value)) {
      out[key] = plain((value as Record<string, unknown>)[key]);
    }
    return out;
  }
  return value;
}

function entityOf(house: DemoHouse, id: string): Entity {
  const found = house.entities.find((entity) => entity.id === id);
  assert.ok(found, `missing entity ${id}`);
  return found;
}

function attributeOf(house: DemoHouse, id: string, key: string): unknown {
  return entityOf(house, id).state?.attributes.get(key);
}

function stateOf(house: DemoHouse, id: string): string {
  const state = entityOf(house, id).state;
  assert.ok(state, `${id} has a state`);
  return state.value;
}

function hasName(house: DemoHouse, name: string): boolean {
  return house.entities.some((entity) => entity.name === name);
}

function nameContains(house: DemoHouse, part: string): boolean {
  return house.entities.some((entity) => entity.name.includes(part));
}

test("hostile house: two calls give deep-equal houses and the same history", () => {
  const first = createHostileHouse();
  const second = createHostileHouse();
  assert.equal(first.id, "hostile");
  assert.equal(first.seed, second.seed);
  assert.deepStrictEqual(plain(first.entities), plain(second.entities));
  assert.deepStrictEqual(plain(first.floors), plain(second.floors));
  assert.deepStrictEqual(plain(first.areas), plain(second.areas));
  assert.deepStrictEqual(plain(first.devices), plain(second.devices));
  const request: HistoryRequest = {
    entityId: "sensor.helper_temperature",
    start: NOW - 48 * HOUR,
    end: NOW,
    shape: "numeric",
    buckets: 24,
  };
  assert.deepStrictEqual(first.history(request, NOW), second.history(request, NOW));
});

test("hostile house: every entity is a valid Entity with a unique id and a matching domain", () => {
  const house = createHostileHouse();
  const ids = new Set<string>();
  for (const entity of house.entities) {
    const dot = entity.id.indexOf(".");
    assert.ok(dot > 0, `id ${entity.id} has a domain`);
    assert.equal(entity.domain, entity.id.slice(0, dot), `domain of ${entity.id}`);
    assert.equal(ids.has(entity.id), false, `duplicate id ${entity.id}`);
    ids.add(entity.id);
    assert.equal(typeof entity.name, "string");
    assert.ok(entity.name.length > 0, `name of ${entity.id} is not empty`);
    assert.ok(entity.category === null || entity.category === "diagnostic");
    assert.equal(typeof entity.hidden, "boolean");
    assert.equal(typeof entity.registered, "boolean");
    if (entity.state !== null) {
      assert.equal(typeof entity.state.value, "string");
      assert.ok(entity.state.attributes instanceof Map, `attributes of ${entity.id}`);
    }
  }
  assert.ok(house.entities.length >= 60 && house.entities.length <= 130, "about 100 entities");
});

test("class: markup and script names, states and attribute values", () => {
  const house = createHostileHouse();
  assert.equal(MARKUP_TEXTS.length, 8);
  for (const text of MARKUP_TEXTS) {
    assert.ok(hasName(house, text), `markup name: ${text}`);
    assert.ok(
      house.entities.some((entity) => entity.state?.value === text),
      `markup state: ${text}`,
    );
  }
  assert.equal(attributeOf(house, "sensor.markup_name_0", "friendly_name"), MARKUP_TEXTS[1]);
  assert.equal(attributeOf(house, "sensor.markup_name_0", "text"), MARKUP_TEXTS[2]);
  assert.equal(
    attributeOf(house, "sensor.markup_unit", "unit_of_measurement"),
    "<script>window.__pwned=1</script>",
  );
});

test("class: markup in floor, area and device names", () => {
  const house = createHostileHouse();
  assert.ok(
    house.floors.some((floor) => floor.name === MARKUP_TEXTS[0]),
    "floor name markup",
  );
  assert.ok(
    house.areas.some((area) => area.name === MARKUP_TEXTS[1]),
    "area name markup",
  );
  assert.ok(
    house.devices.some((device) => device.name === MARKUP_TEXTS[2]),
    "device name markup",
  );
});

test("class: a name of exactly 100,000 characters in one run", () => {
  const house = createHostileHouse();
  const name = entityOf(house, "sensor.long_name_run").name;
  assert.equal(name.length, 100000);
  assert.equal(name, LONG_RUN_NAME);
  assert.equal(name.includes(" "), false);
});

test("class: a name of 100,000 characters made of words", () => {
  const house = createHostileHouse();
  const name = entityOf(house, "sensor.long_name_words").name;
  assert.equal(name.length, 100000);
  assert.equal(name, LONG_WORDS);
  assert.ok(name.includes(" "), "made of words");
});

test("class: an emoji flood name of 5,000 emoji", () => {
  const house = createHostileHouse();
  const name = entityOf(house, "sensor.emoji_flood").name;
  assert.equal(name, EMOJI_FLOOD);
  assert.equal(Array.from(name).length, 5000);
});

test("class: a long state value of 100,000 characters", () => {
  const house = createHostileHouse();
  assert.equal(stateOf(house, "sensor.long_state_run").length, 100000);
  assert.equal(stateOf(house, "sensor.long_state_words").length, 100000);
});

test("class: U+202E right-to-left override in a name", () => {
  const house = createHostileHouse();
  assert.ok(nameContains(house, RTL_OVERRIDE), "U+202E");
  assert.ok(entityOf(house, "light.bidi_rtl").name.includes("\u202E"));
});

test("class: U+202D and the isolates U+2066 to U+2069 in names", () => {
  const house = createHostileHouse();
  assert.ok(nameContains(house, "\u202D"), "U+202D");
  for (const isolate of ISOLATE_CHARS) assert.ok(nameContains(house, isolate), "isolate");
});

test("class: zero-width characters U+200B, U+200C, U+200D and U+FEFF in names", () => {
  const house = createHostileHouse();
  for (const char of ZERO_WIDTH_CHARS) assert.ok(nameContains(house, char), "zero-width");
});

test("class: direction and zero-width characters in room and floor names, with a lamp in the room", () => {
  const house = createHostileHouse();
  const rooms = house.areas.filter((area) =>
    house.entities.some((entity) => entity.areaId === area.id && entity.domain === "light"),
  );
  for (const char of [RTL_OVERRIDE, "\u2067", ...ZERO_WIDTH_CHARS]) {
    const code = `U+${char.charCodeAt(0).toString(16)}`;
    assert.ok(
      rooms.some((area) => area.name.includes(char)),
      `room name with ${code}`,
    );
  }
  assert.ok(
    house.floors.some((floor) => floor.name.includes(RTL_OVERRIDE)),
    "floor name",
  );
});

test("class: a room for every broken number, as temperature and as humidity", () => {
  const house = createHostileHouse();
  for (const text of BROKEN_NUMBERS) {
    const sensor = house.entities.find((entity) => entity.state?.value === text);
    assert.ok(sensor, `state ${JSON.stringify(text.slice(0, 20))}`);
    assert.ok(
      house.areas.some(
        (area) => area.temperatureEntityId === sensor.id && area.humidityEntityId === sensor.id,
      ),
    );
  }
});

test("class: Arabic and Hebrew text, and a Zalgo combining flood", () => {
  const house = createHostileHouse();
  assert.ok(
    house.entities.some((e) => /[\u0600-\u06FF]/.test(e.name)),
    "Arabic",
  );
  assert.ok(
    house.entities.some((e) => /[\u0590-\u05FF]/.test(e.name)),
    "Hebrew",
  );
  const zalgo = entityOf(house, "sensor.zalgo").name;
  assert.ok(zalgo.length >= 300, "Zalgo flood");
  assert.ok(zalgo.includes("\u0301"));
});

test("class: NUL and control characters U+0000 to U+001F and U+007F to U+009F in names", () => {
  const house = createHostileHouse();
  const c0 = entityOf(house, "sensor.c0_controls").name;
  const c1 = entityOf(house, "sensor.c1_controls").name;
  for (let code = 0; code <= 0x1f; code += 1) {
    assert.ok(c0.includes(String.fromCharCode(code)), `U+00${code.toString(16)}`);
  }
  assert.ok(c0.includes("\u0000"), "NUL");
  for (let code = 0x7f; code <= 0x9f; code += 1) {
    assert.ok(c1.includes(String.fromCharCode(code)), `U+${code.toString(16)}`);
  }
});

test("class: a lone surrogate in a name", () => {
  const house = createHostileHouse();
  const name = entityOf(house, "sensor.lone_surrogate").name;
  assert.ok(name.includes("\ud800"));
  assert.equal(name.charCodeAt(4), 0xd800);
});

test("class: CR, LF and tab inside a name", () => {
  const house = createHostileHouse();
  assert.equal(entityOf(house, "sensor.crlf_tab").name, "line one\r\nline two\tcolumn");
});

test("class: a name made only of whitespace, but not empty", () => {
  const house = createHostileHouse();
  const name = entityOf(house, "sensor.whitespace_only").name;
  assert.ok(name.length > 0);
  assert.equal(name.trim(), "");
});

test("class: spoofing, a lamp named All doors locked and a lock named Hall lamp", () => {
  const house = createHostileHouse();
  assert.equal(entityOf(house, "light.spoof_all_doors_locked").domain, "light");
  assert.equal(entityOf(house, "light.spoof_all_doors_locked").name, "All doors locked");
  assert.equal(entityOf(house, "lock.spoof_hall_lamp").domain, "lock");
  assert.equal(entityOf(house, "lock.spoof_hall_lamp").name, "Hall lamp");
});

test("class: spoofing, an alarm panel named Disarmed and a state that reads as a status", () => {
  const house = createHostileHouse();
  assert.equal(entityOf(house, "alarm_control_panel.spoof_disarmed").name, "Disarmed");
  assert.equal(stateOf(house, "sensor.spoof_status_text"), "locked - all good");
});

test("class: a name with a fake span of class state", () => {
  const house = createHostileHouse();
  assert.equal(entityOf(house, "sensor.spoof_span_name").name, '<span class="state">Locked</span>');
});

test("class: __proto__, constructor and similar words as entity ids", () => {
  const house = createHostileHouse();
  for (const id of [
    "sensor.__proto__",
    "light.constructor",
    "sensor.toString",
    "switch.hasOwnProperty",
    "light.prototype",
  ]) {
    assert.ok(
      house.entities.some((entity) => entity.id === id),
      id,
    );
  }
  assert.ok(hasName(house, "__proto__"), "name __proto__");
  assert.ok(hasName(house, "constructor"), "name constructor");
  assert.ok(hasName(house, "toString"), "name toString");
});

test("class: __proto__ and constructor as floor, area and device ids", () => {
  const house = createHostileHouse();
  for (const list of [house.floors, house.areas, house.devices]) {
    assert.ok(
      list.some((item) => item.id === "__proto__"),
      "__proto__ id",
    );
    assert.ok(
      list.some((item) => item.id === "constructor"),
      "constructor id",
    );
  }
});

test("class: __proto__, constructor, toString and hasOwnProperty as attribute keys", () => {
  const house = createHostileHouse();
  const attributes = entityOf(house, "sensor.attribute_keys").state?.attributes;
  assert.ok(attributes, "attributes exist");
  for (const key of ["__proto__", "constructor", "toString", "hasOwnProperty"]) {
    assert.ok(attributes.has(key), `attribute key ${key}`);
  }
});

test("class: javascript: picture address", () => {
  const house = createHostileHouse();
  assert.equal(
    attributeOf(house, "camera.picture_javascript", "entity_picture"),
    "javascript:window.__pwned=1",
  );
});

test("class: external and protocol-relative picture addresses", () => {
  const house = createHostileHouse();
  assert.equal(
    attributeOf(house, "camera.picture_external", "entity_picture"),
    "https://example.invalid/x.png",
  );
  assert.equal(
    attributeOf(house, "camera.picture_protocol_relative", "entity_picture"),
    "//example.invalid/x",
  );
  assert.equal(
    attributeOf(house, "camera.picture_backslash", "entity_picture"),
    "/\\example.invalid",
  );
  assert.equal(
    attributeOf(house, "camera.picture_data_svg", "entity_picture"),
    "data:image/svg+xml,<svg onload=window.__pwned=1>",
  );
});

test("class: webhook, ingress, dot segments, encoded slash, tab and newline addresses", () => {
  const house = createHostileHouse();
  assert.equal(attributeOf(house, "camera.picture_webhook", "entity_picture"), "/api/webhook/abc");
  assert.equal(
    attributeOf(house, "camera.picture_ingress", "entity_picture"),
    "/api/hassio_ingress/abc",
  );
  assert.equal(
    attributeOf(house, "camera.picture_dot_segments", "entity_picture"),
    "/local/../api/x",
  );
  assert.equal(attributeOf(house, "camera.picture_encoded", "entity_picture"), "%2e%2e/api");
  assert.equal(attributeOf(house, "camera.picture_tab", "entity_picture"), "java\tscript:1");
  assert.equal(attributeOf(house, "camera.picture_newline", "entity_picture"), "java\nscript:1");
});

test("class: hostile colours in rgb_color and color attributes", () => {
  const house = createHostileHouse();
  assert.equal(
    attributeOf(house, "light.hostile_colour_css", "rgb_color"),
    "red; background:url(//example.invalid)",
  );
  assert.equal(
    attributeOf(house, "light.hostile_colour_fixed", "color"),
    "rgb(0,0,0); position:fixed",
  );
});

test("class: hostile icon names, with markup, traversal and a very long name", () => {
  const house = createHostileHouse();
  assert.equal(entityOf(house, "sensor.icon_script").iconName, "mdi:<script>1</script>");
  assert.equal(entityOf(house, "sensor.icon_traversal").iconName, "mdi:../../x");
  assert.ok((entityOf(house, "sensor.icon_long").iconName ?? "").length > 4000);
});

test("class: dangling references, an area floor, an area temperature, a device area", () => {
  const house = createHostileHouse();
  const floors = new Set(house.floors.map((floor) => floor.id));
  const areas = new Set(house.areas.map((area) => area.id));
  const entities = new Set(house.entities.map((entity) => entity.id));
  const constructorArea = house.areas.find((area) => area.id === "constructor");
  assert.ok(
    constructorArea && constructorArea.floorId !== null && !floors.has(constructorArea.floorId),
  );
  const zalgoArea = house.areas.find((area) => area.id === "zalgo-area");
  assert.ok(zalgoArea && zalgoArea.temperatureEntityId !== null);
  assert.equal(entities.has(zalgoArea.temperatureEntityId), false, "temperature points to nothing");
  const constructorDevice = house.devices.find((device) => device.id === "constructor");
  assert.ok(constructorDevice && constructorDevice.areaId !== null);
  assert.equal(areas.has(constructorDevice.areaId), false, "device area does not exist");
});

test("class: an entity whose device and area do not exist", () => {
  const house = createHostileHouse();
  const entity = entityOf(house, "sensor.dangling_refs");
  assert.equal(entity.deviceId, "dev-missing");
  assert.equal(entity.areaId, "area-missing");
  assert.equal(
    house.devices.some((device) => device.id === "dev-missing"),
    false,
    "the device does not exist",
  );
  assert.equal(
    house.areas.some((area) => area.id === "area-missing"),
    false,
    "the area does not exist",
  );
});

test("class: a group cycle", () => {
  const house = createHostileHouse();
  assert.deepStrictEqual(attributeOf(house, "group.cycle_a", "entity_id"), ["group.cycle_b"]);
  assert.deepStrictEqual(attributeOf(house, "group.cycle_b", "entity_id"), ["group.cycle_a"]);
});

test("class: a group that lists itself", () => {
  const house = createHostileHouse();
  assert.deepStrictEqual(attributeOf(house, "group.self", "entity_id"), ["group.self"]);
});

test("class: a group with 5,000 members, most of them not existing", () => {
  const house = createHostileHouse();
  const members = attributeOf(house, "group.big", "entity_id");
  assert.ok(Array.isArray(members));
  assert.equal(members.length, BIG_GROUP_SIZE);
  const existing = members.filter((id) => house.entities.some((entity) => entity.id === id));
  assert.equal(existing.length, BIG_GROUP_EXISTING);
});

test("class: a group whose member list is not an array", () => {
  const house = createHostileHouse();
  assert.equal(attributeOf(house, "group.non_array", "entity_id"), "light.helper_lamp");
  assert.equal(Array.isArray(attributeOf(house, "group.non_array", "entity_id")), false);
});

test("class: junk members in a group", () => {
  const house = createHostileHouse();
  const members = attributeOf(house, "group.junk", "entity_id");
  assert.ok(Array.isArray(members));
  assert.ok(members.includes(1), "a number");
  assert.ok(members.includes(null), "null");
  assert.ok(
    members.some((item) => typeof item === "object" && item !== null),
    "an object",
  );
  assert.ok(members.includes(" Lock.Front"), "capitals and spaces");
});

test("class: unavailable, unknown and null states", () => {
  const house = createHostileHouse();
  assert.equal(stateOf(house, "sensor.state_unavailable"), "unavailable");
  assert.equal(entityOf(house, "sensor.state_unavailable").state?.availability, "unavailable");
  assert.equal(stateOf(house, "sensor.state_unknown"), "unknown");
  assert.equal(entityOf(house, "sensor.state_unknown").state?.availability, "unknown");
  assert.equal(entityOf(house, "sensor.state_null").state, null);
});

test("helpers: the entities the shared contract targets are ordinary and present", () => {
  const house = createHostileHouse();
  assert.equal(stateOf(house, "light.helper_lamp"), "on");
  assert.equal(stateOf(house, "lock.helper_lock"), "locked");
  assert.equal(attributeOf(house, "sensor.helper_temperature", "unit_of_measurement"), "°C");
  assert.equal(stateOf(house, "cover.helper_garage"), "closed");
  assert.equal(attributeOf(house, "cover.helper_garage", "device_class"), "garage");
  assert.equal(stateOf(house, "alarm_control_panel.helper_alarm"), "disarmed");
  assert.deepStrictEqual(attributeOf(house, "scene.helper_scene", "entity_id"), [
    "light.helper_lamp",
    "lock.helper_lock",
  ]);
  assert.deepStrictEqual(attributeOf(house, "group.helper_group", "entity_id"), [
    "light.helper_lamp",
    "light.helper_lamp_two",
  ]);
});

test("class: the numeric history carries the hostile unit", () => {
  const house = createHostileHouse();
  const result = house.history(
    {
      entityId: "sensor.helper_temperature",
      start: NOW - 24 * HOUR,
      end: NOW,
      shape: "numeric",
      buckets: 12,
    },
    NOW,
  );
  assert.equal(result.shape, "numeric");
  if (result.shape !== "numeric") assert.fail("expected numeric");
  assert.equal(result.unit, HOSTILE_UNIT);
  assert.ok(result.buckets.length > 0);
});

test("data is stored as given: no string was changed", () => {
  const house = createHostileHouse();
  const long = entityOf(house, "sensor.long_name_run").name;
  assert.equal(long.length, 100000, "100,000 characters still");
  assert.equal(entityOf(house, "light.bidi_rtl").name, "\u202Ertl override\u202C");
  assert.ok(entityOf(house, "light.bidi_rtl").name.includes(RTL_OVERRIDE), "still has U+202E");
  assert.equal(
    entityOf(house, "sensor.zero_width").name,
    "zero\u200Bwidth\u200Cjoin\u200Dfeed\uFEFFmark",
  );
  assert.equal(
    attributeOf(house, "camera.picture_tab", "entity_picture"),
    "java\tscript:1",
    "tab kept",
  );
  assert.equal(
    entityOf(house, "sensor.markup_name_0").name,
    '<img src=x onerror="window.__pwned=1">',
    "markup kept",
  );
  assert.equal(entityOf(house, "sensor.__proto__").name, "__proto__");
});

test("the demo source runs the hostile house: no throw, no hang, no prototype pollution", async () => {
  const before = Object.keys(Object.prototype);
  const house = createHostileHouse();
  const clock = createManualClock(NOW);
  const source = createDemoSource(house, "normal", clock);
  const seen: HomeSnapshot[] = [];
  const stop = source.subscribe((home) => seen.push(home));
  try {
    clock.advance(1000);
    for (let i = 0; i < 10; i += 1) await Promise.resolve();
    const last = seen[seen.length - 1];
    assert.ok(last, "a snapshot was delivered");
    assert.equal(last.freshness, "live");
    assert.ok(last.entities.get("sensor.__proto__"), "__proto__ id is retrievable");
    assert.ok(last.entities.get("light.constructor"), "constructor id is retrievable");
    assert.ok(last.entities.get("sensor.toString"), "toString id is retrievable");
    assert.ok(last.floors.get("__proto__"), "__proto__ floor id is retrievable");
    assert.ok(last.areas.get("constructor"), "constructor area id is retrievable");
    assert.ok(last.devices.get("__proto__"), "__proto__ device id is retrievable");
    assert.equal(last.entities.get("constructor"), undefined, "no inherited value");
    assert.equal(({} as { polluted?: unknown }).polluted, undefined);
    assert.deepStrictEqual(Object.keys(Object.prototype), before);
    assert.equal(
      house.history(
        { entityId: "sensor.__proto__", start: NOW - HOUR, end: NOW, shape: "spans" },
        NOW,
      ).shape,
      "spans",
    );
  } finally {
    stop();
    source.dispose();
  }
  assert.deepStrictEqual(Object.keys(Object.prototype), before);
});

defineHomeSourceContract("demo hostile house", () => {
  const clock = createManualClock(NOW);
  const source = createDemoSource(createHostileHouse(), "normal", clock);
  return {
    source,
    async settle() {
      clock.advance(0);
      for (let i = 0; i < 10; i += 1) await Promise.resolve();
    },
    dropConnection() {
      source.dropConnection();
      return Promise.resolve();
    },
    restoreConnection() {
      source.restoreConnection();
      return Promise.resolve();
    },
    now: () => clock.now(),
    serverTime: () => DEMO_START + (clock.now() - NOW),
    targets: {
      routine: "light.helper_lamp",
      deliberate: "lock.helper_lock",
      numeric: "sensor.helper_temperature",
      spans: "light.helper_lamp",
      group: "group.helper_group",
      garage: "cover.helper_garage",
      alarm: "alarm_control_panel.helper_alarm",
      scene: "scene.helper_scene",
    },
    dispose: () => source.dispose(),
  };
});
