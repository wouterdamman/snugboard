import assert from "node:assert/strict";
import { test } from "node:test";
import { buildHome } from "../../../src/data/model.ts";
import {
  type SecurityLevel,
  securityGroupOf,
  securityItems,
  securityLevel,
  securitySummary,
} from "../../../src/data/security.ts";
import { isReliedOn, securityLine, warns } from "../../../src/data/security-page.ts";
import type { Item } from "../../../src/data/types.ts";
import type { Entity } from "../../../src/home/types.ts";
import { enPages } from "../../../src/i18n/en-pages.ts";
import { nlPages } from "../../../src/i18n/nl-pages.ts";
import { entity, snapshotOf } from "./support/snapshots.ts";

const enSecurityLine = enPages.security.line;
const nlSecurityLine = nlPages.security.line;

function itemOf(e: Entity): Item {
  const model = buildHome(snapshotOf({ entities: [e] }));
  return model.items.get(e.id) as Item;
}
function levelOf(id: string, value: string, attributes: Record<string, unknown>, live = true) {
  return securityLevel(itemOf(entity(id, value, attributes)), live);
}

type Row = readonly [
  id: string,
  attributes: Record<string, unknown>,
  states: Record<string, SecurityLevel>,
];

// Every row of the table of section 6, with each state it can be in. `unavailable` and `unknown`
// are silent for all of them; they are tested once below.
const ROWS: readonly Row[] = [
  [
    "lock.a",
    {},
    {
      locked: "calm",
      unlocked: "open",
      unlocking: "open",
      locking: "open",
      open: "open",
      opening: "open",
      jammed: "alarm",
      bogus: "silent",
    },
  ],
  [
    "alarm_control_panel.a",
    {},
    {
      disarmed: "calm",
      armed_home: "calm",
      armed_away: "calm",
      armed_night: "calm",
      armed_vacation: "calm",
      armed_custom_bypass: "calm",
      pending: "open",
      arming: "open",
      disarming: "open",
      triggered: "alarm",
      bogus: "silent",
    },
  ],
  [
    "cover.a",
    { device_class: "garage" },
    { closed: "calm", open: "open", opening: "open", closing: "open", bogus: "silent" },
  ],
  [
    "cover.a",
    { device_class: "gate" },
    { closed: "calm", open: "open", opening: "open", closing: "open" },
  ],
  ["binary_sensor.a", { device_class: "garage_door" }, { off: "calm", on: "open" }],
  ["cover.a", { device_class: "door" }, { closed: "calm", open: "open", opening: "open" }],
  ["cover.a", { device_class: "window" }, { closed: "calm", open: "open", closing: "open" }],
  ["binary_sensor.a", { device_class: "door" }, { off: "calm", on: "open", bogus: "silent" }],
  ["binary_sensor.a", { device_class: "window" }, { off: "calm", on: "open" }],
  ["binary_sensor.a", { device_class: "opening" }, { off: "calm", on: "open" }],
  ["binary_sensor.a", { device_class: "smoke" }, { off: "calm", on: "alarm", bogus: "silent" }],
  ["binary_sensor.a", { device_class: "carbon_monoxide" }, { off: "calm", on: "alarm" }],
  ["binary_sensor.a", { device_class: "gas" }, { off: "calm", on: "alarm" }],
  ["binary_sensor.a", { device_class: "heat" }, { off: "calm", on: "alarm" }],
  ["binary_sensor.a", { device_class: "moisture" }, { off: "calm", on: "alarm" }],
  ["siren.a", {}, { off: "calm", on: "alarm", bogus: "silent" }],
  // A cover without a class, or with a class we do not know or that is no text: open counts.
  ["cover.a", {}, { closed: "calm", open: "open", opening: "open", closing: "open" }],
  ["cover.a", { device_class: "teleporter" }, { closed: "calm", open: "open" }],
  ["cover.a", { device_class: 5 }, { closed: "calm", open: "open" }],
  ["cover.a", { device_class: { toString: "x" } }, { closed: "calm", open: "open" }],
  // Binary sensors that report about a lock, or say "unsafe" and "tampering".
  ["binary_sensor.a", { device_class: "lock" }, { off: "calm", on: "open", bogus: "silent" }],
  ["binary_sensor.a", { device_class: "safety" }, { off: "calm", on: "alarm" }],
  ["binary_sensor.a", { device_class: "tamper" }, { off: "calm", on: "alarm" }],
  // Glass break is an alarm. A vibration asks for a look: the sensor can be on a washing machine.
  [
    "binary_sensor.a",
    { device_class: "glass_break" },
    { off: "calm", on: "alarm", bogus: "silent" },
  ],
  ["binary_sensor.a", { device_class: "vibration" }, { off: "calm", on: "open", bogus: "silent" }],
  // A valve: open is not a warning.
  [
    "valve.a",
    {},
    { open: "calm", closed: "calm", opening: "calm", closing: "calm", bogus: "silent" },
  ],
];

