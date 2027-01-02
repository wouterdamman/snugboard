// How the real source gets the settings (docs/contracts/2.1-settings.md, section 6, and decision
// 0031): when it asks, what it takes, and that a home without the answer still works.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createManualClock } from "../../../demo/clock.ts";
import { createDefaultHouse } from "../../../demo/houses/default.ts";
import { SETTINGS_VERSION } from "../../../src/data/settings.ts";
import { CALL_TIMEOUT_MS, PING_INTERVAL_MS } from "../../../src/home/ha/settings.ts";
import { createHaSource } from "../../../src/home/ha/source.ts";
import type { HomeSnapshot } from "../../../src/home/types.ts";
import { FakeStorage } from "../layout/support.ts";
import { createFakeHass } from "./support/fake-hass.ts";
import { createTestPage, flush, NOW } from "./support/ha-harness.ts";

const GET = "snugboard/settings/get";
const EMPTY = { house: 0, user: 0, safety: 0 };
const answer = (house: object, user: object = {}, revisions: object = EMPTY) => ({
  version: SETTINGS_VERSION,
  revisions,
  house,
  user,
  safety: {},
  may_save_house: false,
  problem: null,
});

function start(first?: unknown, user?: unknown) {
  const clock = createManualClock(NOW);
  const page = createTestPage();
  const fake = createFakeHass(createDefaultHouse(), () => clock.now());
  const source = createHaSource(clock, page, first, user);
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
  // The first answer is always news: it has the safety settings.
  assert.equal(h.seen.length, before + 1);
  h.clock.advance(PING_INTERVAL_MS);
  await flush();
  replies[1]?.(answer({ rooms_order: ["kitchen"] }));
  await flush();
  assert.equal(h.seen.length, before + 1);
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
    () => Promise.resolve({ ...answer({ rooms_order: ["hall"] }), version: SETTINGS_VERSION + 1 }),
    () => Promise.resolve({ version: SETTINGS_VERSION, revisions: EMPTY, unchanged: true }),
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

test("the edit mode: a command goes out as it is, and its type cannot be replaced", async () => {
  const h = start();
  h.fake.saveAnswer = () => Promise.resolve({ version: SETTINGS_VERSION, revision: 5 });
  await h.connect();
  const data = { settings: { rooms_order: ["hall"] }, base_revision: 4 };
  assert.deepEqual(await h.source.settings?.send("save_user", data), {
    version: SETTINGS_VERSION,
    revision: 5,
  });
  await h.source.settings?.send("save_house", { ...data, type: "auth/long_lived_access_token" });
  assert.deepEqual(
    h.fake.messages.filter((message) => message.type.includes("save_") || "settings" in message),
    [
      { type: "snugboard/settings/save_user", ...data },
      { type: "snugboard/settings/save_house", ...data },
    ],
  );
  h.source.dispose();
});

test("the edit mode: a refusal comes through as Home Assistant gave it", async () => {
  const h = start();
  const refusal = { code: "conflict", message: "x", revision: 9 };
  h.fake.saveAnswer = () => Promise.reject(refusal);
  await h.connect();
  await assert.rejects(
    async () => h.source.settings?.send("save_user", {}),
    (error) => error === refusal,
  );
  h.source.dispose();
});

test("the edit mode: without a connection nothing is sent, and nothing waits for it to return", async () => {
  const h = start();
  h.fake.saveAnswer = () => Promise.resolve({ version: SETTINGS_VERSION, revision: 5 });
  await h.connect();
  h.fake.disconnect();
  const before = h.fake.messages.length;
  await assert.rejects(async () => h.source.settings?.send("save_user", {}), {
    code: "not_connected",
  });
  h.fake.reconnect();
  await flush();
  assert.ok(!h.fake.messages.slice(before).some((message) => message.type.includes("save_")));
  h.source.dispose();
});

test("the edit mode: no answer in time, and a page that is gone, end the waiting", async () => {
  for (const [code, end] of [
    ["no_answer", (h: ReturnType<typeof start>) => h.clock.advance(CALL_TIMEOUT_MS)],
    ["aborted", (h: ReturnType<typeof start>) => h.source.dispose()],
  ] as const) {
    const h = start();
    h.fake.saveAnswer = waiting().ask;
    await h.connect();
    const refused = assert.rejects(async () => h.source.settings?.send("save_user", {}), { code });
    end(h);
    await refused;
    h.source.dispose();
  }
});

test("a save of this page shows at once, and an older answer on its way changes nothing", async () => {
  const h = start();
  const { replies, ask } = waiting();
  h.fake.settingsAnswer = ask;
  await h.connect();
  const revisions = { house: 0, user: 1, safety: 0 };
  h.source.settings?.use(answer({}, { rooms_order: ["bathroom"] }, revisions));
  await flush();
  assert.deepEqual(h.order(), ["bathroom"]);
  replies[0]?.(answer({ rooms_order: ["kitchen"] }));
  await flush();
  assert.deepEqual(h.order(), ["bathroom"]);
  // The next question says what this page knows now.
  h.clock.advance(PING_INTERVAL_MS);
  await flush();
  assert.deepEqual(h.asked()[1], { type: GET, known: revisions });
  h.source.dispose();
});

test("the first draw has the last look of this person, and every answer renews it (0039)", async (t) => {
  const storage = new FakeStorage();
  Object.defineProperty(globalThis, "localStorage", { value: storage, configurable: true });
  t.after(() => Reflect.deleteProperty(globalThis, "localStorage"));
  const kept = () => storage.data.get("snugboard.look");
  storage.data.set("snugboard.look", JSON.stringify(["anna", '{"theme":"grey","text_scale":150}']));
  const h = start({ theme: "white" }, "anna");
  const { replies, ask } = waiting();
  h.fake.settingsAnswer = ask;
  await h.connect();
  const look = () => h.seen[h.seen.length - 1]?.settings?.look;
  assert.deepEqual([look()?.theme, look()?.textScale], ["grey", 1.5]);
  // The answer wins, and another person at the same device would not get this.
  replies[0]?.(answer({ theme: "white" }, { theme: "black", rooms_order: ["hall"] }));
  await flush();
  assert.deepEqual([look()?.theme, look()?.textScale], ["black", 1]);
  assert.equal(kept(), JSON.stringify(["anna", '{"theme":"black"}']));
  h.source.dispose();
  const other = start({ theme: "white" }, "bert");
  other.fake.settingsAnswer = waiting().ask;
  await other.connect();
  assert.equal(other.seen[other.seen.length - 1]?.settings?.look?.theme, "white");
  other.source.dispose();
});

test("a lock in the list of what need not ask is refused without a confirmation all the same", async () => {
  const h = start();
  const entityId = "lock.front_door";
  const listed = { ...answer({}), safety: { not_asked: [entityId, "scene.good_night"] } };
  h.fake.settingsAnswer = () => Promise.resolve(listed);
  await h.connect();
  const last = h.seen[h.seen.length - 1];
  assert.equal(last?.settings?.safety?.notAsked.has(entityId), true);
  assert.ok(last?.entities.has(entityId));
  await assert.rejects(h.source.call({ entityId, service: "unlock" }), {
    code: "deliberate_required",
  });
  assert.equal(h.fake.calls.length, 0);
  h.source.dispose();
});

test("lost safety settings are not empty ones: everything asks first until they are saved again", async () => {
  const h = start();
  const last = () => h.seen[h.seen.length - 1]?.settings;
  let now: object = { ...answer({}), safety: { deliberate: ["switch.gate"] } };
  h.fake.settingsAnswer = () => Promise.resolve(now);
  await h.connect();
  assert.equal(last()?.safety?.deliberate.size, 1);
  // Also when this screen still knew them: the house does not any more.
  now = { ...answer({}), safety: null, safety_problem: "lost" };
  h.clock.advance(PING_INTERVAL_MS);
  await flush();
  assert.equal(last()?.safety, null);
  assert.equal(last()?.safetyLost, true);
  // Back from a copy: they are known, and somebody has to look at them.
  now = { ...answer({}), safety: {}, safety_problem: "from_copy", safety_copy_from: 5000 };
  h.clock.advance(PING_INTERVAL_MS);
  await flush();
  assert.deepEqual([last()?.safetyLost, last()?.safetyFrom], [false, 5000]);
  now = { ...answer({}), safety: {}, safety_problem: null, safety_copy_from: null };
  h.clock.advance(PING_INTERVAL_MS);
  await flush();
  assert.equal(last()?.safety?.deliberate.size, 0);
  assert.deepEqual([last()?.safetyLost, last()?.safetyFrom], [false, undefined]);
  h.source.dispose();
});
