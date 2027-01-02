// The tablet at rest (docs/contracts/3.3e-rest.md): what is kept on the device, when it is night, and which alarms
// stand, ended and are new. Invented names only.
import assert from "node:assert/strict";
import { test } from "node:test";
import { ACTION_ANSWER_MS } from "../../src/cards/base/action.ts";
import { LAMP_TOTAL_MS } from "../../src/cards/lamps.ts";
import { modelOf } from "../../src/data/cache.ts";
import { contrastRatio, parseColor } from "../../src/design/contrast.ts";
import { PLACES, restStyles } from "../../src/design/rest-styles.ts";
import { EDIT_REST_WORDS } from "../../src/edit/rest-words.ts";
import { CALL_TIMEOUT_MS } from "../../src/home/ha/settings.ts";
import type { Entity } from "../../src/home/types.ts";
import { AlarmWatch } from "../../src/modules/alarm-watch.ts";
import { clockOf } from "../../src/modules/greeting.ts";
import {
  DAY_CHOICES,
  isNight,
  NIGHT_CHOICES,
  REST,
  restTimes,
} from "../../src/modules/kept-rest.ts";
import { REST_WORDS } from "../../src/modules/rest-words.ts";
import { entity, NOW, snapshotOf } from "./data/support/snapshots.ts";

test("hostile storage gives the normal times, and only a true turns it on", () => {
  for (const text of [null, undefined, "", "{", "null", "[]", "7", '"on"', '{"on":1,"day":"5"}'])
    assert.deepEqual(restTimes(text), REST, String(text));
  assert.deepEqual(restTimes('{"on":true,"day":1e9,"night":-1,"from":1440,"to":null,"more":1}'), {
    ...REST,
    on: true,
  });
  assert.deepEqual(restTimes('{"on":true,"day":60,"night":0.5,"from":0,"to":1438.5}'), {
    on: true,
    day: 60,
    night: 0.5,
    from: 0,
    to: 1438,
  });
  assert.equal(restTimes('{"__proto__":{"on":true}}').on, false);
});

test("every choice is one that the storage takes, and longer than an action can take", () => {
  for (const day of DAY_CHOICES) assert.equal(restTimes(JSON.stringify({ day })).day, day);
  for (const night of NIGHT_CHOICES)
    assert.equal(restTimes(JSON.stringify({ night })).night, night);
  const shortest = restTimes('{"night":0.0001}').night === REST.night ? NIGHT_CHOICES[0] : 0;
  assert.ok(shortest * 60_000 > Math.max(ACTION_ANSWER_MS, LAMP_TOTAL_MS, CALL_TIMEOUT_MS));
});

test("the night goes over midnight, and twice the same time is no night", () => {
  const at = (text: string, from = REST.from, to = REST.to) => {
    const [hours = 0, minutes = 0] = text.split(":").map(Number);
    return isNight(hours * 60 + minutes, { from, to });
  };
  assert.deepEqual(
    ["20:59", "21:00", "23:59", "00:00", "06:29", "06:30", "12:00"].map((time) => at(time)),
    [false, true, true, true, true, false, false],
  );
  assert.deepEqual(
    ["00:59", "01:00", "05:00", "23:00"].map((time) => at(time, 60, 300)),
    [false, true, false, false],
  );
  assert.equal(at("10:00", 600, 600), false);
});

test("the night follows the clock on the wall on the days that the clock changes", () => {
  const night = (iso: string) => {
    const [hours = 0, minutes = 0] = clockOf(Date.parse(iso), "Europe/Amsterdam")
      .split(":")
      .map(Number);
    return isNight(hours * 60 + minutes, REST);
  };
  // 2027-03-28: 02:00 becomes 03:00. 06:29 and 06:30 are 04:29 and 04:30 in UTC.
  assert.deepEqual([night("2027-03-28T04:29:00Z"), night("2027-03-28T04:30:00Z")], [true, false]);
  // 2026-10-25: 03:00 becomes 02:00. The day before the same hours are one earlier in UTC.
  assert.deepEqual([night("2026-10-24T04:30:00Z"), night("2026-10-25T04:30:00Z")], [false, true]);
  assert.equal(night("2026-10-25T05:30:00Z"), false);
});

const smoke = (value: string, since = NOW, id = "binary_sensor.smoke"): Entity => {
  const one = entity(id, value, { device_class: "smoke" });
  return { ...one, state: one.state && { ...one.state, lastChanged: since } };
};
const model = (entities: readonly Entity[], freshness: "live" | "stale" | "loading" = "live") =>
  modelOf(snapshotOf({ entities, freshness }));