for (const [id, attributes, states] of ROWS) {
  for (const [value, expected] of Object.entries(states)) {
    test(`${id} ${JSON.stringify(attributes)} ${value} is ${expected}`, () => {
      assert.equal(levelOf(id, value, attributes), expected);
    });
  }
}

test("a calm state on old data is unsure, and a warning stays a warning", () => {
  assert.equal(levelOf("lock.a", "locked", {}, false), "unsure");
  assert.equal(levelOf("valve.a", "closed", {}, false), "unsure");
  assert.equal(levelOf("binary_sensor.a", "off", { device_class: "smoke" }, false), "unsure");
  assert.equal(levelOf("lock.a", "unlocked", {}, false), "open");
  assert.equal(levelOf("lock.a", "jammed", {}, false), "alarm");
  assert.equal(levelOf("binary_sensor.a", "on", { device_class: "smoke" }, false), "alarm");
  assert.equal(levelOf("siren.a", "on", {}, false), "alarm");
});

test("unavailable, unknown and no state are silent, also on old data", () => {
  for (const live of [true, false]) {
    for (const value of ["unavailable", "unknown"]) {
      assert.equal(levelOf("lock.a", value, {}, live), "silent");
      assert.equal(levelOf("binary_sensor.a", value, { device_class: "smoke" }, live), "silent");
      assert.equal(levelOf("valve.a", value, {}, live), "silent");
    }
    const none = itemOf(entity("lock.a", "on", {}, { noState: true }));
    assert.equal(securityLevel(none, live), "silent");
  }
});

test("what belongs on the page: the rest of the table", () => {
  const group = (id: string, value: string, attributes: Record<string, unknown> = {}) =>
    securityGroupOf(itemOf(entity(id, value, attributes)));
  assert.equal(group("lock.a", "locked"), "locks");
  assert.equal(group("binary_sensor.a", "on", { device_class: "lock" }), "locks");
  assert.equal(group("cover.a", "closed", { device_class: "garage" }), "entries");
  assert.equal(group("cover.a", "closed"), "entries");
  assert.equal(group("binary_sensor.a", "off", { device_class: "door" }), "doors");
  assert.equal(group("siren.a", "off"), "detectors");
  assert.equal(group("valve.a", "open"), "valves");
  // Not here: a problem of any device, a number, motion, a camera, a harmless cover, a light.
  assert.equal(group("binary_sensor.a", "on", { device_class: "problem" }), null);
  assert.equal(group("binary_sensor.a", "on", { device_class: "motion" }), null);
  assert.equal(group("binary_sensor.a", "on", { device_class: "battery" }), null);
  assert.equal(
    group("sensor.a", "400", { device_class: "carbon_monoxide", unit_of_measurement: "ppm" }),
    null,
  );
  assert.equal(group("camera.a", "idle"), null);
  assert.equal(group("cover.a", "open", { device_class: "blind" }), null);
  assert.equal(group("light.a", "on"), null);
  assert.equal(group("switch.a", "on"), null);
});

test("a binary sensor without a class that is unavailable or without a state could be the smoke detector", () => {
  const group = (e: Entity) => securityGroupOf(itemOf(e));
  assert.equal(group(entity("binary_sensor.a", "unavailable")), "detectors");
  assert.equal(group(entity("binary_sensor.a", "on", {}, { noState: true })), "detectors");
  assert.equal(group(entity("binary_sensor.a", "unavailable", { device_class: "" })), "detectors");
  assert.equal(
    group(entity("binary_sensor.a", "unavailable", { device_class: "   " })),
    "detectors",
  );
  assert.equal(group(entity("binary_sensor.a", "unavailable", { device_class: 7 })), "detectors");
  assert.equal(levelOf("binary_sensor.a", "unavailable", {}), "silent");
  // `unknown` and a live state without a class: Home Assistant has no class for those.
  assert.equal(group(entity("binary_sensor.a", "unknown")), null);
  assert.equal(group(entity("binary_sensor.a", "on")), null);
  // A known class that is not ours stays out, also when unavailable.
  assert.equal(group(entity("binary_sensor.a", "unavailable", { device_class: "motion" })), null);
});

test("hostile classes: any type, any case, any padding", () => {
  assert.equal(levelOf("binary_sensor.a", "on", { device_class: "  SMOKE " }), "alarm");
  assert.equal(levelOf("binary_sensor.a", "on", { device_class: " Lock\n" }), "open");
  assert.equal(levelOf("binary_sensor.a", "on", { device_class: " TAMPER" }), "alarm");
  assert.equal(levelOf("cover.a", "open", { device_class: " Garage " }), "open");
  for (const bad of [
    null,
    undefined,
    0,
    1,
    true,
    [],
    ["smoke"],
    {},
    "__proto__",
    "constructor",
    "toString",
  ]) {
    const item = itemOf(entity("binary_sensor.a", "on", { device_class: bad }));
    assert.equal(securityGroupOf(item), null, String(bad));
    const cover = itemOf(entity("cover.a", "open", { device_class: bad }));
    assert.equal(securityGroupOf(cover), "entries", String(bad));
    assert.equal(securityLevel(cover, true), "open", String(bad));
  }
});

