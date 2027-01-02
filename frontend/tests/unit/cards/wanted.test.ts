// The wanted value: taps are added up, sent once after 600 ms, after the call that is running.
import assert from "node:assert/strict";
import { test } from "node:test";
import { WANTED_DELAY_MS, WantedValue } from "../../../src/cards/base/wanted.ts";

function host() {
  let updates = 0;
  return {
    busy: false,
    requestUpdate() {
      updates += 1;
    },
    get updates() {
      return updates;
    },
    // biome-ignore lint/suspicious/noExplicitAny: a minimal stand-in for a Lit host
  } as any;
}

const LIMITS = { min: 7, max: 30 };

test("quick taps add up and are sent once, 600 ms after the last", async () => {
  const sent: number[] = [];
  const wanted = new WantedValue(host(), async (value) => void sent.push(value), 20);
  wanted.add(21, 0.5, LIMITS, {});
  wanted.add(21, 0.5, LIMITS, {});
  wanted.add(21, 0.5, LIMITS, {});
  assert.equal(wanted.value, 22.5);
  assert.deepEqual(sent, []);
  await new Promise((r) => setTimeout(r, 60));
  assert.deepEqual(sent, [22.5]);
  assert.equal(wanted.value, null, "dropped after the send");
  assert.equal(WANTED_DELAY_MS, 600);
});

test("the limits hold, and a number that is not one is ignored", () => {
  const wanted = new WantedValue(host(), () => undefined, 1000);
  wanted.add(29.5, 2, LIMITS, {});
  assert.equal(wanted.value, 30);
  wanted.discard();
  wanted.add(Number.NaN, 1, LIMITS, {});
  wanted.add(20, Number.POSITIVE_INFINITY, LIMITS, {});
  assert.equal(wanted.value, null);
  wanted.discard();
});

test("what is dropped is not sent", async () => {
  const sent: number[] = [];
  const wanted = new WantedValue(host(), (value) => void sent.push(value) as undefined, 10);
  wanted.add(20, 1, LIMITS, {});
  wanted.discard();
  await new Promise((r) => setTimeout(r, 40));
  assert.deepEqual(sent, []);
  assert.equal(wanted.value, null);
});

test("flush sends at once, and only once", async () => {
  const sent: number[] = [];
  const wanted = new WantedValue(host(), (value) => void sent.push(value) as undefined, 10);
  wanted.flush();
  wanted.add(20, 1, LIMITS, {});
  wanted.flush();
  assert.deepEqual(sent, [21]);
  await new Promise((r) => setTimeout(r, 40));
  assert.deepEqual(sent, [21]);
  assert.equal(wanted.value, null);
});

test("a tap while a send is running waits for its turn", async () => {
  const card = host();
  const sent: number[] = [];
  let release: () => void = () => undefined;
  const wanted = new WantedValue(
    card,
    (value) => {
      sent.push(value);
      card.busy = true;
      return new Promise<void>((resolve) => {
        release = () => {
          card.busy = false;
          resolve();
        };
      });
    },
    5,
  );
  wanted.add(20, 1, LIMITS, {});
  await new Promise((r) => setTimeout(r, 30));
  wanted.add(20, 1, LIMITS, {});
  assert.equal(wanted.value, 22);
  await new Promise((r) => setTimeout(r, 30));
  assert.deepEqual(sent, [21], "not two calls at once");
  release();
  await new Promise((r) => setTimeout(r, 30));
  assert.deepEqual(sent, [21, 22]);
  release();
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(wanted.value, null);
});

test("a choice waits as what it is", async () => {
  const sent: string[] = [];
  const wanted = new WantedValue<string>(host(), (value) => void sent.push(value) as undefined, 10);
  wanted.set("Night", {});
  wanted.set("Away", {});
  assert.equal(wanted.value, "Away");
  await new Promise((r) => setTimeout(r, 40));
  assert.deepEqual(sent, ["Away"]);
});
