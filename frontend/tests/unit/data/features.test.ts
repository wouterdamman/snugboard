// Feature flags and the readers of attributes (data/features.ts). Everything from the house is
// hostile: a wrong type means absent.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  ALARM_FEATURES,
  CLIMATE_FEATURES,
  COVER_FEATURES,
  canDim,
  canTuneWhite,
  FAN_FEATURES,
  flagAttr,
  hasFeature,
  LOCK_FEATURES,
  listAttr,
  MEDIA_FEATURES,
  numberAttr,
  supportedFeatures,
  textAttr,
  VACUUM_FEATURES,
} from "../../../src/data/features.ts";
import { buildHome } from "../../../src/data/model.ts";
import type { Item } from "../../../src/data/types.ts";
import { entity, snapshotOf } from "./support/snapshots.ts";

function item(id: string, attributes: Record<string, unknown>, state = "on"): Item {
  const home = buildHome(snapshotOf({ entities: [entity(id, state, attributes)] }));
  return home.items.get(id) as Item;
}

test("the flag values are those of Home Assistant 2026.11.0 and 2026.12.3", () => {
  assert.deepEqual(Object.values(COVER_FEATURES), [1, 2, 4, 8, 16, 32, 64, 128]);
  assert.deepEqual(Object.values(CLIMATE_FEATURES), [1, 2, 16, 128, 256]);
  assert.deepEqual(Object.values(MEDIA_FEATURES), [1, 4, 8, 16, 32, 128, 256, 1024, 4096, 16384]);
  assert.deepEqual(Object.values(FAN_FEATURES), [1, 2, 16, 32]);
  assert.deepEqual(Object.values(VACUUM_FEATURES), [4, 8, 16, 512, 8192]);
  assert.deepEqual(Object.values(ALARM_FEATURES), [1, 2, 4, 16, 32]);
  assert.deepEqual(Object.values(LOCK_FEATURES), [1]);
});

test("hasFeature reads bits, and a missing or strange attribute means no", () => {
  const cover = item("cover.a", { supported_features: 15 });
  assert.equal(hasFeature(cover, COVER_FEATURES.setPosition), true);
  assert.equal(hasFeature(cover, COVER_FEATURES.openTilt), false);
  for (const bad of [undefined, null, "15", NaN, Infinity, -1, 1.5, 2 ** 40, [15], {}, true]) {
    const strange = item("cover.a", { supported_features: bad });
    assert.equal(supportedFeatures(strange), 0, String(bad));
    assert.equal(hasFeature(strange, COVER_FEATURES.open), false, String(bad));
  }
  assert.equal(hasFeature(cover, 0), false);
});

test("numberAttr: type, finite, limits and whole numbers", () => {
  const a = item("climate.a", { t: 21.5, s: "21", n: NaN, big: 1e9 });
  assert.equal(numberAttr(a, "t", { min: 0, max: 40 }), 21.5);
  assert.equal(numberAttr(a, "t", { min: 0, max: 40, whole: true }), null);
  assert.equal(numberAttr(a, "t", { min: 22, max: 40 }), null);
  assert.equal(numberAttr(a, "s", { min: 0, max: 40 }), null);
  assert.equal(numberAttr(a, "n", { min: 0, max: 40 }), null);
  assert.equal(numberAttr(a, "big", { min: 0, max: 40 }), null);
  assert.equal(numberAttr(a, "missing", { min: 0, max: 40 }), null);
});

test("textAttr cleans like a name; flagAttr takes only true and false", () => {
  const a = item("media_player.a", { t: "A\u202eB\u200b", e: "\u200b", f: true, g: "true", h: 1 });
  assert.equal(textAttr(a, "t"), "AB");
  assert.equal(textAttr(a, "e"), null);
  assert.equal(textAttr(a, "f"), null);
  assert.equal(flagAttr(a, "f"), true);
  assert.equal(flagAttr(a, "g"), null);
  assert.equal(flagAttr(a, "h"), null);
});

test("listAttr keeps clean texts, drops the rest and caps the length", () => {
  const many = Array.from({ length: 500 }, (_, i) => `m${i}`);
  const a = item("climate.a", { l: ["a", 1, null, "\u200b", "b\u202e"], many, notList: "a" });
  assert.deepEqual(listAttr(a, "l"), ["a", "b"]);
  assert.equal(listAttr(a, "many").length, 50);
  assert.equal(listAttr(a, "many", 3).length, 3);
  assert.deepEqual(listAttr(a, "notList"), []);
});

test("lights: dimming needs a mode beyond onoff and unknown; white needs color_temp", () => {
  assert.equal(canDim(item("light.a", { supported_color_modes: ["onoff"] })), false);
  assert.equal(canDim(item("light.a", { supported_color_modes: ["unknown"] })), false);
  assert.equal(canDim(item("light.a", { supported_color_modes: ["brightness"] })), true);
  assert.equal(canDim(item("light.a", {})), false);
  assert.equal(canDim(item("light.a", { supported_color_modes: "brightness" })), false);
  assert.equal(
    canTuneWhite(item("light.a", { supported_color_modes: ["color_temp", "xy"] })),
    true,
  );
  assert.equal(canTuneWhite(item("light.a", { supported_color_modes: ["xy"] })), false);
});