test("a name never decides: a smoke-looking name on a light stays out, a plain name stays in", () => {
  const named = entity("light.smoke_detector_alarm", "on", {}, { name: "Smoke alarm" });
  assert.equal(securityGroupOf(itemOf(named)), null);
  const plain = entity("lock.x", "locked", {}, { name: "Lamp" });
  assert.equal(securityGroupOf(itemOf(plain)), "locks");
});

test("hidden and diagnostic items count", () => {
  const model = buildHome(
    snapshotOf({
      entities: [
        entity("binary_sensor.h", "on", { device_class: "smoke" }, { hidden: true }),
        entity("lock.d", "unlocked", {}, { category: "diagnostic" }),
        entity("lock.c", "locked", {}, { category: "config" }),
      ],
    }),
  );
  assert.equal(securityItems(model).length, 3);
  const summary = securitySummary(model);
  assert.deepEqual(
    summary.alarm.map((i) => i.id),
    ["binary_sensor.h"],
  );
  assert.deepEqual(
    summary.open.map((i) => i.id),
    ["lock.d"],
  );
  assert.equal(summary.total, 3);
});

function summaryOf(entities: readonly Entity[], freshness: "live" | "stale" | "loading" = "live") {
  return securitySummary(buildHome(snapshotOf({ entities, freshness })));
}

test("an empty house says none, a loading one says loading", () => {
  assert.equal(summaryOf([]).state, "none");
  assert.equal(summaryOf([entity("light.a", "on")]).state, "none");
  assert.equal(summaryOf([], "loading").state, "loading");
  assert.equal(summaryOf([entity("lock.a", "locked")], "loading").state, "loading");
});

const CALM = [
  entity("lock.a", "locked"),
  entity("binary_sensor.b", "off", { device_class: "smoke" }),
  entity("cover.c", "closed", { device_class: "garage" }),
  entity("valve.d", "open"),
];

test("calm only when every item is calm, and the count is how many report", () => {
  const summary = summaryOf(CALM);
  assert.equal(summary.state, "calm");
  assert.equal(summary.total, 4);
  assert.equal(securityLine(summary, enSecurityLine), "All 4 report, and nothing needs attention.");
  assert.match(securityLine(summary, nlSecurityLine), /^Alle 4 /);
});

test("one silent item: attention, never calm", () => {
  const summary = summaryOf([...CALM, entity("lock.s", "unavailable")]);
  assert.equal(summary.state, "attention");
  assert.equal(summary.silent.length, 1);
  assert.equal(securityLine(summary, enSecurityLine), "1 thing is not reporting.");
});

test("one unknown item is silent", () => {
  const summary = summaryOf([
    ...CALM,
    entity("binary_sensor.u", "unknown", { device_class: "smoke" }),
  ]);
  assert.equal(summary.state, "attention");
  assert.deepEqual(
    summary.silent.map((i) => i.id),
    ["binary_sensor.u"],
  );
});

test("one open item says how many are open, not calm", () => {
  const summary = summaryOf([...CALM, entity("lock.o", "unlocked"), entity("lock.p", "unlocked")]);
  assert.equal(summary.state, "attention");
  assert.equal(securityLine(summary, enSecurityLine), "2 things are open, unlocked or active.");
});

test("an alarm beats attention and the line says both", () => {
  const summary = summaryOf([
    entity("lock.o", "unlocked"),
    entity("binary_sensor.a", "on", { device_class: "smoke" }),
    entity("lock.s", "unknown"),
  ]);
  assert.equal(summary.state, "alarm");
  assert.equal(
    securityLine(summary, enSecurityLine),
    "Alarm: 1 thing needs you now. 1 thing is open, unlocked or active. 1 thing is not reporting.",
  );
});

test("old data: calm becomes unsure, and the words say it is not known", () => {
  const summary = summaryOf(CALM, "stale");
  assert.equal(summary.state, "unsure");
  assert.equal(summary.unsure.length, 4);
  const line = securityLine(summary, enSecurityLine);
  assert.match(line, /not known/);
  assert.doesNotMatch(line, /nothing needs attention|report/);
});

test("a warning on old data stays a warning", () => {
  const summary = summaryOf([...CALM, entity("lock.o", "unlocked")], "stale");
  assert.equal(summary.state, "attention");
  assert.equal(summary.open.length, 1);
  const alarm = summaryOf([entity("siren.a", "on")], "stale");
  assert.equal(alarm.state, "alarm");
});

