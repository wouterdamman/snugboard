// What the source lets through for speakers that play together, and what somebody chose for the Media page
// (docs/contracts/3.3c-media.md, sections 6 and 7).
import assert from "node:assert/strict";
import { test } from "node:test";
import "../../src/home/action-data.ts";
import {
  assertActionShape,
  assertDeliberate,
  createIntentLedger,
  needsConfirmation,
} from "../../src/home/deliberate.ts";
import { speakerProblem } from "../../src/home/speaker-check.ts";
import type { Entity } from "../../src/home/types.ts";
import { mediaOptions } from "../../src/modules/media-options.ts";
import { entity } from "./data/support/snapshots.ts";

const GROUPING = 524288;
const speaker = (key: string, platform = "sonos", features: unknown = GROUPING + 4) =>
  entity(`media_player.${key}`, "playing", { supported_features: features }, { platform });
const house = new Map(
  [
    speaker("a"),
    speaker("b"),
    speaker("other", "heos"),
    speaker("plain", "sonos", 4),
    speaker("strange", "sonos", "524288"),
    entity("lock.front", "locked", { supported_features: GROUPING }, { platform: "sonos" }),
  ].map((one) => [one.id, one]),
);
const lookup = (id: string) => house.get(id);
const a = house.get("media_player.a") as Entity;
const join = (...ids: readonly string[]) => ({
  entityId: a.id,
  service: "join",
  data: { group_members: ids },
});

test("only one other speaker of the same integration that can play along may join", () => {
  assert.equal(speakerProblem({ group_members: ["media_player.b"] }, a, lookup), null);
  for (const ids of [
    [],
    ["media_player.a"],
    ["media_player.other"],
    ["media_player.plain"],
    ["media_player.strange"],
    ["media_player.nobody"],
    ["lock.front"],
    ["media_player.b", "media_player.b"],
    [4],
  ])
    assert.notEqual(speakerProblem({ group_members: ids }, a, lookup), null, JSON.stringify(ids));
  const plain = house.get("media_player.plain") as Entity;
  assert.notEqual(speakerProblem({ group_members: ["media_player.b"] }, plain, lookup), null);
  // A source is still checked against the list of the speaker.
  assert.notEqual(speakerProblem({ source: "Radio" }, a, lookup), null);
});

test("the shape of joining: a list of one text, and nothing beside it", () => {
  assertActionShape(join("media_player.b"));
  for (const data of [
    { group_members: [] },
    { group_members: ["a", "b"] },
    { group_members: "media_player.b" },
    { group_members: ["media_player.b"], area_id: "hall" },
  ])
    assert.throws(() => assertActionShape({ ...join(), data: data as never }), /action data/);
  assert.throws(() => assertActionShape({ entityId: a.id, service: "unjoin", data: { a: 1 } }));
});

test("joining asks first when either of the two speakers does", () => {
  const listed = (id: string) => ({ deliberate: new Set([id]), notAsked: new Set<string>() });
  const asks = (id: string) =>
    needsConfirmation(join("media_player.b"), a, lookup, "live", listed(id));
  assert.equal(asks("media_player.a"), true);
  assert.equal(asks("media_player.b"), true);
  assert.equal(asks("media_player.other"), false);
  assert.throws(
    () =>
      assertDeliberate(join("media_player.b"), a, lookup, {
        now: 0,
        freshness: "live",
        ledger: createIntentLedger(),
        listed: listed("media_player.b"),
      }),
    /confirmation missing/,
  );
});

test("what somebody chose for the page is hostile input", () => {
  const radio = [{ entity: "media_player.a", source: "Radio" }];
  assert.deepEqual(mediaOptions([{ media: { items: ["media_player.a", 4], radio } }]), {
    items: ["media_player.a"],
    radio,
  });
  // An empty list is no choice, and the highest layer that has a list decides.
  assert.equal(mediaOptions([{ media: { items: [] } }]).items, null);
  assert.deepEqual(mediaOptions([{ media: { radio } }, { media: { items: [] } }]).radio, radio);
  assert.deepEqual(mediaOptions([{ media: { radio } }, { media: { radio: [] } }]).radio, []);
  for (const strange of [undefined, null, 4, "on", [], { media: 4 }, { media: { radio: "x" } }])
    assert.deepEqual(mediaOptions([strange]), { items: null, radio: [] });
  const broken = [null, "x", { entity: 4, source: "x" }, { entity: "a" }];
  assert.deepEqual(mediaOptions([{ media: { radio: broken } }]).radio, []);
  assert.equal(mediaOptions([{ media: { radio: Array(20).fill(radio[0]) } }]).radio.length, 8);
});
