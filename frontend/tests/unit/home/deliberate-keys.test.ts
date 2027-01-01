// Keys per service (threat T03b, contract 1.3 section 3). Every pair of service and key has a
// test here, and the table below is written out a second time on purpose: a pair that is added
// to action-data.ts without a line here turns the "same table" test red.
import assert from "node:assert/strict";
import { test } from "node:test";
import { ALLOWED_SERVICE_DATA, dataProblem } from "../../../src/home/action-data.ts";
// Without the check against the entity a number and a choice are refused.
import "../../../src/home/control-data.ts";
import { assertActionShape } from "../../../src/home/deliberate.ts";
import { ALLOWED_DATA_KEYS } from "./support/data-keys.ts";

/** Values that pass, and values that never do, per key and service. */
interface Case {
  readonly good: readonly unknown[];
  readonly bad: readonly unknown[];
}

const NOT_NUMBERS: readonly unknown[] = [
  Number.NaN,
  Number.POSITIVE_INFINITY,
  Number.NEGATIVE_INFINITY,
  null,
  undefined,
  true,
  "50",
  {},
  [],
  [1],
];

const percent: Case = { good: [0, 50, 100, 12.5], bad: [...NOT_NUMBERS, -1, 101, 1e9] };
const code: Case = {
  good: ["1234", "a".repeat(64)],
  bad: ["", "a".repeat(65), 1234, null, undefined, ["1"], {}],
};
const flag: Case = {
  good: [true, false],
  bad: [0, 1, "true", null, undefined, {}, []],
};
const degrees: Case = { good: [-10, 21.5, 400, -100], bad: [...NOT_NUMBERS, -101, 401] };
const HVAC = ["off", "heat", "cool", "heat_cool", "auto", "dry", "fan_only"];

/** The whole table, written out again. [domain, service, key, the cases of the value]. */
const TABLE: readonly [string, string, string, Case][] = [
  ["light", "turn_on", "brightness", { good: [0, 255], bad: [...NOT_NUMBERS, -1, 256] }],
  ["light", "turn_on", "brightness_pct", percent],
  [
    "light",
    "turn_on",
    "color_temp_kelvin",
    { good: [1000, 6500, 20000], bad: [...NOT_NUMBERS, 999, 20001] },
  ],
  ["light", "turn_on", "transition", { good: [0, 2.5, 300], bad: [...NOT_NUMBERS, -1, 301] }],
  ["light", "turn_off", "transition", { good: [0, 300], bad: [...NOT_NUMBERS, -1, 301] }],
  ["cover", "set_cover_position", "position", percent],
  ["cover", "set_cover_tilt_position", "tilt_position", percent],
  ...["lock", "unlock", "open"].map((s): [string, string, string, Case] => [
    "lock",
    s,
    "code",
    code,
  ]),
  ...[
    "alarm_arm_home",
    "alarm_arm_away",
    "alarm_arm_night",
    "alarm_arm_vacation",
    "alarm_arm_custom_bypass",
    "alarm_disarm",
  ].map((s): [string, string, string, Case] => ["alarm_control_panel", s, "code", code]),
  ["climate", "set_temperature", "temperature", degrees],
  ["climate", "set_temperature", "target_temp_low", degrees],
  ["climate", "set_temperature", "target_temp_high", degrees],
  [
    "climate",
    "set_temperature",
    "hvac_mode",
    { good: HVAC, bad: ["", "HEAT", "heat ", "boil", 1, null, undefined, ["heat"], {}] },
  ],
  [
    "climate",
    "set_hvac_mode",
    "hvac_mode",
    { good: HVAC, bad: ["", "HEAT", "heat ", "boil", 1, null, undefined, ["heat"], {}] },
  ],
  [
    "climate",
    "set_preset_mode",
    "preset_mode",
    {
      good: ["eco", "away", "Comfort mode", "a".repeat(64)],
      bad: ["", "a".repeat(65), "a\u202eb", "a\u200bb", "a\nb", "a\u0000b", 1, null, undefined, {}],
    },
  ],
  [
    "fan",
    "set_percentage",
    "percentage",
    { good: [0, 33, 100], bad: [...NOT_NUMBERS, 12.5, -1, 101] },
  ],
  ["fan", "oscillate", "oscillating", flag],
  [
    "media_player",
    "volume_set",
    "volume_level",
    { good: [0, 0.35, 1], bad: [...NOT_NUMBERS, -0.01, 1.01, 50] },
  ],
  ["media_player", "volume_mute", "is_volume_muted", flag],
  // Exactly one, and only with home/speaker-check.ts, which looks who it is.
  [
    "media_player",
    "join",
    "group_members",
    {
      good: [["media_player.b"]],
      bad: [[], ["media_player.b", "media_player.c"], "media_player.b", [1], [null], null, {}],
    },
  ],
  ...["number", "input_number"].map((domain): [string, string, string, Case] => [
    domain,
    "set_value",
    "value",
    { good: [0, -12.5, 1e6], bad: NOT_NUMBERS },
  ]),
  ...["select", "input_select"].map((domain): [string, string, string, Case] => [
    domain,
    "select_option",
    "option",
    { good: ["", "Away", "a".repeat(255)], bad: ["a".repeat(256), 1, null, undefined, ["a"], {}] },
  ]),
  // Which ones a TV has is checked against the TV itself: see remote.test.ts.
  ...(
    [
      ["media_player", "select_source", "source"],
      ["media_player", "button", "button"],
      ["remote", "send_command", "command"],
      ["remote", "turn_on", "activity"],
    ] as const
  ).map(([domain, service, key]): [string, string, string, Case] => [
    domain,
    service,
    key,
    { good: ["up"], bad: ["a".repeat(256), 1, null, undefined, ["up"], {}] },
  ]),
];

