// Which speakers play together, from what each of them says: half changed, hostile, or not on the page.
import assert from "node:assert/strict";
import { test } from "node:test";
import { modelOf } from "../../src/data/cache.ts";
import type { Entity } from "../../src/home/types.ts";
import { canJoin, groupsOf, playersOf } from "../../src/modules/speakers.ts";
import { area, entity, snapshotOf } from "./data/support/snapshots.ts";

const GROUPING = 524288;
const speaker = (name: string, group: unknown = [], more: object = {}, rest: object = {}) =>
  entity(
    `media_player.${name}`,
    "playing",
    { supported_features: GROUPING, group_members: group, ...more },
    { areaId: "r", platform: "sonos", ...rest },
  );
const ids = (...names: string[]) => names.map((name) => `media_player.${name}`);
const look = (entities: readonly Entity[], chosen: readonly string[] | null = null) => {
  const home = snapshotOf({ areas: [area("r")], entities });
  return playersOf(home, modelOf(home), chosen);
};
const groups = (...entities: readonly Entity[]) =>
  groupsOf(look(entities).speakers).map(
    ({ leader, members, others }) =>
      `${leader.id.slice(13)}: ${members.map(({ id }) => id.slice(13)).join("+")}${others > 0 ? ` and ${others}` : ""}`,
  );

test("who report each other play together, and the first in the list starts the group", () => {
  const two = ids("b", "a");
  assert.deepEqual(groups(speaker("a", two), speaker("b", two), speaker("c", ids("c"))), [
    "b: a+b",
    "c: c",
  ]);
  const other = ids("c", "d");
  assert.deepEqual(
    groups(speaker("a", two), speaker("b", two), speaker("c", other), speaker("d", other)),
    ["b: a+b", "c: c+d"],
  );
});

test("half a change is no group yet", () => {
  assert.deepEqual(groups(speaker("a", ids("a", "b")), speaker("b", ids("b"))), ["a: a", "b: b"]);
  assert.deepEqual(groups(speaker("a", ids("a", "b")), speaker("b", [])), ["a: a", "b: b"]);
});

test("a member that is not on this page is a number, and never an id", () => {
  const all = ids("gone", "a", "b");
  assert.deepEqual(groups(speaker("a", all), speaker("b", all)), ["a: a+b and 1"]);
  assert.deepEqual(groups(speaker("a", all)), ["a: a and 2"]);
});

test("nonsense in the place of the list is no group", () => {
  for (const bad of [null, 5, "media_player.b", { 0: "media_player.b" }, [5, null, ["x"]]])
    assert.deepEqual(groups(speaker("a", bad), speaker("b", ids("a", "b"))), ["a: a", "b: b"]);
  const away = entity(
    "media_player.b",
    "unavailable",
    { group_members: ids("a", "b") },
    { areaId: "r" },
  );
  assert.deepEqual(groups(speaker("a", ids("a", "b")), away), ["a: a", "b: b"]);
});

test("a TV is no speaker, and what was not chosen is not there", () => {
  const all = [speaker("a"), speaker("b"), speaker("tv", [], { device_class: "tv" })];
  const names = (chosen: readonly string[] | null) => {
    const { speakers, tvs } = look(all, chosen);
    return [speakers.map(({ id }) => id), tvs.map(({ id }) => id)];
  };
  assert.deepEqual(names(null), [ids("a", "b"), ids("tv")]);
  assert.deepEqual(names(ids("b", "none")), [ids("b"), []]);
});

test("only two that can, of one integration, and that report, can play along", () => {
  const [a, b, c, d, e] = look([
    speaker("a"),
    speaker("b"),
    speaker("c", [], {}, { platform: "heos" }),
    speaker("d", [], { supported_features: 4 }),
    entity(
      "media_player.e",
      "unavailable",
      { supported_features: GROUPING },
      { areaId: "r", platform: "sonos" },
    ),
  ]).speakers;
  assert.ok(a && b && c && d && e);
  assert.equal(canJoin(a, b), true);
  for (const other of [a, c, d, e]) assert.equal(canJoin(a, other), false, other.id);
  const [x, y] = look([
    speaker("x", [], {}, { platform: undefined }),
    speaker("y", [], {}, { platform: undefined }),
  ]).speakers;
  assert.ok(x && y);
  assert.equal(canJoin(x, y), false);
});
