// How the real source gets the settings (docs/contracts/2.1-settings.md, section 6, and decision
// 0031): when it asks, what it takes, and that a home without the answer still works.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createManualClock } from "../../../demo/clock.ts";
import { createDefaultHouse } from "../../../demo/houses/default.ts";
import { PING_INTERVAL_MS } from "../../../src/home/ha/settings.ts";
import { createHaSource } from "../../../src/home/ha/source.ts";
import type { HomeSnapshot } from "../../../src/home/types.ts";
import { createFakeHass } from "./support/fake-hass.ts";
import { createTestPage, flush, NOW } from "./support/ha-harness.ts";

const GET = "snugboard/settings/get";
const EMPTY = { house: 0, user: 0, safety: 0 };
const answer = (house: object, user: object = {}, revisions: object = EMPTY) => ({
  version: 2,
  revisions,
  house,
  user,
  safety: {},
  may_save_house: false,
  problem: null,
});

function start(first?: unknown) {
  const clock = createManualClock(NOW);
  const page = createTestPage();
  const fake = createFakeHass(createDefaultHouse(), () => clock.now());
  const source = createHaSource(clock, page, first);
  const seen: HomeSnapshot[] = [];
  source.subscribe((home) => seen.push(home));
  fake.onChange = (hass) => source.update(hass);
  return {
    clock,
    page,
    fake,
    source,
    seen,
    connect: async () => {
      source.update(fake.hass());
      await flush();
    },
    asked: () => fake.messages.filter((message) => message.type === GET),
    order: () => seen[seen.length - 1]?.settings?.roomsOrder,
  };
}

/** Answers that wait until the test gives them. */
function waiting() {
  const replies: ((value: unknown) => void)[] = [];
  const ask = () =>
    new Promise((resolve) => {
      replies.push(resolve);
    });
  return { replies, ask };
}

test("the first draw has the order of the registration and does not wait for the answer", async () => {
  const h = start({ rooms_order: ["kitchen"], rooms: { attic: { hidden: true } } });
  h.fake.settingsAnswer = waiting().ask;
  await h.connect();
  const home = h.seen[h.seen.length - 1];
  assert.equal(home?.freshness, "live");
  assert.deepEqual(home?.settings?.roomsOrder, ["kitchen"]);
  assert.ok(home?.settings?.hiddenRooms.has("attic"));
  h.source.dispose();
});

test("the answer replaces what the registration said, with the layer of the user on top", async () => {
  const h = start({ rooms_order: ["kitchen"] });
  h.fake.settingsAnswer = () =>
    Promise.resolve(answer({ rooms_order: ["hall"] }, { rooms_order: ["bathroom"] }));
  await h.connect();
  assert.deepEqual(h.order(), ["bathroom", "hall"]);
  h.source.dispose();
});

test("an answer without news draws nothing", async () => {
  const h = start({ rooms_order: ["kitchen"] });
  h.fake.fetchAnswer = () => new Promise(() => undefined);
  const { replies, ask } = waiting();
  h.fake.settingsAnswer = ask;
  await h.connect();
  const before = h.seen.length;
  replies[0]?.(answer({ rooms_order: ["kitchen"] }));
  await flush();
  assert.equal(h.seen.length, before);
  h.source.dispose();
});

test("it asks at the start, with every check, after a reconnect and when the page is seen", async () => {
  const h = start();
  const revisions = { house: 3, user: 1, safety: 0 };
  h.fake.settingsAnswer = () => Promise.resolve(answer({}, {}, revisions));
  await h.connect();
  assert.deepEqual(h.asked(), [{ type: GET }]);
  h.clock.advance(PING_INTERVAL_MS);
  await flush();
  assert.deepEqual(h.asked()[1], { type: GET, known: revisions }, "it says what it knows");
  h.page.hide();
  h.clock.advance(PING_INTERVAL_MS * 3);
  await flush();
  assert.equal(h.asked().length, 2, "a page that nobody sees asks nothing");
  h.page.show();
  await flush();
  assert.equal(h.asked().length, 3);
  h.fake.disconnect();
  h.clock.advance(PING_INTERVAL_MS);
  await flush();
  assert.equal(h.asked().length, 3, "nothing is asked without a connection");
  h.fake.reconnect();
  await flush();
  assert.equal(h.asked().length, 4);
  h.source.dispose();
});

test("a change on another screen shows at the next check", async () => {
  const h = start();
  let house = {};
  h.fake.settingsAnswer = () => Promise.resolve(answer(house));
  await h.connect();
  assert.deepEqual(h.order(), []);
  house = { rooms_order: ["hall"] };
  h.clock.advance(PING_INTERVAL_MS);
  await flush();
  assert.deepEqual(h.order(), ["hall"]);
  h.source.dispose();
});

test("no answer, a refusal or a strange answer keeps what is known", async () => {
  const h = start({ rooms_order: ["kitchen"] });
  const strange: (() => Promise<unknown>)[] = [
    () => Promise.reject({ code: "not_loaded" }),
    () => Promise.reject({ code: "unknown_command" }),
    waiting().ask,
    ...[null, undefined, "x", 5, [], {}, { version: 1, house: { rooms_order: ["hall"] } }].map(
      (value) => () => Promise.resolve(value),
    ),
    // From a newer version (T32), and one that says that nothing changed.
    () => Promise.resolve({ ...answer({ rooms_order: ["hall"] }), version: 3 }),
    () => Promise.resolve({ version: 2, revisions: EMPTY, unchanged: true }),
  ];
  h.fake.settingsAnswer = strange[0] as () => Promise<unknown>;
  await h.connect();
  for (const next of strange) {
    h.fake.settingsAnswer = next;
    h.clock.advance(PING_INTERVAL_MS);
    await flush();
    assert.deepEqual(h.order(), ["kitchen"]);
    assert.equal(h.source.freshness(), "live", "settings say nothing about the data");
  }
  h.source.dispose();
});

test("an older answer that comes late never replaces a newer one", async () => {
  const h = start();
  const { replies, ask } = waiting();
  h.fake.settingsAnswer = ask;
  await h.connect();
  h.page.show();
  await flush();
  assert.equal(replies.length, 2);
  replies[1]?.(answer({ rooms_order: ["hall"] }));
  await flush();
  replies[0]?.(answer({ rooms_order: ["kitchen"] }));
  await flush();
  assert.deepEqual(h.order(), ["hall"]);
  h.source.dispose();
});

test("after dispose an answer changes nothing", async () => {
  const h = start();
  const { replies, ask } = waiting();
  h.fake.settingsAnswer = ask;
  await h.connect();
  h.source.dispose();
  const before = h.seen.length;
  replies[0]?.(answer({ rooms_order: ["hall"] }));
  await flush();
  assert.equal(h.seen.length, before);
});