/** A value for a key that passes, to build data with. */
function valid(domain: string, service: string, key: string): unknown {
  const row = TABLE.find((r) => r[0] === domain && r[1] === service && r[2] === key);
  return row?.[3].good[0];
}

test("the table in the test and the table in deliberate.ts are the same", () => {
  const actual: string[] = [];
  for (const [domain, services] of ALLOWED_SERVICE_DATA) {
    for (const [service, keys] of services) {
      for (const key of keys.keys()) actual.push(`${domain}.${service}.${key}`);
    }
  }
  const expected = TABLE.map(([d, s, k]) => `${d}.${s}.${k}`);
  assert.deepEqual(actual.sort(), expected.sort());
  assert.deepEqual(
    [...ALLOWED_DATA_KEYS],
    [...new Set(TABLE.map((r) => r[2]))].sort(),
    "the flat list is the keys of all pairs",
  );
});

for (const [domain, service, key, cases] of TABLE) {
  const id = `${domain}.thing`;
  test(`${domain}.${service}: ${key} takes only values that make sense`, () => {
    for (const value of cases.good) {
      // climate.set_temperature has a combined rule: a range needs both ends, so leave it out here
      const data =
        key === "target_temp_low"
          ? { [key]: value, target_temp_high: 400 }
          : key === "target_temp_high"
            ? { target_temp_low: -100, [key]: value }
            : service === "set_temperature" && key === "hvac_mode"
              ? { temperature: 20, [key]: value }
              : { [key]: value };
      assert.equal(dataProblem(data, id, service), null, `${key}=${String(value)}`);
    }
    for (const value of cases.bad) {
      assert.match(
        dataProblem({ [key]: value }, id, service) ?? "",
        /not valid/,
        `${key}=${String(value)}`,
      );
    }
  });
}

test("a key of one pair is refused on every other pair and every other domain", () => {
  const pairs = new Set(TABLE.map(([d, s]) => `${d}\u0000${s}`));
  for (const [domain, service, key] of TABLE) {
    for (const other of pairs) {
      const [d, s] = other.split("\u0000") as [string, string];
      const allowed = TABLE.some((r) => r[0] === d && r[1] === s && r[2] === key);
      if (allowed) continue;
      const value = valid(domain, service, key);
      assert.match(
        dataProblem({ [key]: value }, `${d}.thing`, s) ?? "",
        /not allowed for this service/,
        `${key} on ${d}.${s}`,
      );
    }
  }
});

test("an unknown service, domain or spelling takes no keys at all", () => {
  const keys = [...new Set(TABLE.map((r) => r[2]))];
  const cases: [string, string][] = [
    ["light.thing", "toggle"],
    ["light.thing", "Turn_On"],
    ["light.thing", " turn_on"],
    ["light.thing", "turn_on "],
    ["light.thing", "turn_on\u0000"],
    ["light.thing", ""],
    ["light.thing", "constructor"],
    ["light.thing", "__proto__"],
    ["light.thing", "hasOwnProperty"],
    ["switch.thing", "turn_on"],
    ["script.thing", "turn_on"],
    ["lock.thing", "toggle"],
    ["cover.thing", "toggle"],
    ["cover.thing", "open_cover"],
    ["alarm_control_panel.thing", "alarm_trigger"],
    ["constructor.thing", "turn_on"],
    ["__proto__.thing", "turn_on"],
    ["thing", "turn_on"],
    ["", ""],
  ];
  for (const [id, service] of cases) {
    for (const key of keys) {
      assert.match(
        dataProblem({ [key]: 1 }, id, service) ?? "",
        /not allowed for this service/,
        `${key} on ${id} ${service}`,
      );
    }
    assert.equal(dataProblem({}, id, service), null, `no data on ${id} ${service}`);
    assert.equal(dataProblem(undefined, id, service), null, `undefined on ${id} ${service}`);
  }
});

