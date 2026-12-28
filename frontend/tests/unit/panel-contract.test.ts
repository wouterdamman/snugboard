import assert from "node:assert/strict";
import { test } from "node:test";
import { PANEL_ELEMENT, PANEL_PROPERTIES } from "../../src/constants.ts";
import type { PanelInput } from "../../src/types.ts";

test("the element name is the one of the contract", () => {
  assert.equal(PANEL_ELEMENT, "snugboard-panel");
});

test("the panel input has exactly the four properties of the contract", () => {
  const input: PanelInput = {
    hass: {},
    narrow: false,
    route: { path: "", prefix: "/snugboard" },
    panel: {},
  };
  assert.deepEqual(Object.keys(input).sort(), [...PANEL_PROPERTIES].sort());
});