const ids = (list: readonly { readonly item: { readonly id: string } }[]) =>
  list.map(({ item }) => item.id);

test("an alarm is new until somebody touches the screen, and the newest stands first", () => {
  const watch = new AlarmWatch();
  watch.see(model([smoke("off")]), true);
  assert.equal(watch.news, false);
  watch.see(model([smoke("on"), smoke("on", NOW + 5, "binary_sensor.later")]), true);
  assert.equal(watch.news, true);
  assert.deepEqual(ids(watch.standing), ["binary_sensor.later", "binary_sensor.smoke"]);
  watch.touch();
  assert.equal(watch.news, false);
  // The same alarm again is a new one.
  watch.see(model([smoke("off"), smoke("on", NOW + 5, "binary_sensor.later")]), false);
  watch.see(model([smoke("on", NOW + 9), smoke("on", NOW + 5, "binary_sensor.later")]), false);
  assert.equal(watch.news, true);
});

test("only live data that says that it is over ends an alarm that nobody saw", () => {
  const watch = new AlarmWatch();
  watch.see(model([smoke("on")]), true);
  // The connection goes, comes back half, and the detector is gone or silent.
  for (const next of [
    model([smoke("off")], "stale"),
    model([], "stale"),
    model([smoke("off")], "loading"),
    model([]),
    model([smoke("unavailable")]),
    model([smoke("unknown")]),
  ]) {
    watch.see(next, true);
    assert.deepEqual(ids(watch.standing), ["binary_sensor.smoke"]);
    assert.equal(watch.ended.length, 0);
  }
  assert.equal(watch.standing[0]?.silent, true);
  assert.equal(watch.standing[0]?.since, NOW);
  watch.see(model([smoke("off", NOW + 480_000)]), true);
  assert.equal(watch.standing.length, 0);
  assert.deepEqual(
    watch.ended.map(({ since, until }) => until - since),
    [480_000],
  );
  watch.touch();
  assert.equal(watch.ended.length, 0);
});

test("while somebody is there the page itself shows what there is: nothing is kept", () => {
  const watch = new AlarmWatch();
  watch.see(model([smoke("on")]), false);
  watch.see(model([smoke("unavailable")]), false);
  assert.equal(watch.standing.length, 0);
  assert.equal(watch.ended.length, 0);
});

test("a detector that comes and goes does not fill the screen", () => {
  const watch = new AlarmWatch();
  for (let turn = 0; turn < 50; turn += 1) {
    watch.see(model([smoke("on", NOW + turn)]), true);
    watch.see(model([smoke("off", NOW + turn)]), true);
  }
  assert.equal(watch.ended.length, 6);
  assert.equal(watch.ended[0]?.since, NOW + 49);
});

test("the colours of a tablet at rest can be read", () => {
  const text = restStyles.cssText;
  const color = (name: string) => {
    const found = new RegExp(`--${name}: (#[0-9a-f]{6})`).exec(text)?.[1];
    assert.ok(found, name);
    const parsed = parseColor(found);
    assert.ok(parsed);
    return parsed;
  };
  const ground = color("ground");
  // The time and a sentence of at least 24 px.
  assert.ok(contrastRatio(color("night"), ground) >= 3.05);
  for (const name of ["text", "soft", "attention"])
    assert.ok(contrastRatio(color(name), ground) >= 4.55, name);
  assert.ok(contrastRatio(color("on-alarm"), color("alarm")) >= 4.55);
});

test("the block never stands more than 12 px from the middle, and never twice in the same place", () => {
  const places = Array.from(
    restStyles.cssText.matchAll(/data-place="\d"\] \{\s*--x: (-?\d+)px;\s*--y: (-?\d+)px/g),
    ([, x, y]) => [Number(x), Number(y)] as const,
  );
  // And the middle itself.
  assert.equal(places.length, PLACES - 1);
  for (const [x, y] of places) assert.ok(Math.abs(x) <= 12 && Math.abs(y) <= 12);
  assert.equal(new Set(["0,0", ...places.map(String)]).size, PLACES);
});

test("both languages say everything", () => {
  for (const words of [REST_WORDS, EDIT_REST_WORDS]) {
    assert.deepEqual(Object.keys(words.nl), Object.keys(words.en));
    for (const all of [words.en, words.nl])
      for (const text of Object.values(all)) assert.ok(typeof text === "function" || text !== "");
  }
  assert.equal(EDIT_REST_WORDS.nl.long(1.5), "1,5 minuten");
});