test("a connection that is not connected is old data too", () => {
  const snapshot = { ...snapshotOf({ entities: CALM }), connection: "reconnecting" as const };
  assert.equal(securitySummary(buildHome(snapshot)).state, "unsure");
});

test("the calm words appear only when every item is calm", () => {
  const calmWords = [
    ...[1, 2, 7].map((n) => enSecurityLine.calm(n)),
    ...[1, 2, 7].map((n) => nlSecurityLine.calm(n)),
  ];
  const mixed = [
    summaryOf([...CALM, entity("lock.s", "unavailable")]),
    summaryOf([...CALM, entity("lock.o", "unlocked")]),
    summaryOf([entity("siren.a", "on")]),
    summaryOf(CALM, "stale"),
    summaryOf([], "live"),
    summaryOf(CALM, "loading"),
  ];
  for (const summary of mixed) {
    for (const words of [enSecurityLine, nlSecurityLine]) {
      const line = securityLine(summary, words);
      assert.ok(!calmWords.includes(line), line);
      assert.doesNotMatch(line, /\b(safe|secure|veilig|beveiligd)\b/i);
    }
  }
});

test("no word of the line claims safe or secure", () => {
  for (const words of [enSecurityLine, nlSecurityLine]) {
    for (const text of [
      words.loading,
      words.none,
      words.alarm(1),
      words.alarm(3),
      words.open(1),
      words.open(3),
      words.silent(1),
      words.silent(3),
      words.unsure(1),
      words.unsure(3),
      words.calm(1),
      words.calm(3),
    ]) {
      assert.doesNotMatch(text, /safe|secur|veilig|beveilig|bescherm|protect/i, text);
    }
  }
});

test("the summary is cached per model", () => {
  const model = buildHome(snapshotOf({ entities: CALM }));
  assert.equal(securitySummary(model), securitySummary(model));
  assert.equal(securityItems(model), securityItems(model));
});

test("a huge house of 2000 safety things is fast", () => {
  const entities: Entity[] = [];
  for (let i = 0; i < 2000; i += 1)
    entities.push(entity(`lock.l${i}`, i % 50 === 0 ? "unlocked" : "locked"));
  const model = buildHome(snapshotOf({ entities }));
  const start = performance.now();
  const summary = securitySummary(model);
  const ms = performance.now() - start;
  assert.equal(summary.open.length, 40);
  console.log(`securitySummary of 2000 items: ${ms.toFixed(2)} ms`);
  assert.ok(ms < 50);
});

test("everything on the page is relied on, and motion and batteries too", () => {
  for (const [id, attributes, states] of ROWS) {
    for (const value of Object.keys(states)) {
      const item = itemOf(entity(id, value, attributes));
      assert.equal(isReliedOn(item), true, `${id} ${JSON.stringify(attributes)} ${value}`);
      const level = states[value];
      assert.equal(warns(item), level === "alarm" || level === "open", `${id} ${value}`);
    }
  }
  const motion = itemOf(entity("binary_sensor.a", "off", { device_class: "motion" }));
  const battery = itemOf(entity("binary_sensor.a", "on", { device_class: "battery" }));
  for (const item of [motion, battery]) {
    assert.equal(isReliedOn(item), true);
    // Not on the page, so the page has no opinion: the card itself says how loud it is.
    assert.equal(warns(item), false);
  }
  for (const id of ["light.a", "switch.a", "climate.a", "sun.a"]) {
    assert.equal(isReliedOn(itemOf(entity(id, "on", {}))), false, id);
  }
});

for (const device_class of ["glass_break", "vibration"]) {
  const sensor = (value: string, options = {}) =>
    itemOf(entity("binary_sensor.a", value, { device_class }, options));
  test(`${device_class}: a detector that people rely on, never calm without a report`, () => {
    assert.equal(securityGroupOf(sensor("off")), "detectors");
    assert.equal(isReliedOn(sensor("off")), true);
    assert.equal(warns(sensor("on")), true);
    assert.equal(warns(sensor("off")), false);
    assert.equal(securityLevel(sensor("off"), false), "unsure");
    for (const live of [true, false])
      for (const value of ["unavailable", "unknown"])
        assert.equal(securityLevel(sensor(value), live), "silent");
  });
}

test("a sensor of the class sound is not a detector: a sound is not broken glass", () => {
  const item = itemOf(entity("binary_sensor.a", "on", { device_class: "sound" }));
  assert.equal(securityGroupOf(item), null);
});

test("a tamper sensor is a detector", () => {
  const item = itemOf(entity("binary_sensor.a", "off", { device_class: "tamper" }));
  assert.equal(securityGroupOf(item), "detectors");
});
