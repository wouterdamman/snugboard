// The modules (docs/contracts/3.2-modules.md): their options as hostile input, what counts as going on, and
// what the tiles and the list say. Invented names only.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { modelOf } from "../../src/data/cache.ts";
import { mergeSettings, safetyOf } from "../../src/data/settings.ts";
import type { Item } from "../../src/data/types.ts";
import { type Layer, ownRows, rebase, withSettings } from "../../src/edit/layers.ts";
import {
  KNOWN_STATES,
  neverShows,
  oddState,
  statesFor,
  withMoved,
  withNewRow,
  withOption,
  withoutRow,
  withRow,
  withWhen,
} from "../../src/edit/modules.ts";
import type { Entity } from "../../src/home/types.ts";
import { controlsOf, lampsOf } from "../../src/modules/controls.ts";
import { momentOf, nowOf, weatherOf } from "../../src/modules/facts.ts";
import { canTakePart, GOING_ON, goingOn } from "../../src/modules/going-on.ts";
import { greetingOf } from "../../src/modules/greeting.ts";
import { MAX_ROWS, moduleOptions, rowsOf, SIGNS } from "../../src/modules/options.ts";
import { MODULE_WORDS } from "../../src/modules/words.ts";
import { area, entity, snapshotOf } from "./data/support/snapshots.ts";

const inRoom = { areaId: "r" };
const homeOf = (entities: readonly Entity[], freshness: "live" | "stale" = "live") =>
  snapshotOf({ areas: [area("r"), area("away")], entities, freshness });
const itemOf = (one: Entity) => modelOf(homeOf([one])).items.get(one.id) as Item;
const now = (rows: object, more: object = {}) => ({ now: { on: true, rows, ...more } });

function said(entities: readonly Entity[], ...layers: readonly unknown[]) {
  const options = moduleOptions(layers).now;
  assert.ok(options);
  const { going, unknown } = nowOf(options, modelOf(homeOf(entities)), "en");
  return { lines: going.map(({ name, text }) => `${name}: ${text}`), unknown, all: going };
}

test("a length of time has whole words for a screen reader, and in Dutch also hours and days", () => {
  const line = (language: "en" | "nl", value: string, unit: unknown, kind = "duration") => {
    const item = entity("sensor.left", value, { device_class: kind, unit_of_measurement: unit });
    const options = moduleOptions([
      { now: { on: true, rows: { left: { entity: "sensor.left", above: 0 } } } },
    ]).now;
    assert.ok(options);
    const [found] = nowOf(options, modelOf(homeOf([item])), language).going;
    return found && [found.text, found.spoken];
  };
  assert.deepEqual(line("en", "42", "min"), ["42 min", "42 minutes"]);
  assert.deepEqual(line("nl", "1", "min"), ["1 min", "1 minuut"]);
  assert.deepEqual(line("en", "1", "h"), ["1 h", "1 hour"]);
  assert.deepEqual(line("nl", "1", "h"), ["1 uur", null]);
  assert.deepEqual(line("nl", "3", "d"), ["3 dagen", null]);
  // Another thing with the same unit, and a unit that is not ours.
  assert.deepEqual(line("en", "42", "min", "distance"), ["42 min", null]);
  assert.deepEqual(line("en", "42", "constructor"), ["42 constructor", null]);
});

test("every module is off by default, and then there is no file to fetch", () => {
  assert.deepEqual(moduleOptions([]), { greeting: null, now: null, controls: null });
  for (const layer of [{}, { modules: {} }, { modules: { greeting: { on: false } } }, null])
    assert.equal(mergeSettings(layer).modules, undefined);
  assert.ok(mergeSettings({ modules: { greeting: { on: true } } }).modules);
  // A person turned off what the house turned on.
  const house = { modules: { greeting: { on: true } } };
  assert.equal(mergeSettings(house, { modules: { greeting: { on: false } } }).modules, undefined);
});

