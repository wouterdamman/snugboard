// The code of the deliberate dialog, without a page (contract 1.4 to 1.7, section 4, threat T04):
// which request asks for a code, and when Enter in the field counts. The code itself is never in
// anything that these functions see: it lives in the input of the field and in the one call.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { dialogWithCode } from "../../../src/cards/base/code-card.ts";
import { CODE_MAX_LENGTH } from "../../../src/cards/base/code-field.ts";
import {
  CONFIRM_DELAY_MS,
  codeKindOf,
  copyOpen,
  createConfirmGate,
  planDeliberate,
  SPOIL_FORGET_MS,
} from "../../../src/cards/base/deliberate-plan.ts";
import { dataProblem } from "../../../src/home/action-data.ts";
import { entity, snapshotOf } from "../data/support/snapshots.ts";

const ROOT = fileURLToPath(new URL("../../../../", import.meta.url));
const read = (path: string): string => readFileSync(`${ROOT}${path}`, "utf8");
/** The text of a file without comments. */
const code = (path: string): string =>
  read(path)
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:])\/\/.*$/gm, "$1");

const CANARY = "7-canary-4";
const house = () =>
  snapshotOf({
    entities: [
      entity("lock.front", "locked", { code_format: "^\\d+$" }),
      entity("alarm_control_panel.home", "disarmed", { code_format: "number" }),
      entity("cover.gate", "closed", { device_class: "gate" }),
    ],
  });

test("only the two kinds of code are kept by the copy, and the copy is frozen", () => {
  for (const kind of ["number", "text"] as const) {
    const copy = copyOpen({ entityId: "lock.front", service: "unlock", code: kind });
    assert.equal(copy.code, kind);
    assert.ok(Object.isFrozen(copy));
  }
  for (const bad of ["password", "NUMBER", "", 1234, null, {}, [], true, CANARY]) {
    const copy = copyOpen({ entityId: "lock.front", service: "unlock", code: bad as never });
    assert.equal("code" in copy, false, String(bad));
  }
  assert.equal("code" in copyOpen({ entityId: "lock.front", service: "unlock" }), false);
});

test("a field is asked for only on a service that takes a code", () => {
  const ask = (entityId: string, service: string, ...kind: unknown[]) =>
    codeKindOf({ entityId, service, code: (kind.length === 0 ? "number" : kind[0]) as never });
  assert.equal(ask("lock.front", "unlock"), "number");
  assert.equal(ask("lock.front", "lock", "text"), "text");
  assert.equal(ask("lock.front", "open"), "number");
  assert.equal(ask("alarm_control_panel.home", "alarm_disarm", "text"), "text");
  assert.equal(ask("alarm_control_panel.home", "alarm_arm_away"), "number");
  // a cover, a valve and a siren take no code, and a kind we do not know is no field
  assert.equal(ask("cover.gate", "open_cover"), undefined);
  assert.equal(ask("valve.garden", "open_valve"), undefined);
  assert.equal(ask("siren.hall", "turn_on"), undefined);
  assert.equal(ask("lock.front", "unlock", "pin"), undefined);
  assert.equal(ask("lock.front", "unlock", undefined), undefined);
  assert.equal(ask("lock.front", "no_such_service"), undefined);
  assert.equal(ask(5 as never, "unlock"), undefined);
  assert.equal(ask("lock.front", 5 as never), undefined);
});

test("the plan carries the kind of code, and never a code", () => {
  const plan = planDeliberate(house(), { entityId: "lock.front", service: "unlock", code: "text" });
  assert.ok(plan.ok);
  assert.equal(plan.code, "text");
  const none = planDeliberate(house(), { entityId: "lock.front", service: "unlock" });
  assert.ok(none.ok);
  assert.equal("code" in none, false);
  const cover = planDeliberate(house(), {
    entityId: "cover.gate",
    service: "open_cover",
    code: "text",
  });
  assert.ok(cover.ok);
  assert.equal("code" in cover, false, "a cover has no code field");
});

test("the longest code is the one that the rule of the data lets through", () => {
  assert.equal(CODE_MAX_LENGTH, 64);
  const at = (length: number) => dataProblem({ code: "1".repeat(length) }, "lock.front", "unlock");
  assert.equal(at(CODE_MAX_LENGTH), null);
  assert.notEqual(at(CODE_MAX_LENGTH + 1), null);
  assert.notEqual(at(0), null, "an empty code is never sent: it is left out");
});

const SHOWN = 10_000;

test("Enter in the field: nothing before the delay, then once", () => {
  const gate = createConfirmGate(SHOWN);
  assert.equal(gate.submit(SHOWN + 10, true, false), false);
  assert.equal(gate.submit(SHOWN + CONFIRM_DELAY_MS - 1, true, false), false);
  assert.equal(gate.submit(SHOWN + CONFIRM_DELAY_MS, true, false), true);
  assert.equal(gate.submit(SHOWN + CONFIRM_DELAY_MS + 50, true, false), false, "used up");
  // the click of the confirm control is the same gate: it does nothing after Enter
  assert.equal(gate.click(SHOWN + CONFIRM_DELAY_MS + 60, true), false);
});