test("the domain is read the way the rest of the code reads it", () => {
  assert.equal(dataProblem({ brightness: 5 }, " Light.thing", "turn_on"), null);
  assert.equal(dataProblem({ brightness: 5 }, "LIGHT.thing", "turn_on"), null);
});

test("a key that names a target is on no pair", () => {
  for (const key of ALLOWED_DATA_KEYS) {
    assert.doesNotMatch(key, /_id$|^target$|^entity|^device|^area|^floor|^label/, key);
  }
  for (const key of [
    "entity_id",
    "area_id",
    "device_id",
    "floor_id",
    "label_id",
    "target",
    "Area_Id",
  ]) {
    for (const [domain, service] of new Set(TABLE.map((r) => [r[0], r[1]] as const))) {
      assert.match(
        dataProblem({ [key]: "x" }, `${domain}.thing`, service) ?? "",
        /not allowed for this service/,
        `${key} on ${domain}.${service}`,
      );
    }
  }
});

test("toggle takes no keys on any domain", () => {
  for (const domain of new Set(TABLE.map((r) => r[0]))) {
    assert.equal(ALLOWED_SERVICE_DATA.get(domain)?.has("toggle"), false, domain);
  }
});

test("temperature never goes together with target_temp_low or target_temp_high", () => {
  const id = "climate.thing";
  const service = "set_temperature";
  assert.equal(dataProblem({ temperature: 21 }, id, service), null);
  assert.equal(dataProblem({ target_temp_low: 19, target_temp_high: 23 }, id, service), null);
  assert.equal(dataProblem({ target_temp_low: 19, target_temp_high: 19 }, id, service), null);
  assert.equal(dataProblem({ temperature: 21, hvac_mode: "heat" }, id, service), null);
  assert.equal(
    dataProblem({ target_temp_low: 19, target_temp_high: 23, hvac_mode: "heat_cool" }, id, service),
    null,
  );
  for (const data of [
    { temperature: 21, target_temp_low: 19 },
    { temperature: 21, target_temp_high: 23 },
    { temperature: 21, target_temp_low: 19, target_temp_high: 23 },
  ]) {
    assert.match(dataProblem(data, id, service) ?? "", /one temperature, or a range/);
    assert.throws(() => assertActionShape({ entityId: id, service, data }), { code: "invalid" });
  }
  // half a range, no temperature, a range the wrong way round
  assert.match(
    dataProblem({ target_temp_low: 19 }, id, service) ?? "",
    /one temperature, or a range/,
  );
  assert.match(
    dataProblem({ target_temp_high: 23 }, id, service) ?? "",
    /one temperature, or a range/,
  );
  assert.match(dataProblem({}, id, service) ?? "", /one temperature, or a range/);
  assert.match(
    dataProblem({ hvac_mode: "heat" }, id, service) ?? "",
    /one temperature, or a range/,
  );
  assert.match(
    dataProblem({ target_temp_low: 24, target_temp_high: 20 }, id, service) ?? "",
    /one temperature, or a range/,
  );
  // the same rule does not leak to other services: temperature is not a key of set_hvac_mode
  assert.match(
    dataProblem({ temperature: 21 }, id, "set_hvac_mode") ?? "",
    /not allowed for this service/,
  );
});

test("assertActionShape refuses an unknown pair before anything else", () => {
  assert.throws(
    () => assertActionShape({ entityId: "light.a", service: "toggle", data: { brightness: 1 } }),
    { code: "invalid" },
  );
  assert.throws(
    () =>
      assertActionShape({
        entityId: "cover.a",
        service: "set_cover_position",
        data: { tilt_position: 1 },
      }),
    { code: "invalid" },
  );
  assert.doesNotThrow(() =>
    assertActionShape({
      entityId: "cover.a",
      service: "set_cover_position",
      data: { position: 0 },
    }),
  );
});

test("the message about a value never repeats the value", () => {
  const canary = "canary-".repeat(12);
  const message = dataProblem({ code: canary }, "lock.a", "unlock") ?? "";
  assert.ok(message.length > 0);
  assert.ok(!message.includes("canary"));
  const key = dataProblem({ [`k${canary}`]: 1 }, "lock.a", "unlock") ?? "";
  assert.ok(key.length < 120, "a long key is cut");
});