test("options that are not ours or of a wrong type are as if they were not there", () => {
  const nonsense = [
    5,
    "on",
    [],
    { clock: { on: true } },
    { greeting: "yes", now: [] },
    { greeting: { on: "true" }, now: { on: {} } },
    JSON.parse('{"__proto__": {"greeting": {"on": true}}, "constructor": {"on": true}}'),
  ];
  for (const layer of nonsense)
    assert.deepEqual(moduleOptions([layer]), {
      greeting: null,
      now: null,
      controls: null,
    });
  const [row] = rowsOf([
    now({
      a: {
        entity: "x.y",
        is: "run",
        above: "5",
        below: Number.NaN,
        title: 5,
        open: "https://x.org",
      },
      b: { is: ["run"] },
      c: 5,
    }),
  ]);
  assert.deepEqual(row, {
    key: "a",
    entity: "x.y",
    is: undefined,
    isNot: undefined,
    above: undefined,
    below: undefined,
    title: undefined,
    textFrom: undefined,
    open: undefined,
    room: undefined,
    icon: undefined,
    always: false,
    hidden: false,
  });
  // A key like any other, and a limit.
  const strange = JSON.parse(
    '{"__proto__": {"entity": "light.a"}, "constructor": {"entity": "light.b"}}',
  );
  assert.deepEqual(
    rowsOf([now(strange)]).map(({ key }) => key),
    ["__proto__", "constructor"],
  );
  const many = Object.fromEntries(
    Array.from({ length: 999 }, (_, at) => [`k${at}`, { entity: "a.b" }]),
  );
  assert.equal(rowsOf([now(many)]).length, MAX_ROWS);
});

test("a person hides or changes a row of the house, but not one that always shows", () => {
  const entities = [entity("light.a", "on", {}, inRoom), entity("light.b", "on", {}, inRoom)];
  const house = now({ a: { entity: "light.a" }, b: { entity: "light.b", always: true } });
  const hide = now({ a: { hidden: true }, b: { hidden: true, is: ["never"], title: "Other" } });
  assert.deepEqual(said(entities, house).lines, ["light.b: On", "light.a: On"]);
  assert.deepEqual(said(entities, house, hide).lines, ["light.b: On"]);
  // Also not by turning Now off.
  const off = { now: { on: false } };
  assert.deepEqual(said(entities, house, off).lines, ["light.b: On"]);
  assert.ok(mergeSettings({ modules: house }, { modules: off }).modules);
  // The house itself can turn it off.
  assert.equal(moduleOptions([{ now: { ...house.now, on: false } }]).now, null);
});

test("a row shows while every condition holds", () => {
  const program = (state: string) => entity("sensor.washer", state);
  const row = (more: object) => now({ a: { entity: "sensor.washer", ...more } });
  // It always holds a text: that is not something going on.
  assert.deepEqual(said([program("run")], row({})).lines, []);
  assert.deepEqual(said([program("run")], row({ is: ["run"] })).lines, ["sensor.washer: Run"]);
  assert.deepEqual(said([program("Run")], row({ is: ["run"] })).lines, []);
  assert.deepEqual(said([program("run")], row({ is: [] })).lines, []);
  assert.deepEqual(said([program("run")], row({ is_not: ["off"] })).lines.length, 1);
  assert.deepEqual(said([program("off")], row({ is_not: ["off"] })).lines, []);
  assert.deepEqual(said([program("5.5")], row({ above: 5 })).lines, ["sensor.washer: 5.5"]);
  assert.deepEqual(said([program("5")], row({ above: 5 })).lines, []);
  assert.deepEqual(said([program("5")], row({ above: 4, below: 5 })).lines, []);
  assert.deepEqual(said([program("run")], row({ above: 0 })).lines, []);
});

test("a row says its title and the state of something else", () => {
  const all = [
    entity("binary_sensor.dryer", "on", { device_class: "running" }, inRoom),
    entity("sensor.left", "42", { unit_of_measurement: "min" }),
  ];
  const row = { entity: "binary_sensor.dryer", title: "Dryer", text_from: "sensor.left" };
  assert.deepEqual(said(all, now({ a: row })).lines, ["Dryer: 42 min"]);
  assert.deepEqual(said(all, now({ a: { ...row, text_from: undefined } })).lines, [
    "Dryer: Running",
  ]);
  // The text does not report: the row stays and says so.
  assert.deepEqual(said(all.slice(0, 1), now({ a: row })).lines, ["Dryer: Not reporting"]);
});

test("a thing that does not report is named, and never shown as calm or as going on", () => {
  const all = [entity("vacuum.a", "unavailable"), entity("sensor.b", "unknown")];
  const { lines, unknown } = said(
    all,
    now({
      a: { entity: "vacuum.a", title: "Robot" },
      b: { entity: "sensor.b", is_not: ["off"] },
      c: { entity: "sensor.gone", is: ["run"], title: "Washer" },
    }),
  );
  assert.deepEqual(lines, []);
  assert.deepEqual(unknown, ["Robot", "sensor.b", "Washer"]);
});

