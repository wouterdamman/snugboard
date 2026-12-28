import assert from "node:assert/strict";
import { test } from "node:test";
import { CSP, DEFAULT_PORT, portFrom } from "../../../scripts/serve.mjs";

test("the port defaults to 4173 and PORT overrides it", () => {
  assert.equal(DEFAULT_PORT, 4173);
  assert.equal(portFrom({}), 4173);
  assert.equal(portFrom({ PORT: "5000" }), 5000);
});

test("a bad PORT is refused", () => {
  for (const bad of ["abc", "0", "70000", "1.5", ""]) {
    assert.throws(() => portFrom({ PORT: bad }), /PORT must be/);
  }
});

test("the policy allows nothing from outside and no inline or eval script", () => {
  assert.match(CSP, /default-src 'none'/);
  assert.match(CSP, /script-src 'self'(;|$)/);
  assert.doesNotMatch(CSP, /unsafe-eval/);
  assert.doesNotMatch(CSP, /https?:|\*/);
});
