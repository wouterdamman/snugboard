// The remote of a TV (docs/contracts/3.3b-remote.md): which TV has one, which keys a source takes, and what a
// held key does. The page itself is tested in the browser.
import assert from "node:assert/strict";
import { test } from "node:test";
import { remotesFor, withRemotes } from "../../demo/controls.ts";
import { createDefaultHouse } from "../../demo/houses/default.ts";
import { FIRST_MS, FLYING, GAP_MS, Hold, LONGEST_MS } from "../../src/cards/base/hold.ts";
import { mergeSettings } from "../../src/data/settings.ts";
import "../../src/home/action-data.ts";
import { valueProblem } from "../../src/home/control-data.ts";
import { assertActionShape, setDataRules } from "../../src/home/deliberate.ts";
import { keyProblem } from "../../src/home/remote-check.ts";
import { commandsOf, KEYS, listedBy, receiverOf } from "../../src/home/remote-data.ts";
import type { ActionData, Entity } from "../../src/home/types.ts";
import { REMOTE_WORDS } from "../../src/pages/remote-words.ts";
import { entity } from "./data/support/snapshots.ts";

const on = (id: string, platform: string | null, deviceId: string | null = "tv", attributes = {}) =>
  ({ ...entity(id, "on", attributes, { deviceId }), platform }) as Entity;
const mapOf = (...all: Entity[]) => new Map(all.map((one) => [one.id, one]));
const PLATFORMS = ["androidtv_remote", "samsungtv", "braviatv", "philips_js", "roku", "apple_tv"];

test("the remote of a TV is the one of the same device and the same integration", () => {
  const tv = on("media_player.tv", "roku");
  const own = on("remote.tv", "roku");
  for (const other of [
    on("remote.tv", "broadlink"),
    on("remote.tv", "samsungtv"),
    on("remote.tv", "roku", "another"),
    on("remote.tv", "roku", null),
    on("remote.tv", null),
    on("button.tv", "roku"),
  ])
    assert.equal(receiverOf(tv, mapOf(tv, other)), null, JSON.stringify(other));
  assert.equal(receiverOf(tv, mapOf(on("remote.a", "broadlink"), own, tv)), own);
  // Without a device nothing belongs together, whatever the names say.
  const loose = on("media_player.tv", "roku", null);
  assert.equal(receiverOf(loose, mapOf(loose, on("remote.tv", "roku", null))), null);
  assert.equal(receiverOf(own, mapOf(own)), null);
  assert.equal(receiverOf(undefined, mapOf(own)), null);
  // LG: the TV itself takes the keys, and no remote of that integration exists.
  const lg = on("media_player.lg", "webostv");
  assert.equal(receiverOf(lg, mapOf(lg)), lg);
  assert.equal(commandsOf(on("remote.lg", "webostv")), null);
  for (const platform of ["__proto__", "constructor", "broadlink", "androidtv", "", null])
    assert.equal(commandsOf(on("remote.x", platform)), null);
});

test("every integration has a name for every key, each once", () => {
  for (const platform of [...PLATFORMS, "webostv"]) {
    const id = platform === "webostv" ? "media_player.x" : "remote.x";
    const names = commandsOf(on(id, platform)) ?? [];
    assert.equal(names.length, KEYS.length, platform);
    assert.equal(new Set(names).size, KEYS.length, platform);
  }
});

test("only a key of this TV, one of its sources or one of its apps is taken, and one at a time", () => {
  const roku = on("remote.tv", "roku", "tv", { activity_list: ["Films", "a", ""] });
  const lg = on("media_player.lg", "webostv", "tv", { source_list: ["HDMI 1", 4, "", "HDMI 1"] });
  const good: readonly [ActionData, Entity][] = [
    [{ command: "up" }, roku],
    [{ activity: "Films" }, roku],
    [{ button: "ENTER" }, lg],
    [{ source: "HDMI 1" }, lg],
    [{ is_volume_muted: true }, lg],
  ];
  for (const [data, entity] of good) assert.equal(keyProblem(data, entity), null);
  const bad: readonly [unknown, Entity][] = [
    [{ command: "UP" }, roku],
    [{ command: "Lit_a" }, roku],
    [{ command: ["up"] }, roku],
    [{ command: "up", num_repeats: 50 }, roku],
    [{ command: "up", activity: "Films" }, roku],
    [{ activity: "Music" }, roku],
    [{ activity: "" }, roku],
    [{ command: "up" }, { ...roku, platform: "broadlink" }],
    [{ command: "up" }, on("remote.tv", null)],
    [{ button: "POWER" }, lg],
    [{ button: "up" }, on("media_player.x", "roku")],
    [{ source: "HDMI 2" }, lg],
    [{ source: 4 }, lg],
  ];
  for (const [data, entity] of bad)
    assert.ok(keyProblem(data as ActionData, entity), JSON.stringify(data));
  // Without the lists nothing for a TV is taken, also when the card of a control is here.
  for (const [data, entity] of good.slice(0, 4)) assert.ok(valueProblem(data, entity));
  assert.deepEqual(listedBy(lg, "source_list"), ["HDMI 1"]);
});