test("a tap opens only what is there", () => {
  const door = entity("binary_sensor.door", "on", { device_class: "door" }, inRoom);
  const to = (more: object, one: Entity = door) => {
    const [line] = said([one], now({ a: { entity: one.id, ...more } })).all;
    return [line?.to, line?.details];
  };
  assert.deepEqual(to({}), [null, null]);
  assert.deepEqual(to({ open: "room" }), [{ page: "room", id: "r" }, null]);
  assert.deepEqual(to({ open: "room", room: "away" }), [{ page: "room", id: "away" }, null]);
  assert.deepEqual(to({ open: "room", room: "nowhere" }), [null, null]);
  assert.deepEqual(to({ open: "security" }), [{ page: "security" }, null]);
  assert.deepEqual(to({ open: "details" }), [null, "binary_sensor.door"]);
  // No history for it: no button that does nothing.
  assert.deepEqual(to({ open: "details" }, entity("vacuum.a", "cleaning")), [null, null]);
});

test("an alarm stands in its own line and not in the list, and the menu does not offer it", () => {
  const water = entity("binary_sensor.water", "on", { device_class: "moisture" }, inRoom);
  assert.equal(canTakePart(itemOf(water)), false);
  const row = { entity: water.id, is: ["on"], always: true };
  assert.deepEqual(said([water], now({ a: row })).lines, []);
});

test("what goes on follows the domain and the class, never the name", () => {
  const cases: readonly (readonly [Entity, string | null])[] = [
    [entity("light.a", "on"), "on"],
    [entity("light.a", "off"), null],
    [entity("vacuum.a", "cleaning"), "cleaning"],
    [entity("vacuum.a", "docked"), null],
    [entity("weather.a", "rainy"), "rain"],
    [entity("weather.a", "sunny"), null],
    [entity("climate.a", "heat", { hvac_action: "heating" }), "heating"],
    [entity("climate.a", "heat", { hvac_action: "idle" }), null],
    [entity("climate.a", "heat"), null],
    [entity("binary_sensor.a", "on", { device_class: "running" }), "running"],
    [entity("binary_sensor.a", "on", { device_class: "smoke" }), null],
    [entity("sensor.a", "Washing machine running"), null],
    [entity("lock.a", "unlocked"), null],
  ];
  for (const [one, word] of cases) assert.equal(goingOn(itemOf(one)), word, one.id);
  for (const { going } of Object.values(MODULE_WORDS))
    assert.deepEqual(Object.keys(going).sort(), [...GOING_ON].sort());
});

test("the greeting follows the time of Home Assistant in its zone", () => {
  const at = Date.UTC(2026, 11, 29, 23, 5);
  assert.deepEqual(momentOf("en", at, "Europe/Amsterdam"), {
    clock: "00:05",
    date: "Wednesday 30 December",
  });
  assert.equal(momentOf("nl", at, "UTC").date, "Dinsdag 29 december");
  // A zone that nobody knows never breaks it.
  assert.match(momentOf("en", at, "<img>").clock, /^\d\d:\d\d$/);
  assert.deepEqual(
    [0, 5, 6, 11, 12, 17, 18, 23].map((hour) =>
      greetingOf("en", Date.UTC(2026, 11, 29, hour, 30), "UTC"),
    ),
    ["Good night", "Good night", "Good morning", "Good morning"].concat([
      "Good afternoon",
      "Good afternoon",
      "Good evening",
      "Good evening",
    ]),
  );
  assert.equal(greetingOf("nl", null, "UTC"), "Hallo");
});

test("the weather comes from the first one that reports, and from nothing that is no weather", () => {
  const model = modelOf(
    homeOf([
      entity("weather.a", "unavailable"),
      entity("weather.b", "rainy", { temperature: -0.4, temperature_unit: "\u00b0F" }),
      entity("weather.c", "constructor", { temperature: "7" }),
      entity("sensor.d", "sunny"),
    ]),
  );
  assert.deepEqual(weatherOf(model, ["weather.a", "weather.b"], "en"), {
    text: "0\u00b0 rain",
    sky: "rainy",
  });
  assert.equal(weatherOf(model, ["weather.c", "sensor.d", "weather.gone"], "en"), null);
});

