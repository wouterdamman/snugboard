// A house without target entities (the empty house) runs the checks that need
// no targets, and the output names every check that is skipped for that reason.
// `{ targets: false }` on a house that has entities must turn the suite red.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { defineHomeSourceContract } from "./home-source-contract.ts";
import { createReferenceHarness } from "./support/reference-source.ts";

const mode = process.env.CONTRACT_NO_TARGETS;

// The complete list. A check that is skipped by mistake shows up as a difference.
const EXPECTED_SKIPPED = [
  "a confirmation from the future, not a finite time, or too old, is refused",
  "a confirmed call is refused while the data is not live",
  "a garage door, an alarm panel and a scene with a lock need a confirmation too",
  "a lock needs a confirmation for this entity, this service and this data",
  "a listener that throws does not stop another one",
  "an action changes that entity only and keeps the others identical",
  "calls and history are refused while the connection is down, never queued",
  "calls and history before the first data are refused and not queued",
  "history refuses a wrong request and a stopped one",
  "one confirmation is good for one call",
  "numeric history: ordered, min <= mean <= max, and a longer period never has a lower peak",
  "revisions only go up",
  "service data is a plain object with valid values",
  "service data may not name targets, and the group domain has no actions",
  "span history: ordered, inside the period",
  "toggle is refused for a lock, a garage door and an alarm panel",
  "unsubscribe stops deliveries and may be called twice",
];

const EXPECTED_RUNNING = [
  "serverNow() is the time of Home Assistant, or null, and never the clock of the tablet",
  "freshness() says at this moment what the snapshots say",
  "a house declared without targets really has no entities and no targets",
  "a lost connection is shown as stale, and live again after it returns",
  "delivers a snapshot after subscribe, never during it",
  "reaches live and connected, and every snapshot is well formed",
  "unknown entities and hostile ids reject with unknown_entity",
];

function run(which: string) {
  const env: NodeJS.ProcessEnv = { ...process.env, CONTRACT_NO_TARGETS: which };
  delete env.NODE_TEST_CONTEXT;
  return spawnSync(
    process.execPath,
    ["--test", "--test-reporter=spec", fileURLToPath(import.meta.url)],
    { env, encoding: "utf8" },
  );
}

function names(out: string, mark: RegExp): string[] {
  const found: string[] = [];
  for (const line of out.split("\n")) {
    const m = line.match(mark);
    if (m?.[1]) found.push(m[1]);
  }
  return found.sort();
}

if (mode === "empty") {
  defineHomeSourceContract("empty", () => createReferenceHarness(undefined, true), {
    targets: false,
  });
} else if (mode === "filled") {
  // Wrong on purpose: a house with entities, declared as having no targets.
  defineHomeSourceContract("filled", () => createReferenceHarness(), { targets: false });
} else {
  test("an empty house skips exactly these checks, by name, and runs the others", () => {
    const result = run("empty");
    assert.equal(result.status, 0, result.stdout + result.stderr);
    const skipped = names(
      result.stdout,
      /^\s*[^\s]+ empty: (.*?) \(\S+ms\) # skipped: this house has no target entities/,
    );
    assert.deepEqual(skipped, [...EXPECTED_SKIPPED].sort());
    const ran = names(result.stdout, /^\s*✔ empty: (.*?) \(\S+ms\)/);
    assert.deepEqual(ran, [...EXPECTED_RUNNING].sort());
  });

  test("declaring { targets: false } for a house with entities turns the suite red", () => {
    const result = run("filled");
    assert.notEqual(result.status, 0);
    assert.match(
      result.stdout,
      /✖ filled: a house declared without targets really has no entities/,
    );
  });
}
