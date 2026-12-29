import assert from "node:assert/strict";
import { test } from "node:test";
import { parseDemoParams } from "../../../demo/params.ts";

test("defaults", () => {
  assert.deepEqual(parseDemoParams(""), {
    house: "default",
    network: "normal",
    theme: "black",
    lang: "en",
    view: "tiles",
    screen: "auto",
  });
});

test("reads every parameter", () => {
  assert.deepEqual(
    parseDemoParams("?house=huge&network=slow&theme=black&lang=nl&view=list&screen=tablet"),
    {
      house: "huge",
      network: "slow",
      theme: "black",
      lang: "nl",
      view: "list",
      screen: "tablet",
    },
  );
  assert.equal(parseDemoParams("?screen=phone").screen, "phone");
  assert.equal(parseDemoParams("?screen=desktop").screen, "desktop");
  assert.equal(parseDemoParams("?view=__proto__").view, "tiles");
  assert.equal(parseDemoParams("?house=hostile&network=dropping&theme=pastel").house, "hostile");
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
