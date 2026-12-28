import assert from "node:assert/strict";
import { test } from "node:test";
import {
  MANIFEST_DEPENDENCIES,
  manifestProblems,
  translationShapeProblems,
  translationTextProblems,
} from "../../../scripts/integration-check-lib.mjs";

const ref = { config: { step: { user: { title: "Snugboard", description: "Add {name} now." } } } };

test("a clean translation passes", () => {
  assert.deepEqual(translationTextProblems("t.json", ref), []);
  assert.deepEqual(translationShapeProblems(ref, { "t.json": ref }), []);
});

test("markup or a script address in a translation is reported", () => {
  assert.match(translationTextProblems("t.json", { a: "x <b>y</b>" }).join(), /contains < or >/);
  assert.match(translationTextProblems("t.json", { a: "x > y" }).join(), /contains < or >/);
  assert.match(
    translationTextProblems("t.json", { a: { b: "JavaScript:alert(1)" } }).join(),
    /a\.b contains javascript:/,
  );
});

test("a missing key, an extra key and other placeholders are reported", () => {
  const missing = { config: { step: { user: { title: "T" } } } };
  assert.match(
    translationShapeProblems(ref, { "nl.json": missing }).join(),
    /nl\.json: missing key config\.step\.user\.description/,
  );
  const extra = { ...ref, other: "x" };
  assert.match(
    translationShapeProblems(ref, { "nl.json": extra }).join(),
    /key other is not in strings\.json/,
  );
  const moved = { config: { step: { user: { title: "T", description: "Add {other} now." } } } };
  assert.match(translationShapeProblems(ref, { "nl.json": moved }).join(), /other placeholders/);
  const same = { config: { step: { user: { title: "T", description: "{name} toevoegen." } } } };
  assert.deepEqual(translationShapeProblems(ref, { "nl.json": same }), []);
});

const manifest = { domain: "snugboard", dependencies: [...MANIFEST_DEPENDENCIES] };

test("a manifest with the exact dependencies and no requirements passes", () => {
  assert.deepEqual(manifestProblems(manifest), []);
  assert.deepEqual(manifestProblems({ ...manifest, requirements: [] }), []);
});

test("requirements, a changed dependency list and after_dependencies are reported", () => {
  assert.match(
    manifestProblems({ ...manifest, requirements: ["somepkg==1.0"] }).join(),
    /requirements/,
  );
  assert.match(manifestProblems({ ...manifest, requirements: "x" }).join(), /requirements/);
  assert.match(
    manifestProblems({ ...manifest, dependencies: [...MANIFEST_DEPENDENCIES, "mqtt"] }).join(),
    /dependencies must be exactly/,
  );
  assert.match(manifestProblems({ domain: "snugboard" }).join(), /dependencies must be exactly/);
  assert.match(
    manifestProblems({ ...manifest, after_dependencies: ["mqtt"] }).join(),
    /after_dependencies/,
  );
});
