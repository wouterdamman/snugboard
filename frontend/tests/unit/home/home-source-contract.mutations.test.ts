// The contract test must fail when a rule is broken, and it must fail on the
// check that guards that rule. "The run ended with an error" is not enough:
// a typing mistake would end it too. Each case runs the contract test against
// a reference source with one deliberate defect and reads which checks failed.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import type { Break } from "./support/reference-source.ts";

const suite = fileURLToPath(new URL("./home-source-contract.test.ts", import.meta.url));

const LOCK = "a lock needs a confirmation for this entity, this service and this data";
const TIME = "a confirmation from the future, not a finite time, or too old, is refused";
const ONCE = "one confirmation is good for one call";
const TOGGLE = "toggle is refused for a lock, a garage door and an alarm panel";
const LIVE = "a confirmed call is refused while the data is not live";
const KINDS = "a garage door, an alarm panel and a scene with a lock need a confirmation too";

/** The defect, and the check that has to fail because of it. */
const defects: ReadonlyArray<readonly [Break, string]> = [
  ["sync", "delivers a snapshot after subscribe, never during it"],
  ["stale", "a lost connection is shown as stale, and live again after it returns"],
  ["identity", "an action changes that entity only and keeps the others identical"],
  ["proto", "unknown entities and hostile ids reject with unknown_entity"],
  [
    "peak",
    "numeric history: ordered, min <= mean <= max, and a longer period never has a lower peak",
  ],
  ["queue", "calls and history are refused while the connection is down, never queued"],
  ["targets", "service data may not name targets, and the group domain has no actions"],
  ["group", "service data may not name targets, and the group domain has no actions"],
  ["values", "service data is a plain object with valid values"],
  ["loading", "calls and history before the first data are refused and not queued"],
  ["deliberate", LOCK],
  ["lockonly", KINDS],
  ["intent-entity", LOCK],
  ["intent-service", LOCK],
  ["intent-data", LOCK],
  ["intent-future", TIME],
  ["intent-nonfinite", TIME],
  ["intent-old", TIME],
  ["intent-reuse", ONCE],
  ["toggle", TOGGLE],
  ["fresh", LIVE],
  ["freshness", "freshness() says at this moment what the snapshots say"],
  [
    "clock",
    "serverNow() is the time of Home Assistant, or null, and never the clock of the tablet",
  ],
];

function run(defect?: Break) {
  // The test runner marks its children; a nested run must start clean.
  const env: NodeJS.ProcessEnv = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  if (defect) env.REFERENCE_BREAK = defect;
  return spawnSync(process.execPath, ["--test", "--test-reporter=spec", suite], {
    env,
    encoding: "utf8",
  });
}

/** Names of the checks that failed, from the spec reporter. */
function failed(out: string, label: string): string[] {
  const names: string[] = [];
  for (const line of out.split("\n")) {
    const match = line.match(new RegExp(`^\\s*✖ ${label}: (.*?) \\(\\S+ms\\)\\s*$`));
    if (match?.[1]) names.push(match[1]);
  }
  return names;
}

test("the clean reference source passes every check", () => {
  const result = run();
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.deepEqual(failed(result.stdout, "reference"), []);
});

for (const [defect, check] of defects) {
  test(`defect "${defect}" fails the check: ${check}`, () => {
    const result = run(defect);
    assert.notEqual(result.status, 0, `the contract test stayed green with defect "${defect}"`);
    const names = failed(result.stdout, `reference \\(broken: ${defect}\\)`);
    assert.ok(
      names.includes(check),
      `defect "${defect}" must fail "${check}", but the failed checks were: ${JSON.stringify(names)}`,
    );
  });
}
