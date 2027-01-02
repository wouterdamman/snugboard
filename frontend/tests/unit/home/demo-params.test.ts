import assert from "node:assert/strict";
import { test } from "node:test";
import { createDefaultHouse } from "../../../demo/houses/default.ts";
import { choicesQuery, parseDemoParams } from "../../../demo/params.ts";
import { createDemoSettings } from "../../../demo/settings.ts";
import type { DemoSettings } from "../../../demo/types.ts";
import { mergeSettings, safetyOf } from "../../../src/data/settings.ts";

test("defaults", () => {
  assert.deepEqual(parseDemoParams(""), {
    house: "default",
    network: "normal",
    theme: "black",
    lang: "en",
    view: "tiles",
    screen: "auto",
    settings: "none",
    saves: "work",
  });
});

test("reads every parameter", () => {
  assert.deepEqual(
    parseDemoParams(
      "?house=huge&network=slow&theme=black&lang=nl&view=list&screen=tablet&settings=example&saves=conflict",
    ),
    {
      house: "huge",
      network: "slow",
      theme: "black",
      lang: "nl",
      view: "list",
      screen: "tablet",
      settings: "example",
      saves: "conflict",
    },
  );
  assert.equal(parseDemoParams("?screen=phone").screen, "phone");
  assert.equal(parseDemoParams("?screen=desktop").screen, "desktop");
  assert.equal(parseDemoParams("?view=__proto__").view, "tiles");
  assert.equal(parseDemoParams("?house=hostile&network=dropping&theme=pastel").house, "hostile");
});

test("the settings stay in the address when another choice changes, and only when there are any", () => {
  assert.ok(!choicesQuery(parseDemoParams("")).has("settings"));
  assert.ok(!choicesQuery(parseDemoParams("?saves=x")).has("saves"));
  const query = choicesQuery(parseDemoParams("?settings=example&theme=grey&saves=disk"));
  assert.equal(query.get("saves"), "disk");
  assert.equal(query.get("settings"), "example");
  assert.equal(query.get("theme"), "grey");
});

test("the example settings fit the house: another order and one room less", () => {
  const house = createDefaultHouse();
  const last = house.areas[house.areas.length - 1]?.id as string;
  const demoSettings = (wanted: DemoSettings) =>
    createDemoSettings(
      house,
      wanted,
      "work",
      () => Promise.resolve(),
      () => undefined,
    ).current();
  assert.deepEqual(demoSettings("none"), {
    ...mergeSettings(undefined, undefined),
    safety: safetyOf({}),
    safetyLost: false,
    safetyFrom: undefined,
    admin: true,
    setup: null,
  });
  assert.equal(demoSettings("new").setup, "all");
  assert.equal(demoSettings("unread").safety, null);
  assert.equal(demoSettings("lost").safety, null);
  assert.equal(demoSettings("lost").safetyLost, true);
  assert.equal(typeof demoSettings("copy").safetyFrom, "number");
  const { safety } = demoSettings("safety");
  assert.equal(safety?.deliberate.size, 1);
  assert.equal(safety?.oldAfterHours, 48);
  assert.equal(demoSettings("example").roomsOrder[0], last);
  assert.deepEqual([...demoSettings("example").hiddenRooms], [last]);
  assert.equal(demoSettings("hidden").hiddenRooms.size, house.areas.length);
});

test("unknown, repeated and hostile values fall back and never throw", () => {
  assert.equal(parseDemoParams("?house=__proto__").house, "default");
  assert.equal(parseDemoParams("?house=constructor&network=toString").network, "normal");
  assert.equal(parseDemoParams("?house=<script>alert(1)</script>").house, "default");
  assert.equal(parseDemoParams("?house=HUGE").house, "default");
  assert.equal(parseDemoParams("?screen=__proto__").screen, "auto");
  assert.equal(parseDemoParams("?screen=TABLET").screen, "auto");
  assert.equal(parseDemoParams("?screen=tablet&screen=phone").screen, "tablet");
  assert.equal(parseDemoParams("?house=huge&house=small").house, "huge");
  assert.equal(parseDemoParams("?lang=%E0%A4%A").lang, "en");
  assert.equal(parseDemoParams(`?${"a=1&".repeat(10000)}house=small`).house, "small");
});
