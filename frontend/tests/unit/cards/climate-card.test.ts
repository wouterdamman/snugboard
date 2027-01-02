// The climate card: a face per mode, what is read from attributes, and what is left out.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  actionOf,
  ClimateCard,
  currentOf,
  currentPreset,
  limitsOf,
  modesOf,
  presetsOf,
  rangeOf,
  targetOf,
} from "../../../src/cards/items/climate-card.ts";
import { modelOf } from "../../../src/data/cache.ts";
import type { Item } from "../../../src/data/types.ts";
import { en } from "../../../src/i18n/en.ts";
import { nl } from "../../../src/i18n/nl.ts";
import { snapshotOf } from "../data/support/snapshots.ts";
import { cardOf, entity, faceOf } from "./support/card.ts";

const climate = (state: string, attributes: Record<string, unknown> = {}) =>
  entity("climate.hall", state, attributes);

function itemOf(state: string, attributes: Record<string, unknown> = {}): Item {
  const home = snapshotOf({ entities: [climate(state, attributes)], freshness: "live" });
  const item = modelOf(home).items.get("climate.hall");
  if (item === undefined) throw new Error("no item");
  return item;
}

/** Values of the wrong type or outside every limit, for every number that is read. */
const BAD_NUMBERS: unknown[] = [
  "21",
  "",
  "NaN",
  Number.NaN,
  Number.POSITIVE_INFINITY,
  null,
  {},
  [],
  true,
  1e9,
  -1e9,
];

test("every mode of the research table has its own word, and off is idle with another icon", () => {
  const modes = ["off", "heat", "cool", "heat_cool", "auto", "dry", "fan_only"] as const;
  const words = new Set<string>();
  for (const mode of modes) {
    const face = faceOf(ClimateCard, climate(mode));
    assert.equal(face.word, en.cards.climate.modes[mode], mode);
    assert.equal(face.tone, mode === "off" ? "idle" : "active", mode);
    words.add(face.word);
  }
  assert.equal(words.size, modes.length);
  assert.notEqual(
    faceOf(ClimateCard, climate("off")).icon,
    faceOf(ClimateCard, climate("heat")).icon,
  );
});

test("the words are Dutch in Dutch", () => {
  assert.equal(
    faceOf(ClimateCard, climate("cool"), { language: "nl" }).word,
    nl.cards.climate.modes.cool,
  );
});

test("the current temperature is the detail, apart from the target", () => {
  const face = faceOf(ClimateCard, climate("heat", { current_temperature: 20.5, temperature: 22 }));
  assert.equal(face.detail, "Now 20.5\u00b0");
  assert.doesNotMatch(face.detail ?? "", /22/);
});

test("without a reported current temperature there is no detail", () => {
  // Empty and not there are the same: the head draws neither.
  assert.ok(!faceOf(ClimateCard, climate("heat", { temperature: 22 })).detail);
  for (const bad of BAD_NUMBERS) {
    const { detail } = faceOf(ClimateCard, climate("heat", { current_temperature: bad }));
    assert.ok(!detail, String(bad));
  }
});

test("what it does now: idle stays idle, heating is active, and it shows only when reported", () => {
  assert.equal(faceOf(ClimateCard, climate("heat", { hvac_action: "idle" })).tone, "idle");
  assert.equal(faceOf(ClimateCard, climate("heat", { hvac_action: "heating" })).tone, "active");
  assert.equal(actionOf(itemOf("heat", { hvac_action: "cooling" })), "cooling");
  assert.equal(actionOf(itemOf("heat")), null);
  for (const bad of ["boiling", "", 3, null, {}, "<b>heating</b>", "__proto__", "constructor"]) {
    assert.equal(actionOf(itemOf("heat", { hvac_action: bad })), null, String(bad));
  }
});

test("a silent thermostat says 'Not reporting', never a mode", () => {
  for (const state of ["unavailable", "unknown"]) {
    const face = faceOf(ClimateCard, climate(state, { current_temperature: 20 }));
    assert.equal(face.word, en.notice.silent, state);
    assert.equal(face.detail, undefined);
  }
  assert.equal(
    faceOf(ClimateCard, entity("climate.hall", "heat", {}, { noState: true })).word,
    en.notice.silent,
  );
});

test("a state that Home Assistant does not define for a thermostat is not drawn", () => {
  for (const state of ["HEAT", "on", "standby", "", "<b>heat</b>", "__proto__", "x".repeat(500)]) {
    assert.equal(faceOf(ClimateCard, climate(state)).word, en.notice.silent, state);
  }
});

test("old data keeps the mode readable and quiet", () => {
  const face = faceOf(ClimateCard, climate("heat"), { freshness: "stale" });
  assert.equal(face.word, "Heat");
  assert.equal(face.tone, "idle");
});

