import assert from "node:assert/strict";
import { test } from "node:test";
import { NAVIGATE_EVENT, navigateDetail, sendNavigate } from "../../../src/cards/navigate.ts";

test("the event has the agreed name", () => {
  assert.equal(NAVIGATE_EVENT, "snugboard-navigate");
});

test("a well formed event gives its detail, anything else gives null", () => {
  const good = new CustomEvent("x", { detail: { page: "room", areaId: "kitchen" } });
  assert.deepEqual(navigateDetail(good), { page: "room", areaId: "kitchen" });
  for (const page of ["home", "lamps", "climate", "security", "loose"]) {
    const event = new CustomEvent("x", { detail: { page, areaId: "left out" } });
    assert.deepEqual(navigateDetail(event), { page });
  }
  for (const detail of [
    null,
    undefined,
    "room",
    1,
    {},
    { page: "room" },
    { page: "room", areaId: 1 },
    { page: "settings", areaId: "kitchen" },
    { page: "room", areaId: null },
    { page: "unknown" },
    { page: ["home"] },
  ]) {
    assert.equal(navigateDetail(new CustomEvent("x", { detail })), null, JSON.stringify(detail));
  }
  assert.equal(navigateDetail(new Event("x")), null);
});

test("a hostile area id is returned as plain data", () => {
  for (const areaId of ["__proto__", "<img src=x onerror=alert(1)>", "constructor", "../../x"]) {
    const event = new CustomEvent("x", { detail: { page: "room", areaId } });
    assert.deepEqual(navigateDetail(event), { page: "room", areaId });
  }
});

test("sendNavigate sends a bubbling, composed event with the detail", () => {
  const target = new EventTarget();
  let seen: CustomEvent | null = null;
  target.addEventListener(NAVIGATE_EVENT, (event) => {
    seen = event as CustomEvent;
  });
  sendNavigate(target, { page: "room", areaId: "hall" });
  const event = seen as CustomEvent | null;
  assert.ok(event);
  assert.equal(event.bubbles, true);
  assert.equal(event.composed, true);
  assert.deepEqual(event.detail, { page: "room", areaId: "hall" });
});
