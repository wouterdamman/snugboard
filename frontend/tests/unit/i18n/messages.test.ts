// The words (contract 1.3, section 10): one typed object per language, the same keys in both,
// text only, and no claim of security around the deliberate step (threat T06, T18).
import assert from "node:assert/strict";
import { test } from "node:test";
import { DELIBERATE_ACTION_KEYS } from "../../../src/cards/base/deliberate-actions.ts";
import { ITEM_KINDS } from "../../../src/data/kinds.ts";
import { en } from "../../../src/i18n/en.ts";
import { LANGUAGES, languageOf, type Messages, messagesFor } from "../../../src/i18n/index.ts";
import { nl } from "../../../src/i18n/nl.ts";

test("a missing key does not compile", () => {
  // @ts-expect-error the key `relative` is missing
  const missing: Messages = {
    tile: en.tile,
    notice: en.notice,
    kind: en.kind,
    actions: en.actions,
    dialog: en.dialog,
  };
  // @ts-expect-error a notice is missing
  const short: Messages["notice"] = { loading: "x", offline: "x", stale: "x", silent: "x" };
  assert.ok(missing && short);
});

/** Every leaf of a messages object, as a path, with the type of the leaf. */
function shape(value: unknown, path = ""): string[] {
  if (typeof value === "string") return [`${path}:text`];
  if (typeof value === "function") return [`${path}:function(${value.length})`];
  if (typeof value !== "object" || value === null) return [`${path}:${typeof value}`];
  return Object.keys(value)
    .sort()
    .flatMap((key) =>
      shape((value as Record<string, unknown>)[key], path === "" ? key : `${path}.${key}`),
    );
}

test("both languages have the same keys, and the same kind of value", () => {
  assert.deepEqual(shape(nl), shape(en));
  assert.ok(shape(en).length > 60);
});

test("every kind and every confirmable action has a word in both languages", () => {
  for (const messages of [en, nl]) {
    for (const kind of ITEM_KINDS) assert.ok(messages.kind[kind].trim() !== "", kind);
    for (const key of DELIBERATE_ACTION_KEYS) assert.ok(messages.actions[key].trim() !== "", key);
    assert.deepEqual(Object.keys(messages.kind).sort(), [...ITEM_KINDS].sort());
    assert.deepEqual(Object.keys(messages.actions).sort(), [...DELIBERATE_ACTION_KEYS].sort());
  }
});

/** Calls every function with sample values and gives every text that comes out. */
function texts(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (typeof value === "function") {
    const out: string[] = [];
    const arities: Record<number, unknown[][]> = {
      1: [[0], [1], [2], [5], ["Room"], ["50 %"]],
      2: [
        [1, 3],
        [3, 1],
        [2, 5],
        [1, true],
        [1, false],
        [5, true],
        [5, false],
      ],
    };
    for (const args of arities[value.length] ?? []) {
      const result = (value as (...a: unknown[]) => unknown)(...args);
      if (typeof result === "string") out.push(result);
    }
    return out;
  }
  if (typeof value !== "object" || value === null) return [];
  return Object.values(value).flatMap(texts);
}

test("texts are plain text: no markup, no script address, no left-over placeholder", () => {
  for (const messages of [en, nl]) {
    const all = texts(messages);
    assert.ok(all.length > 150);
    for (const text of all) {
      assert.doesNotMatch(text, /[<>]/, text);
      assert.doesNotMatch(text, /javascript:/i, text);
      assert.doesNotMatch(text, /[{}]|\$\{|undefined|NaN|\[object/, text);
      assert.doesNotMatch(text, /^\s|\s$|\s{2,}/, `no stray spaces: "${text}"`);
      assert.notEqual(text, "", "no empty text");
    }
  }
});

test("a function of the words puts a name in as text and does not touch it", () => {
  const hostile = '<img src=x onerror="1"> {room}';
  for (const messages of [en, nl]) {
    assert.ok(messages.tile.lightsOn(hostile).includes(hostile));
    assert.ok(messages.tile.noLights(hostile).includes(hostile));
  }
});

test("the dialog never says secure, safe or protected, and says what it is for (T06)", () => {
  const words =
    /secur|\bsafe|safety|protect|guard|lock down|veilig|beveilig|beschermd|bescherm|zeker/i;
  for (const messages of [en, nl]) {
    const dialogTexts = [
      ...texts(messages.dialog),
      ...texts(messages.actions),
      ...texts(messages.notice),
      ...texts(messages.cards),
    ];
    for (const text of dialogTexts) assert.doesNotMatch(text, words, text);
  }
  assert.match(en.dialog.note, /prevents a wrong tap/);
  assert.match(nl.dialog.note, /verkeerde tik/);
});

test("languageOf: Dutch in its usual spellings, English for everything else", () => {
  for (const value of ["nl", "nl-NL", "NL", " nl ", "nl_BE", "nl-be"]) {
    assert.equal(languageOf(value), "nl", value);
  }
  for (const value of ["en", "en-GB", "de", "", "nld", "n", "nl1", "__proto__", "constructor"]) {
    assert.equal(languageOf(value), "en", value);
  }
  for (const value of [
    undefined,
    null,
    5,
    {},
    [],
    ["nl"],
    { toString: () => "nl" },
    Symbol("nl"),
  ]) {
    assert.equal(languageOf(value), "en", String(typeof value));
  }
  assert.deepEqual([...LANGUAGES], ["en", "nl"]);
  assert.equal(messagesFor("nl-NL"), nl);
  assert.equal(messagesFor("fr"), en);
  assert.equal(messagesFor(undefined), en);
});

// A Dutch text that is the same as the English one is almost always a word that was never
// translated. These are the words that really are the same in both languages, and the units.
const SAME_IN_BOTH = new Set([
  // "Check sensor" stays English in Dutch on purpose: see the table of placeholders in the design guide.
  "check",
  "sensor",
  "open",
  "offline",
  "camera",
  "alarm",
  "code",
  "stop",
  "start",
  "auto",
  "volume",
  "media",
  "boost",
  "comfort",
  "eco",
  "gas",
  "warmer",
  "k",
  "d",
  "min",
  "%",
]);

test("no Dutch text is the English text, apart from the words that really are the same", () => {
  const same: string[] = [];
  const compare = (a: unknown, b: unknown, path: string): void => {
    if (typeof a === "string" && typeof b === "string") {
      const words = a
        .toLowerCase()
        .replace(/[0-9]+|room|[,.]/g, " ")
        .split(/\s+/)
        .filter(Boolean);
      if (a === b && words.some((word) => !SAME_IN_BOTH.has(word))) same.push(`${path}: ${a}`);
    } else if (typeof a === "function" && typeof b === "function") {
      for (const args of [[1], ["Room"], [1, 3], [1, true]]) {
        if (args.length !== a.length) continue;
        compare(a(...args), b(...args), `${path}(${args.join(",")})`);
      }
    } else if (typeof a === "object" && a !== null && typeof b === "object" && b !== null) {
      for (const key of Object.keys(a)) {
        compare(
          (a as Record<string, unknown>)[key],
          (b as Record<string, unknown>)[key],
          path === "" ? key : `${path}.${key}`,
        );
      }
    }
  };
  compare(en, nl, "");
  assert.deepEqual(same, []);
});
