// The lock card (contract 1.4 to 1.7, section 4; research 1.1, "Lock"): a face per state, the
// silence rules, and when it asks for a code.
import assert from "node:assert/strict";
import { test } from "node:test";
import { LockCard, lockAsksForCode } from "../../../src/cards/items/lock-card.ts";
import type { Item } from "../../../src/data/types.ts";
import { en } from "../../../src/i18n/en.ts";
import { nl } from "../../../src/i18n/nl.ts";
import { cardOf, entity, faceOf } from "./support/card.ts";

const lock = (state: string, attributes = {}) => entity("lock.door", state, attributes);

const STATES = [
  ["locked", "Locked", "lock", "idle"],
  ["unlocked", "Unlocked", "lock-open", "active"],
  ["locking", "Locking", "lock-moving", "active"],
  ["unlocking", "Unlocking", "lock-moving", "active"],
  ["opening", "Opening", "lock-moving", "active"],
  ["open", "Open", "lock-open", "active"],
  ["jammed", "Jammed", "attention", "alarm"],
] as const;

test("lock: every state has its own word, icon and tone", () => {
  for (const [state, word, icon, tone] of STATES) {
    const face = faceOf(LockCard, lock(state));
    assert.deepEqual([face.word, face.icon, face.tone], [word, icon, tone], state);
  }
});

test("lock: jammed is an alarm and is not drawn as locked or unlocked", () => {
  const jammed = faceOf(LockCard, lock("jammed"));
  assert.equal(jammed.tone, "alarm");
  for (const other of ["locked", "unlocked"]) {
    const face = faceOf(LockCard, lock(other));
    assert.notEqual(jammed.word, face.word);
    assert.notEqual(jammed.icon, face.icon);
  }
});

test("lock: words in Dutch", () => {
  for (const [state] of STATES) {
    const word = faceOf(LockCard, lock(state), { language: "nl" }).word;
    assert.equal(word, nl.cards.lock.states[state], state);
  }
});

test("lock: a silent lock is 'Not reporting' with the attention tone, never locked", () => {
  for (const state of ["unavailable", "unknown"]) {
    const face = faceOf(LockCard, lock(state));
    assert.equal(face.word, en.notice.silent, state);
    assert.equal(face.tone, "attention");
    assert.equal(face.icon, "silent");
  }
  const none = faceOf(LockCard, entity("lock.door", "locked", {}, { noState: true }));
  assert.equal(none.word, en.notice.silent);
  assert.equal(none.tone, "attention");
});

test("lock: a state that Home Assistant does not define for a lock is not drawn", () => {
  for (const state of [
    "LOCKED",
    "lock",
    "on",
    "off",
    "closed",
    "",
    "<b>locked</b>",
    "x".repeat(500),
  ]) {
    const face = faceOf(LockCard, lock(state));
    assert.equal(face.word, en.notice.silent, state);
  }
});

test("lock: on old data and without a connection locked is not known now, and jammed stays loud", () => {
  for (const options of [
    { freshness: "stale" as const },
    { connection: "offline" as const, freshness: "stale" as const },
  ]) {
    const face = faceOf(LockCard, lock("locked"), options);
    assert.deepEqual([face.word, face.last, face.tone], ["Not known now", "Locked", "idle"]);
  }
  const jammed = faceOf(LockCard, lock("jammed"), { freshness: "stale" });
  assert.deepEqual([jammed.word, jammed.tone, jammed.last], ["Jammed", "alarm", undefined]);
});

test("lock: it asks for a code only when code_format is a text that is there", () => {
  const item = (attributes: Record<string, unknown>) =>
    cardOf(LockCard, lock("locked", attributes)).currentItem() as Item;
  assert.equal(lockAsksForCode(item({ code_format: "^\\d{4}$" })), true);
  assert.equal(lockAsksForCode(item({ code_format: "a" })), true);
  for (const bad of [undefined, null, "", 0, 4, true, false, [], ["^\\d$"], {}, { a: 1 }]) {
    assert.equal(lockAsksForCode(item({ code_format: bad })), false, JSON.stringify(bad));
  }
  assert.equal(lockAsksForCode(item({})), false);
});

test("lock: the format of the house is never compiled or run, so a pattern that hangs changes nothing", () => {
  const hostile = "^(a+)+$";
  const real = globalThis.RegExp;
  let built = 0;
  // Any attempt to make a regular expression from the house would be seen here.
  globalThis.RegExp = new Proxy(real, {
    construct(target, args, newTarget) {
      built += 1;
      return Reflect.construct(target, args, newTarget);
    },
    apply(target, thisArg, args) {
      built += 1;
      return Reflect.apply(target, thisArg, args);
    },
  });
  try {
    const card = cardOf(
      LockCard,
      lock("locked", { code_format: hostile.repeat(50) }),
    ) as unknown as {
      codeFor(item: Item, service: string): string | undefined;
      currentItem(): Item;
      describe(item: Item): unknown;
    };
    const before = built;
    const started = Date.now();
    assert.equal(card.codeFor(card.currentItem(), "unlock"), "text");
    card.describe(card.currentItem());
    assert.equal(built, before, "no regular expression was made from the format");
    assert.ok(Date.now() - started < 1_000);
  } finally {
    globalThis.RegExp = real;
  }
});

test("lock: the kind of code is text, for every service", () => {
  const withFormat = cardOf(LockCard, lock("locked", { code_format: "^\\d+$" }));
  const plain = cardOf(LockCard, lock("locked"));
  const ask = (card: LockCard, service: string) =>
    (card as unknown as { codeFor(item: Item, service: string): string | undefined }).codeFor(
      card.currentItem() as Item,
      service,
    );
  for (const service of ["lock", "unlock", "open"]) {
    assert.equal(ask(withFormat, service), "text", service);
    assert.equal(ask(plain, service), undefined, service);
  }
});

test("lock: no word claims that something is safe or secure", () => {
  const words = [
    ...Object.values(en.cards.lock.states),
    ...Object.values(nl.cards.lock.states),
    en.cards.lock.lock,
    en.cards.lock.unlock,
    en.cards.lock.openLatch,
    nl.cards.lock.lock,
    nl.cards.lock.unlock,
    nl.cards.lock.openLatch,
  ];
  for (const word of words)
    assert.doesNotMatch(word, /secur|safe|protect|veilig|beveilig|beschermd/i, word);
});
