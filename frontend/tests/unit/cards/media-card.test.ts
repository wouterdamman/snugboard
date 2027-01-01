// The media card: a face per state, the picture rule, and the numbers that are read.
import assert from "node:assert/strict";
import { test } from "node:test";
import { MediaCard, pictureOf } from "../../../src/cards/items/media-card.ts";
import { modelOf } from "../../../src/data/cache.ts";
import { volumeOf } from "../../../src/data/media.ts";
import type { Item } from "../../../src/data/types.ts";
import { en } from "../../../src/i18n/en.ts";
import { nl } from "../../../src/i18n/nl.ts";
import { snapshotOf } from "../data/support/snapshots.ts";
import { entity, faceOf } from "./support/card.ts";

const player = (state: string, attributes: Record<string, unknown> = {}) =>
  entity("media_player.den", state, attributes);

function itemOf(state: string, attributes: Record<string, unknown> = {}): Item {
  const home = snapshotOf({ entities: [player(state, attributes)], freshness: "live" });
  const item = modelOf(home).items.get("media_player.den");
  if (item === undefined) throw new Error("no item");
  return item;
}

test("every state of the research table has its own word and icon", () => {
  const states = ["off", "on", "idle", "playing", "paused", "buffering"] as const;
  const words = new Set<string>();
  for (const state of states) {
    const face = faceOf(MediaCard, player(state));
    assert.equal(face.word, en.cards.media.states[state], state);
    words.add(face.word);
  }
  assert.equal(words.size, states.length);
  assert.equal(faceOf(MediaCard, player("playing")).tone, "active");
  assert.equal(faceOf(MediaCard, player("paused")).tone, "idle");
  assert.notEqual(
    faceOf(MediaCard, player("playing")).icon,
    faceOf(MediaCard, player("paused")).icon,
  );
});

test("the words are Dutch in Dutch", () => {
  assert.equal(
    faceOf(MediaCard, player("paused"), { language: "nl" }).word,
    nl.cards.media.states.paused,
  );
});

test("a silent player says 'Not reporting', and 'standby' is not a state we draw", () => {
  for (const state of [
    "unavailable",
    "unknown",
    "standby",
    "PLAYING",
    "",
    "<b>playing</b>",
    "__proto__",
  ]) {
    assert.equal(faceOf(MediaCard, player(state)).word, en.notice.silent, state);
  }
  assert.equal(
    faceOf(MediaCard, entity("media_player.den", "playing", {}, { noState: true })).word,
    en.notice.silent,
  );
});

test("old data keeps the state readable and quiet", () => {
  const face = faceOf(MediaCard, player("playing"), { freshness: "stale" });
  assert.equal(face.word, "Playing");
  assert.equal(face.tone, "idle");
});

test("the face has no text of the house: title, artist and app stay out of it", () => {
  const face = faceOf(
    MediaCard,
    player("playing", { media_title: "<img src=x onerror=1>", media_artist: "A", app_name: "B" }),
  );
  assert.doesNotMatch(JSON.stringify(face), /img|"A"|"B"/);
});

test("the picture: only an address that localUrl accepts", () => {
  assert.equal(
    pictureOf(
      itemOf("playing", {
        entity_picture: "/api/media_player_proxy/media_player.den?token=abc&cache=1",
      }),
    ),
    "/api/media_player_proxy/media_player.den?token=abc&cache=1",
  );
  const refused: unknown[] = [
    "https://evil.example/a.png",
    "//evil.example/a.png",
    "javascript:alert(1)",
    "data:image/png;base64,AAAA",
    "/api/webhook/abc",
    "/api/media_player_proxy/../webhook/x",
    "/api/media_player_proxy/a b",
    "/local/<img>",
    "",
    3,
    null,
    {},
    [],
    true,
    `/api/camera_proxy/${"a".repeat(3000)}`,
  ];
  for (const value of refused) {
    assert.equal(
      pictureOf(itemOf("playing", { entity_picture: value })),
      null,
      String(value).slice(0, 40),
    );
  }
  assert.equal(pictureOf(itemOf("playing")), null);
});

test("the volume is a whole percentage from a number between 0 and 1", () => {
  assert.equal(volumeOf(itemOf("playing", { volume_level: 0.5 })), 50);
  assert.equal(volumeOf(itemOf("playing", { volume_level: 0 })), 0);
  assert.equal(volumeOf(itemOf("playing", { volume_level: 1 })), 100);
  for (const bad of [
    "0.5",
    "",
    Number.NaN,
    Number.POSITIVE_INFINITY,
    null,
    {},
    [],
    true,
    1.01,
    -0.1,
    50,
  ]) {
    assert.equal(volumeOf(itemOf("playing", { volume_level: bad })), null, String(bad));
  }
});
