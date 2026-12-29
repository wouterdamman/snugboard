// The camera card: a face per state, and the picture address rules.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  CameraCard,
  formatClock,
  pathOf,
  pictureOf,
} from "../../../src/cards/items/camera-card.ts";
import { modelOf } from "../../../src/data/cache.ts";
import type { Item } from "../../../src/data/types.ts";
import { en } from "../../../src/i18n/en.ts";
import { nl } from "../../../src/i18n/nl.ts";
import { snapshotOf } from "../data/support/snapshots.ts";
import { entity, faceOf } from "./support/card.ts";

const camera = (state: string, attributes: Record<string, unknown> = {}) =>
  entity("camera.yard", state, attributes);

function itemOf(state: string, attributes: Record<string, unknown> = {}): Item {
  const home = snapshotOf({ entities: [camera(state, attributes)], freshness: "live" });
  const item = modelOf(home).items.get("camera.yard");
  if (item === undefined) throw new Error("no item");
  return item;
}

test("idle, recording and streaming each have a word, and none says live or still", () => {
  const states = ["idle", "recording", "streaming"] as const;
  for (const state of states) {
    const face = faceOf(CameraCard, camera(state));
    assert.equal(face.word, en.cards.camera.states[state], state);
    assert.doesNotMatch(face.word, /live|still/i);
  }
  assert.equal(faceOf(CameraCard, camera("idle")).tone, "idle");
  assert.equal(faceOf(CameraCard, camera("streaming")).tone, "active");
});

test("the words are Dutch in Dutch", () => {
  assert.equal(
    faceOf(CameraCard, camera("recording"), { language: "nl" }).word,
    nl.cards.camera.states.recording,
  );
});

test("a silent camera says 'Not reporting'", () => {
  for (const state of ["unavailable", "unknown", "on", "LIVE", "", "<b>idle</b>"]) {
    assert.equal(faceOf(CameraCard, camera(state)).word, en.notice.silent, state);
  }
  assert.equal(
    faceOf(CameraCard, entity("camera.yard", "idle", {}, { noState: true })).word,
    en.notice.silent,
  );
});

test("the address is only one that localUrl accepts, for every wrong type", () => {
  const good = "/api/camera_proxy/camera.yard?token=abc123";
  assert.equal(pictureOf(itemOf("idle", { entity_picture: good })), good);
  const refused: unknown[] = [
    "https://evil.example/x.png",
    "javascript:1",
    "/api/webhook/x",
    "/local/../x",
    " /api/camera_proxy/camera.yard",
    "/api/camera_proxy/a?t=<b>",
    3,
    null,
    {},
    [],
    true,
    "",
  ];
  for (const value of refused) {
    assert.equal(pictureOf(itemOf("idle", { entity_picture: value })), null, String(value));
  }
});

test("the path does not hold the token: the same camera has the same path", () => {
  assert.equal(
    pathOf("/api/camera_proxy/camera.yard?token=a"),
    pathOf("/api/camera_proxy/camera.yard?token=b"),
  );
  assert.notEqual(
    pathOf("/api/camera_proxy/camera.yard?token=a"),
    pathOf("/api/camera_proxy/camera.gate?token=a"),
  );
  assert.equal(pathOf("/api/camera_proxy/camera.yard"), "/api/camera_proxy/camera.yard");
});

test("the time of loading is a time, or a dash", () => {
  assert.match(formatClock("en", Date.UTC(2026, 11, 29, 14, 5)), /\d/);
  for (const bad of [Number.NaN, Number.POSITIVE_INFINITY])
    assert.equal(formatClock("en", bad), "\u2013");
  assert.match(formatClock("<b>", 0), /\d|\u2013/);
});

test("the face holds no address", () => {
  const face = faceOf(
    CameraCard,
    camera("idle", { entity_picture: "/api/camera_proxy/camera.yard?token=SECRETTOKEN" }),
  );
  assert.doesNotMatch(JSON.stringify(face), /SECRETTOKEN|camera_proxy/);
});