test("limits and step: valid ones are used, strange ones give no limits or the default step", () => {
  assert.deepEqual(limitsOf(itemOf("heat", { min_temp: 7, max_temp: 35, target_temp_step: 0.5 })), {
    min: 7,
    max: 35,
    step: 0.5,
  });
  assert.equal(limitsOf(itemOf("heat", { min_temp: 7, max_temp: 35 }))?.step, 1);
  for (const bad of BAD_NUMBERS) {
    assert.equal(
      limitsOf(itemOf("heat", { min_temp: bad, max_temp: 35 })),
      null,
      `min ${String(bad)}`,
    );
    assert.equal(
      limitsOf(itemOf("heat", { min_temp: 7, max_temp: bad })),
      null,
      `max ${String(bad)}`,
    );
    assert.equal(
      limitsOf(itemOf("heat", { min_temp: 7, max_temp: 35, target_temp_step: bad }))?.step,
      1,
      `step ${String(bad)}`,
    );
  }
  assert.equal(limitsOf(itemOf("heat", { min_temp: 35, max_temp: 7 })), null);
  assert.equal(limitsOf(itemOf("heat", { min_temp: 7, max_temp: 7 })), null);
  assert.equal(
    limitsOf(itemOf("heat", { min_temp: 7, max_temp: 35, target_temp_step: 0 }))?.step,
    1,
  );
  assert.equal(
    limitsOf(itemOf("heat", { min_temp: 7, max_temp: 35, target_temp_step: 99 }))?.step,
    1,
  );
});

test("the target needs the feature and a number; the range needs both ends in order", () => {
  assert.equal(targetOf(itemOf("heat", { supported_features: 1, temperature: 21 })), 21);
  assert.equal(targetOf(itemOf("heat", { temperature: 21 })), null);
  assert.equal(targetOf(itemOf("heat", { supported_features: 2, temperature: 21 })), null);
  for (const bad of BAD_NUMBERS) {
    assert.equal(
      targetOf(itemOf("heat", { supported_features: 1, temperature: bad })),
      null,
      String(bad),
    );
    assert.equal(
      rangeOf(
        itemOf("heat_cool", { supported_features: 2, target_temp_low: bad, target_temp_high: 24 }),
      ),
      null,
    );
    assert.equal(
      rangeOf(
        itemOf("heat_cool", { supported_features: 2, target_temp_low: 19, target_temp_high: bad }),
      ),
      null,
    );
  }
  for (const features of ["2", 2.5, -2, null, {}, [], true, Number.NaN]) {
    assert.equal(
      rangeOf(
        itemOf("heat_cool", {
          supported_features: features,
          target_temp_low: 19,
          target_temp_high: 24,
        }),
      ),
      null,
    );
  }
  assert.deepEqual(
    rangeOf(
      itemOf("heat_cool", { supported_features: 2, target_temp_low: 19, target_temp_high: 24 }),
    ),
    { low: 19, high: 24 },
  );
  assert.equal(
    rangeOf(
      itemOf("heat_cool", { supported_features: 2, target_temp_low: 25, target_temp_high: 24 }),
    ),
    null,
  );
  assert.equal(currentOf(itemOf("heat", { current_temperature: 19.5 })), 19.5);
});

test("modes: only the ones in our own list, once, from a list", () => {
  assert.deepEqual(
    modesOf(
      itemOf("heat", {
        hvac_modes: ["off", "heat", "turbo", "heat", "HEAT", 3, null, "<b>cool</b>", "cool"],
      }),
    ),
    ["off", "heat", "cool"],
  );
  for (const bad of ["heat", 3, null, {}, true, undefined]) {
    assert.deepEqual(modesOf(itemOf("heat", { hvac_modes: bad })), [], String(bad));
  }
  assert.deepEqual(
    modesOf(itemOf("heat", { hvac_modes: ["__proto__", "constructor", "toString"] })),
    [],
  );
});

test("presets: only with the feature, only text that can be sent back as it is", () => {
  const attributes = {
    supported_features: 16,
    preset_modes: ["eco", "away", "a  b", "<b>x</b>\u202e", "x".repeat(65), 5, null, "eco"],
    preset_mode: "eco",
  };
  assert.deepEqual(presetsOf(itemOf("heat", attributes)), ["eco", "away"]);
  assert.deepEqual(presetsOf(itemOf("heat", { ...attributes, supported_features: 1 })), []);
  for (const bad of ["eco", 3, null, {}, true]) {
    assert.deepEqual(
      presetsOf(itemOf("heat", { supported_features: 16, preset_modes: bad })),
      [],
      String(bad),
    );
  }
  assert.equal(currentPreset(itemOf("heat", { preset_mode: "eco" })), "eco");
  for (const bad of [3, null, {}, [], true, "a\u202eb", "a  b"]) {
    assert.equal(currentPreset(itemOf("heat", { preset_mode: bad })), null, String(bad));
  }
});

test("hostile text never reaches the face", () => {
  const hostile = entity(
    "climate.hall",
    "heat",
    { hvac_action: "<img src=x onerror=1>", preset_mode: "<script>" },
    { name: "<img src=x> Locked" },
  );
  const face = cardOf(ClimateCard, hostile).describe(cardOf(ClimateCard, hostile).currentItem());
  assert.doesNotMatch(JSON.stringify(face), /img|script|Locked/);
});
