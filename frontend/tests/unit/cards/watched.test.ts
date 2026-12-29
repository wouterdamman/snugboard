// One rule for what watches over the house (decision 0026): `securityLevel` in data/security.ts. This
// test makes every thing that the Security page counts, from all domains, classes and states, and asks
// the room tile and the card of that thing whether they agree. There is no list here of what should
// be found: a domain or a class that data/security.ts starts to count is walked by itself.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Face, ItemCard, Tone } from "../../../src/cards/base/item-card.ts";
import { type CardTag, cardTagFor, isRow } from "../../../src/cards/card-for.ts";
import { AlarmCard } from "../../../src/cards/items/alarm-card.ts";
import { ContactCard } from "../../../src/cards/items/contact-card.ts";
import { DetectorCard } from "../../../src/cards/items/detector-card.ts";
import { EntryCard } from "../../../src/cards/items/entry-card.ts";
import { FallbackCard } from "../../../src/cards/items/fallback-card.ts";
import { LockCard } from "../../../src/cards/items/lock-card.ts";
import { type RoomSummary, summariseRoom } from "../../../src/cards/room-state.ts";
import { modelOf } from "../../../src/data/cache.ts";
import {
  type SecurityLevel,
  securityGroupOf,
  securityLevel,
  securitySummary,
} from "../../../src/data/security.ts";
import { en } from "../../../src/i18n/en.ts";
import { area, entity, snapshotOf } from "../data/support/snapshots.ts";

/** The cards of what the page counts. Another card there is a failure: add it, then it is walked. */
const CARDS: Partial<Record<CardTag, new () => ItemCard>> = {
  "snugboard-alarm-card": AlarmCard,
  "snugboard-contact-card": ContactCard,
  "snugboard-detector-card": DetectorCard,
  "snugboard-entry-card": EntryCard,
  "snugboard-fallback-card": FallbackCard,
  "snugboard-lock-card": LockCard,
};

const DOMAINS =
  "alarm_control_panel binary_sensor button camera climate cover event fan input_boolean light lock media_player sensor siren switch vacuum valve".split(
    " ",
  );
/** The device classes of binary_sensor and cover in Home Assistant, none, and one we do not know. */
const CLASSES = [
  undefined,
  ..."awning battery battery_charging blind carbon_monoxide cold connectivity curtain damper door garage garage_door gas gate glass_break heat light lock moisture motion moving occupancy opening plug power presence problem running safety shade shutter smoke sound tamper update vibration window banana".split(
    " ",
  ),
];
const STATES =
  "on off open closed opening closing locked unlocked locking unlocking jammed disarmed armed_home armed_away armed_night armed_vacation armed_custom_bypass pending arming disarming triggered unavailable unknown nonsense".split(
    " ",
  );

interface Seen {
  readonly what: string;
  readonly level: SecurityLevel;
  /** The tones that ask for attention: a row has one, a lock and a gate have a card of their own. */
  readonly loud: readonly Tone[];
  readonly tile: RoomSummary;
  readonly face: Face;
}

/** Everything that the Security page counts, alone in a room with a lamp that is off. */
function walk(live: boolean, hidden = false): Seen[] {
  const seen: Seen[] = [];
  for (const domain of DOMAINS)
    for (const device_class of CLASSES)
      for (const state of STATES) {
        const id = `${domain}.thing`;
        const thing = entity(id, state, device_class === undefined ? {} : { device_class }, {
          areaId: "a",
          hidden,
        });
        const home = snapshotOf({
          areas: [area("a")],
          entities: [thing, entity("light.lamp", "off", {}, { areaId: "a" })],
          freshness: live ? "live" : "stale",
        });
        const model = modelOf(home);
        const item = model.items.get(id);
        assert.ok(item);
        if (securityGroupOf(item) === null) continue;
        const what = `${id} ${device_class ?? "no class"} ${state}`;
        const Card = CARDS[cardTagFor(item)];
        assert.ok(Card, `${what}: no card in this test for ${cardTagFor(item)}`);
        const card = new Card();
        card.home = home;
        card.itemId = id;
        const level = securityLevel(item, live);
        assert.equal(securitySummary(model).total, 1, what);
        const loud: Tone[] = isRow(item) ? ["attention"] : ["attention", "active"];
        seen.push({ what, level, loud, tile: summariseRoom(home, "a"), face: card.describe(item) });
      }
  return seen;
}

test("the tile and the card agree with the Security page about everything that it counts", () => {
  const levels = new Set<string>();
  for (const { what, level, loud, tile, face } of walk(true)) {
    levels.add(level);
    switch (level) {
      case "alarm":
        assert.equal(tile.state, "alarm", what);
        assert.equal(face.tone, "alarm", what);
        break;
      case "open":
        assert.equal(tile.state, "attention", what);
        assert.match(tile.attention ?? "", /^(open|look)$/, what);
        assert.ok(loud.includes(face.tone), `${what}: ${face.tone}`);
        break;
      case "silent":
        assert.equal(tile.state, "attention", what);
        assert.equal(tile.attention, "sensor", what);
        assert.equal(face.word, en.notice.silent, what);
        assert.equal(face.tone, "attention", what);
        break;
      default:
        assert.equal(level, "calm", what);
        assert.equal(tile.state, "off", what);
        assert.ok(face.tone === "idle" || face.calm === true, what);
    }
    // The strong word is the state, never the kind of thing.
    assert.ok(!Object.values(en.kind).includes(face.word), `${what}: ${face.word}`);
  }
  assert.deepEqual([...levels].sort(), ["alarm", "calm", "open", "silent"]);
});

test("on old data they agree too: a warning stays, and a calm state is not known", () => {
  const levels = new Set<string>();
  for (const { what, level, loud, tile, face } of walk(false)) {
    levels.add(level);
    if (level === "alarm" || level === "open") {
      assert.equal(tile.state, level === "alarm" ? "alarm" : "attention", what);
      assert.ok((level === "alarm" ? ["alarm"] : loud).includes(face.tone), what);
    } else if (level === "unsure") {
      assert.deepEqual([tile.state, tile.notKnown], ["unavailable", true], what);
      assert.equal(face.word, en.cards.common.notKnown, what);
      assert.equal(face.tone, "idle", what);
    } else {
      assert.equal(level, "silent", what);
      assert.equal(tile.attention, "sensor", what);
      assert.equal(face.word, en.notice.silent, what);
    }
  }
  assert.deepEqual([...levels].sort(), ["alarm", "open", "silent", "unsure"]);
});

test("a hidden thing counts on the tile as it does on the Security page", () => {
  for (const { what, level, tile } of walk(true, true))
    assert.equal(
      tile.state,
      level === "alarm" ? "alarm" : level === "calm" ? "off" : "attention",
      what,
    );
});

test("the tile says Open only for what is open; a lock and a vibration need a look", () => {
  const word = (id: string, state: string, attributes = {}) => {
    const entities = [entity(id, state, attributes, { areaId: "a" })];
    return summariseRoom(snapshotOf({ areas: [area("a")], entities }), "a").attention;
  };
  assert.equal(word("cover.thing", "opening"), "open");
  assert.equal(word("binary_sensor.thing", "on", { device_class: "window" }), "open");
  assert.equal(word("lock.thing", "unlocked"), "look");
  assert.equal(word("alarm_control_panel.thing", "pending"), "look");
  assert.equal(word("binary_sensor.thing", "on", { device_class: "vibration" }), "look");
  assert.equal(word("binary_sensor.thing", "on", { device_class: "lock" }), "look");
});