test("a warning comes first in Now, and says that it is one", () => {
  const entities = [
    entity("light.a", "on", {}, inRoom),
    entity("cover.g", "open", { device_class: "garage" }, inRoom),
    entity("vacuum.v", "error", {}, inRoom),
  ];
  const of = now({
    a: { entity: "light.a" },
    g: { entity: "cover.g" },
    v: { entity: "vacuum.v", is: ["error"] },
  });
  assert.deepEqual(
    said(entities, of).all.map(({ key, warns }) => [key, warns]),
    [
      ["g", true],
      ["v", true],
      ["a", false],
    ],
  );
});

test("the controls are what somebody chose, in that order, and only what can stand there", () => {
  const entities = [
    entity("climate.a", "heat", {}, inRoom),
    entity("media_player.m", "playing", {}, inRoom),
    entity("cover.g", "closed", { device_class: "garage" }, inRoom),
    entity("binary_sensor.g", "off", { device_class: "garage_door" }, inRoom),
    entity("lock.l", "locked", {}, inRoom),
    entity("light.x", "on", {}, inRoom),
    entity("script.s", "off"),
  ];
  const ids = ["script.s", "cover.g", ...entities.map(({ id }) => id), "climate.gone", "__proto__"];
  const settings = mergeSettings({
    modules: { controls: { on: true, items: ids } },
    items: { "media_player.m": { hidden: true } },
  });
  const home = withSettings(homeOf(entities), settings);
  assert.deepEqual(
    controlsOf(home, modelOf(home), ids).map(({ id }) => id),
    ["script.s", "cover.g", "climate.a"],
  );
  assert.deepEqual(moduleOptions([{ controls: { on: true, lamps: "yes", items: 5 } }]).controls, {
    items: [],
    lamps: false,
  });
});

test("all lamps off takes what is on, and nothing while we do not know what asks first", () => {
  const entities = [
    entity("light.a", "on", {}, inRoom),
    entity("light.b", "off", {}, inRoom),
    entity("light.c", "unavailable", {}, inRoom),
  ];
  const home = homeOf(entities);
  assert.deepEqual(lampsOf(home, modelOf(home)), { some: true, on: 1, ids: ["light.a"] });
  // One that asks first counts as on, and the press leaves it alone.
  const asks = withSettings(homeOf([...entities, entity("light.d", "on", {}, inRoom)]), {
    ...mergeSettings({}),
    safety: safetyOf({ deliberate: ["light.a"] }),
  });
  assert.deepEqual(lampsOf(asks, modelOf(asks)), { some: true, on: 2, ids: ["light.d"] });
  const unknown = withSettings(home, { ...mergeSettings({}), safety: null });
  assert.deepEqual(lampsOf(unknown, modelOf(unknown)).ids, []);
  const none = homeOf([]);
  assert.equal(lampsOf(none, modelOf(none)).some, false);
});

test("the gear menu makes rows that the integration accepts", () => {
  const washer = itemOf(entity("sensor.washer", "run", { options: ["run", "off", 5] }));
  let layer: Layer = withOption({}, {}, "now", "on", true);
  layer = withNewRow(layer, [], washer);
  assert.deepEqual(layer, {
    modules: { now: { on: true, rows: { "sensor.washer": { entity: "sensor.washer", is: [] } } } },
  });
  const [row] = rowsOf([layer.modules]);
  assert.ok(row && neverShows(row, washer));
  layer = withNewRow(layer, ["sensor.washer"], washer);
  assert.deepEqual(Object.keys(ownRows(layer)), ["sensor.washer", "sensor.washer-2"]);
  layer = withWhen(layer, "sensor.washer", "is", ["run"]);
  layer = withWhen(layer, "sensor.washer", "above", 5);
  assert.deepEqual(ownRows(layer)["sensor.washer"], { entity: "sensor.washer", above: 5 });
  layer = withMoved(layer, Object.keys(ownRows(layer)), "sensor.washer-2", -1);
  assert.deepEqual(
    rowsOf([layer.modules]).map(({ key }) => key),
    ["sensor.washer-2", "sensor.washer"],
  );
  layer = withoutRow(withoutRow(layer, "sensor.washer"), "sensor.washer-2");
  assert.deepEqual(layer, { modules: { now: { on: true } } });
  // What the house says already is not stored.
  assert.deepEqual(withOption(layer, layer, "now", "on", true), {});
  assert.deepEqual(statesFor(washer, ["gone"]), ["gone", "run", "off"]);
  assert.deepEqual(statesFor(itemOf(entity("sensor.a", "unavailable")), []), []);
});