test("Enter that a script made, and one with the wrong time, does nothing and uses nothing up", () => {
  const gate = createConfirmGate(SHOWN);
  assert.equal(gate.submit(SHOWN + 2_000, false, false), false);
  assert.equal(gate.submit(Number.NaN, true, false), false);
  assert.equal(gate.submit(Number.POSITIVE_INFINITY, true, false), false);
  assert.equal(gate.submit(SHOWN + 2_000, true, false), true, "the real one still counts");
});

test("a key held from before the dialog never counts, until it is let go", () => {
  const gate = createConfirmGate(SHOWN);
  // repeats of a key that was down before the dialog showed
  assert.equal(gate.submit(SHOWN + 100, true, true), false);
  assert.equal(gate.submit(SHOWN + 1_000, true, true), false);
  assert.equal(gate.submit(SHOWN + 1_100, true, true), false);
  // a first press while the spoil goes on does not count either
  assert.equal(gate.submit(SHOWN + 1_200, true, false), false);
  // released, and a moment later it is forgotten
  gate.release(SHOWN + 1_300, true);
  assert.equal(gate.submit(SHOWN + 1_300 + SPOIL_FORGET_MS - 1, true, false), false);
  assert.equal(gate.submit(SHOWN + 1_300 + SPOIL_FORGET_MS, true, false), true);
});

test("a press of the pointer that started too early spoils Enter until it is over", () => {
  const gate = createConfirmGate(SHOWN);
  gate.pointerDown(SHOWN + 100, true);
  assert.equal(gate.submit(SHOWN + 2_000, true, false), false);
  gate.release(SHOWN + 2_100, true);
  assert.equal(gate.submit(SHOWN + 2_100 + SPOIL_FORGET_MS, true, false), true);
});

test("the files of the code hold it nowhere: no state, no event, no log, no storage", () => {
  const field = code("frontend/src/cards/base/code-field.ts");
  assert.doesNotMatch(field, /state:\s*true/, "no reactive state");
  assert.doesNotMatch(field, /dispatchEvent|CustomEvent|new Event|@input|@change|addEventListener/);
  assert.doesNotMatch(
    field,
    /console\.|localStorage|sessionStorage|indexedDB|document\.cookie|history\./,
  );
  for (const set of field.match(/\.value\s*=[^=][^;]*;/g) ?? []) {
    assert.match(set, /=\s*"";$/, "the only value that is ever set is empty");
  }
  assert.doesNotMatch(field, /\bvalue\s*[:=]\s*\$\{|\.value=\$\{/);
  assert.match(field, /autocomplete="off"/);
  assert.match(field, /type="password"/);
  for (const file of [
    "frontend/src/cards/base/code-field.ts",
    "frontend/src/cards/base/code-card.ts",
    "frontend/src/cards/base/deliberate-dialog.ts",
    "frontend/src/cards/items/lock-card.ts",
    "frontend/src/cards/items/alarm-card.ts",
  ]) {
    assert.doesNotMatch(
      code(file),
      /console\.|localStorage|sessionStorage|indexedDB|document\.cookie|location\.|postMessage/,
      file,
    );
  }
  // the dialog reads the code once, in `confirm`, and the session has no field for it
  const dialog = code("frontend/src/cards/base/deliberate-dialog.ts");
  assert.equal((dialog.match(/\.drain\(\)/g) ?? []).length, 1);
  assert.match(dialog, /interface Session \{[^}]*code: CodeKind \| undefined;/);
});

test("the confirmation still holds with a code: it is for exactly that call", async () => {
  const { assertDeliberate, createIntentLedger } = await import("../../../src/home/deliberate.ts");
  const { createDeliberateIntent } = await import("../../../src/home/deliberate-intent.ts");
  const lock = entity("lock.front", "locked");
  const context = (ledger = createIntentLedger()) => ({
    now: 1_000,
    freshness: "live" as const,
    ledger,
  });
  const base = { entityId: "lock.front", service: "unlock", data: { code: CANARY } };
  const intent = createDeliberateIntent(base, 1_000);
  assertDeliberate({ ...base, deliberate: intent }, lock, () => undefined, context());
  // another code, no code, or no confirmation: refused
  for (const other of [{ code: "other" }, undefined]) {
    assert.throws(
      () =>
        assertDeliberate(
          {
            entityId: base.entityId,
            service: base.service,
            ...(other === undefined ? {} : { data: other }),
            deliberate: intent,
          },
          lock,
          () => undefined,
          context(),
        ),
      /confirmation other/,
    );
  }
  assert.throws(
    () => assertDeliberate(base, lock, () => undefined, context()),
    /confirmation missing/,
  );
});

test("the wrapper of a card adds the kind of code and passes on everything else", async () => {
  const seen: unknown[][] = [];
  const dialog = dialogWithCode(
    {
      open: (...args) => {
        seen.push(args);
        args[2]?.();
        return Promise.resolve("done");
      },
    },
    "number",
  );
  let sending = 0;
  const origin = { trigger: null };
  const onSending = () => {
    sending += 1;
  };
  const request = { entityId: "lock.a", service: "unlock" };
  assert.equal(await dialog.open(request, origin, onSending), "done");
  assert.deepEqual(seen, [[{ ...request, code: "number" }, origin, onSending]]);
  assert.equal(sending, 1, "the card hears when the call is sent");
});