test("the service data has exactly one field, and no list", () => {
  void setDataRules;
  const shape = (entityId: string, service: string, data: unknown) => () =>
    assertActionShape({ entityId, service, data } as never);
  assert.doesNotThrow(shape("remote.tv", "send_command", { command: "up" }));
  assert.doesNotThrow(shape("media_player.tv", "button", { button: "UP" }));
  for (const data of [
    { command: ["up"] },
    { command: "up", num_repeats: 9 },
    { command: "up", hold_secs: 9 },
    { command: "up", device: "gate" },
    { command: "up", entity_id: "remote.gate" },
  ])
    assert.throws(shape("remote.tv", "send_command", data), JSON.stringify(data));
  assert.throws(shape("media_player.tv", "button", { button: "UP", command: "x" }));
  assert.throws(shape("media_player.tv", "play_media", { source: "x" }));
});

test("a TV has a remote only while the module is on, and the highest layer decides", () => {
  const house = { modules: { remote: { on: true, items: ["media_player.a", 4] } } };
  const of = (...layers: unknown[]) => Array.from(mergeSettings(...layers).remotes ?? []);
  assert.deepEqual(of(house), ["media_player.a"]);
  assert.deepEqual(of(house, { modules: { remote: { on: false } } }), []);
  assert.deepEqual(of(house, { modules: { remote: { items: ["media_player.b"] } } }), [
    "media_player.b",
  ]);
  for (const strange of [null, 4, "on", { on: true, items: "x" }, { on: true }, []])
    assert.deepEqual(of({ modules: { remote: strange } }), []);
  // It is no reason to fetch the file of what stands on Home.
  assert.equal(mergeSettings(house).modules, undefined);
});

test("the demo has a TV of each situation", () => {
  const house = withRemotes(createDefaultHouse());
  const all = mapOf(...house.entities);
  const chosen = Array.from(mergeSettings(remotesFor()).remotes ?? []);
  assert.equal(chosen.length, 6);
  assert.equal(chosen.filter((id) => receiverOf(all.get(id), all) === null).length, 1);
});

test("both languages have every word", () => {
  const shape = (value: unknown): unknown =>
    typeof value === "object" && value !== null
      ? Object.fromEntries(Object.entries(value).map(([key, its]) => [key, shape(its)]))
      : typeof value;
  assert.deepEqual(shape(REMOTE_WORDS.nl), shape(REMOTE_WORDS.en));
});

/** A clock that only moves when the test says so. */
function clock() {
  let time = 0;
  let timers: { at: number; act: () => void }[] = [];
  return {
    now: () => time,
    set: (act: () => void, ms: number) => {
      const timer = { at: time + ms, act };
      timers.push(timer);
      return timer;
    },
    clear: (timer: unknown) => {
      timers = timers.filter((one) => one !== timer);
    },
    /** In steps of 10 ms, with room for the answers in between. */
    async go(ms: number) {
      for (const end = time + ms; time < end; ) {
        time += 10;
        const due = timers.filter(({ at }) => at <= time);
        timers = timers.filter(({ at }) => at > time);
        for (const { act } of due) act();
        for (let turn = 0; turn < 10; turn += 1) await Promise.resolve();
      }
    },
  };
}

test("a held key goes at once, waits, repeats, and stops at the release", async () => {
  const time = clock();
  const hold = new Hold(time);
  const sent: number[] = [];
  const send = async () => {
    sent.push(time.now());
    return true;
  };
  hold.press(send, true);
  assert.deepEqual(sent, [0]);
  await time.go(FIRST_MS - 20);
  assert.equal(sent.length, 1);
  await time.go(20 + 3 * GAP_MS);
  assert.ok(sent.length >= 3 && sent.length <= 5, String(sent));
  for (let index = 2; index < sent.length; index += 1)
    assert.ok((sent[index] as number) - (sent[index - 1] as number) >= GAP_MS);
  hold.stop();
  const then = sent.length;
  await time.go(5000);
  assert.equal(sent.length, then);
});

test("the next one waits for the answer, and a late answer after the release sends nothing", async () => {
  const time = clock();
  const hold = new Hold(time);
  const answers: ((ok: boolean) => void)[] = [];
  const send = () => new Promise<boolean>((resolve) => answers.push(resolve));
  hold.press(send, true);
  await time.go(3000);
  assert.equal(answers.length, 1);
  answers[0]?.(true);
  await time.go(20);
  assert.equal(answers.length, 2);
  hold.stop();
  answers[1]?.(true);
  await time.go(3000);
  assert.equal(answers.length, 2);
});

test("it stops after a failure and after the longest time, and a key that does not repeat goes once", async () => {
  for (const send of [async () => false, () => Promise.reject(new Error("lost"))]) {
    const time = clock();
    let count = 0;
    new Hold(time).press(() => {
      count += 1;
      return send();
    }, true);
    await time.go(3000);
    assert.equal(count, 1);
  }
  const time = clock();
  const hold = new Hold(time);
  const sent: number[] = [];
  hold.press(async () => {
    sent.push(time.now());
    return true;
  }, true);
  await time.go(LONGEST_MS * 2);
  assert.ok((sent[sent.length - 1] as number) < LONGEST_MS);
  let once = 0;
  hold.press(async () => {
    once += 1;
    return true;
  }, false);
  await time.go(3000);
  assert.equal(once, 1);
});

test("short taps do not wait for each other, up to a few", async () => {
  const hold = new Hold(clock());
  let count = 0;
  for (let tap = 0; tap < 9; tap += 1)
    hold.press(() => {
      count += 1;
      return new Promise<boolean>(() => undefined);
    }, false);
  assert.equal(count, FLYING);
});