test("a state that will not match is found, and the one that it should be", () => {
  const washer = itemOf(
    entity("sensor.washer", "not_running", { options: ["Run", "not_running"] }),
  );
  assert.equal(oddState(washer, "Run"), null);
  // Not the same text, so it never matches: it only looks the same.
  for (const typed of ["run", "RUN", "R un"])
    assert.deepEqual(oddState(washer, typed), { known: "Run" });
  assert.deepEqual(oddState(washer, "Not running"), { known: "not_running" });
  assert.deepEqual(oddState(washer, "Spinning"), { known: null });
  // Without a list only what it has now, and what Home Assistant defines for the domain.
  assert.deepEqual(oddState(itemOf(entity("sensor.a", "Idle")), "idle"), { known: "Idle" });
  assert.deepEqual(oddState(itemOf(entity("vacuum.a", "docked")), "Cleaning"), {
    known: "cleaning",
  });
  assert.equal(oddState(itemOf(entity("vacuum.a", "docked")), "cleaning"), null);
  assert.deepEqual(oddState(itemOf(entity("sensor.a", "unavailable")), "run"), { known: null });
  // Everything that can take part and has states of its own has a list.
  for (const domain of Object.keys(KNOWN_STATES))
    assert.ok(canTakePart(itemOf(entity(`${domain}.a`, "x"))), domain);
});

test("what cannot be compared is not known, and never left out in silence", () => {
  const text = [entity("sensor.a", "error")];
  for (const when of [{ above: 5 }, { below: 5 }, { above: 1, below: 5 }]) {
    const { lines, unknown } = said(text, now({ a: { entity: "sensor.a", ...when } }));
    assert.deepEqual([lines, unknown], [[], ["sensor.a"]]);
  }
  const empty = [entity("sensor.a", " ")];
  for (const when of [{ is: ["run"] }, { is_not: ["run"] }, { above: 5 }])
    assert.deepEqual(said(empty, now({ a: { entity: "sensor.a", ...when } })).unknown, [
      "sensor.a",
    ]);
});

test("only the house says that a row always shows", () => {
  const house = now({ a: { entity: "light.a" } });
  const [row] = rowsOf([house, now({ a: { always: true, hidden: true } })]);
  assert.deepEqual([row?.always, row?.hidden], [false, true]);
  const [mine] = rowsOf([undefined, now({ b: { entity: "light.a", always: true } })]);
  assert.equal(mine?.always, false);
  const off = { now: { on: false, rows: { b: { entity: "light.a", always: true } } } };
  assert.equal(moduleOptions([undefined, off]).now, null);
});

test("two people who change other rows keep both changes", () => {
  const base = withRow({}, "a", { entity: "light.a" });
  const mine = withRow(base, "a", { title: "Mine" });
  const theirs = withRow(base, "b", { entity: "light.b" });
  assert.deepEqual(ownRows(rebase(base, mine, theirs)), {
    a: { entity: "light.a", title: "Mine" },
    b: { entity: "light.b" },
  });
});

test("the settings of the modules never reach the safety settings", () => {
  const home = homeOf([entity("lock.a", "unlocked", {}, inRoom)]);
  const layer = { modules: { now: { on: true, deliberate: [], not_watched: ["lock.a"] } } };
  const model = modelOf(withSettings(home, mergeSettings(layer)));
  assert.equal(model.snapshot.settings?.safety, undefined);
});

test("the sign of a row is the chosen one, else its own, else that of its kind, and never from a name", () => {
  const sign = (one: Entity, icon?: unknown) =>
    said([one], now({ a: { entity: one.id, icon, is: [one.state?.value] } })).all[0]?.sign;
  const washer = { ...entity("sensor.a", "run"), iconName: "mdi:washing-machine" };
  assert.equal(sign(washer), "washer");
  assert.equal(sign(washer, "car"), "car");
  for (const bad of ["mdi:car", "constructor", 5, null]) assert.equal(sign(washer, bad), "washer");
  assert.equal(sign({ ...entity("sensor.a", "run"), name: "Washing machine" }), "other");
  assert.equal(sign({ ...entity("sensor.a", "run"), iconName: "https://x/mdi:car" }), "other");
  assert.equal(sign(entity("media_player.a", "playing")), "music");
  assert.equal(sign(entity("sensor.a", "5", { device_class: "power" })), "power");
});

test("the format and the page know the same signs", () => {
  const schema = JSON.parse(
    readFileSync(
      new URL("../../../custom_components/snugboard/settings.schema.json", import.meta.url),
      "utf8",
    ),
  );
  assert.deepEqual(schema.$defs.now_row.properties.icon.enum, [...SIGNS]);
});
