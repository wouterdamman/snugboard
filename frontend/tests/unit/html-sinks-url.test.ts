// The lint rule for addresses (contract 1.3, section 7, threat T09): data reaches `src` only as
// `${localUrl(name)}` on an <img>, and never `href` or `style`. Cases live in JSON so that the
// lint rules that ban these names do not trip on this file.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { scan } from "../../../scripts/html-sinks-lib.mjs";
import { isLocalUrlBinding } from "../../../scripts/html-sinks-url.mjs";

const cases = JSON.parse(
  readFileSync(new URL("./html-sinks-url-cases.json", import.meta.url), "utf8"),
) as { bad: [string, string][]; good: [string, string][] };

for (const [name, code] of cases.bad) {
  test(`reported: ${name}`, () => {
    assert.ok(scan(code).length > 0, `not reported: ${code}`);
  });
}

for (const [name, code] of cases.good) {
  test(`allowed: ${name}`, () => {
    assert.deepEqual(scan(code), []);
  });
}

test("the line of a bad src after a good one is the right line", () => {
  const code = [
    "const a = 1;",
    "const t = html`",
    "<img src=${localUrl(a)}>",
    "<img src=${b}>`;",
  ].join("\n");
  assert.equal(scan(code)[0]?.line, 4);
});

test("the helper looks at the attribute that starts where it is told to", () => {
  const body = '<img alt="" src=${localUrl(a)}>';
  assert.equal(isLocalUrlBinding(body, body.indexOf(" src")), true);
  assert.equal(isLocalUrlBinding(body, 0), false);
  assert.equal(isLocalUrlBinding("", 0), false);
});
