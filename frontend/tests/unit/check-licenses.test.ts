import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { scanRepo } from "../../../scripts/check-licenses.mjs";
import {
  checkExpression,
  checkPackages,
  configProblems,
  jsPackageInfo,
  NONE_DECLARED,
  pyPackageInfo,
  shippedProblems,
  summariseCounts,
} from "../../../scripts/check-licenses-lib.mjs";

// The planted cases live in JSON, so the file names and licence texts are not parsed as code here.
const cases = JSON.parse(
  readFileSync(new URL("./check-licenses-cases.json", import.meta.url), "utf8"),
) as {
  allowlist: string[];
  bad: [string, string][];
  good: [string, string][];
  packageJson: [string, unknown, string | null][];
};

for (const [name, text] of cases.bad) {
  test(`fails: ${name}`, () => {
    assert.equal(checkExpression(text, cases.allowlist).ok, false, `passed: ${text}`);
  });
}

for (const [name, text] of cases.good) {
  test(`passes: ${name}`, () => {
    assert.deepEqual(checkExpression(text, cases.allowlist), { ok: true, why: "" });
  });
}

test("a missing licence fails with a reason", () => {
  const result = checkExpression(null, cases.allowlist);
  assert.equal(result.ok, false);
  assert.match(result.why, /no licence declared/);
});

test("an unknown spelling is reported as unknown, not guessed", () => {
  assert.match(checkExpression("BSD", cases.allowlist).why, /unknown licence "BSD"/);
  assert.match(checkExpression("GPL-3.0-only", cases.allowlist).why, /not on the allowlist/);
});

for (const [name, json, expected] of cases.packageJson) {
  test(`package.json shape: ${name}`, () => {
    assert.equal(jsPackageInfo(json).expression, expected);
  });
}

test("a package.json that is not an object declares no licence", () => {
  assert.equal(jsPackageInfo(null).expression, null);
});

test("a License-Expression header is used", () => {
  const info = pyPackageInfo(
    "Name: pkg\nVersion: 2.0\nLicense-Expression: Apache-2.0 OR BSD-2-Clause\n\nbody\n",
  );
  assert.deepEqual(
    [info.name, info.version, info.expression],
    ["pkg", "2.0", "Apache-2.0 OR BSD-2-Clause"],
  );
});

test("one mapped licence classifier is used when there is no expression", () => {
  const info = pyPackageInfo(
    "Name: pluggy\nVersion: 1.7.0\nLicense: MIT\nClassifier: License :: OSI Approved :: MIT License\n",
  );
  assert.equal(info.expression, "MIT");
});

test("an unmapped classifier is not guessed", () => {
  const info = pyPackageInfo(
    "Name: old\nVersion: 1\nClassifier: License :: OSI Approved :: BSD License\n",
  );
  assert.equal(info.expression, null);
  assert.match(info.note, /not in the table/);
});

test("two licence classifiers and no expression is not guessed", () => {
  const info = pyPackageInfo(
    "Name: dual\nVersion: 1\nClassifier: License :: OSI Approved :: MIT License\nClassifier: License :: OSI Approved :: ISC License (ISCL)\n",
  );
  assert.equal(info.expression, null);
});

test("a body line that looks like a header is ignored", () => {
  const info = pyPackageInfo("Name: x\nVersion: 1\n\nLicense-Expression: GPL-3.0-only\n");
  assert.equal(info.expression, null);
});

test("a planted GPL package fails, and a missing licence fails", () => {
  const { results } = checkPackages(
    [
      { name: "gpl-thing", version: "1.0.0", expression: "GPL-3.0-only", note: "", kind: "js" },
      {
        name: "no-licence",
        version: "2.0.0",
        expression: null,
        note: "no licence field",
        kind: "js",
      },
      { name: "fine", version: "3.0.0", expression: "MIT", note: "", kind: "js" },
    ],
    { allowlist: cases.allowlist, exceptions: [] },
  );
  const byKey = new Map(results.map((r) => [r.key, r]));
  assert.equal(byKey.get("gpl-thing@1.0.0")?.ok, false);
  assert.equal(byKey.get("no-licence@2.0.0")?.why, "no licence field");
  assert.equal(byKey.get("fine@3.0.0")?.ok, true);
});

test("an exception that matches package and licence applies, and says why", () => {
  const { results, problems } = checkPackages(
    [{ name: "left-pad", version: "1.0.0", expression: "GPL-3.0-only", note: "", kind: "js" }],
    {
      allowlist: cases.allowlist,
      exceptions: [
        {
          package: "left-pad@1.0.0",
          license: "GPL-3.0-only",
          reason: "test-only tool, not shipped",
        },
      ],
    },
  );
  assert.deepEqual(problems, []);
  assert.equal(results[0]?.ok, true);
  assert.equal(results[0]?.excepted, "test-only tool, not shipped");
});

test("an exception without a reason is a config problem and does not apply", () => {
  const config = {
    allowlist: cases.allowlist,
    exceptions: [{ package: "left-pad@1.0.0", license: "GPL-3.0-only", reason: "" }],
  };
  assert.match(configProblems(config).join("\n"), /reason is missing/);
  const { results } = checkPackages(
    [{ name: "left-pad", version: "1.0.0", expression: "GPL-3.0-only", note: "", kind: "js" }],
    config,
  );
  assert.equal(results[0]?.ok, false);
  assert.equal(results[0]?.excepted, null);
});

test("an exception stops applying when the licence text changes", () => {
  const { results } = checkPackages(
    [{ name: "left-pad", version: "1.0.0", expression: "AGPL-3.0-only", note: "", kind: "js" }],
    {
      allowlist: cases.allowlist,
      exceptions: [{ package: "left-pad@1.0.0", license: "GPL-3.0-only", reason: "was GPL" }],
    },
  );
  assert.equal(results[0]?.ok, false);
});

test("an exception that matches no installed package is reported", () => {
  const { problems } = checkPackages([], {
    allowlist: cases.allowlist,
    exceptions: [{ package: "gone@1.0.0", license: "MIT", reason: "old" }],
  });
  assert.match(problems.join("\n"), /matches no installed package/);
});

test("copies of one package that disagree on the licence fail", () => {
  const { results } = checkPackages(
    [
      { name: "twice", version: "1.0.0", expression: "MIT", note: "", kind: "js" },
      { name: "twice", version: "1.0.0", expression: "GPL-3.0-only", note: "", kind: "js" },
    ],
    { allowlist: cases.allowlist, exceptions: [] },
  );
  assert.equal(results.length, 1);
  assert.equal(results[0]?.ok, false);
});

test("an allowlist entry that is not an SPDX id is a config problem", () => {
  assert.match(configProblems({ allowlist: ["MIT-typo"], exceptions: [] }).join("\n"), /MIT-typo/);
});

test("counts are per licence text, most frequent first", () => {
  const result = (expression: string | null) => ({
    key: "x@1",
    name: "x",
    version: "1",
    expression,
    ok: true,
    why: "",
    excepted: null,
  });
  assert.deepEqual(summariseCounts([result("MIT"), result("ISC"), result("MIT"), result(null)]), [
    ["MIT", 2],
    ["(none)", 1],
    ["ISC", 1],
  ]);
});

test("scanRepo reads the pnpm store, scoped packages and the venv metadata", () => {
  const root = mkdtempSync(join(tmpdir(), "snugboard-licenses-"));
  try {
    const write = (path: string, text: string) => {
      mkdirSync(join(root, path, ".."), { recursive: true });
      writeFileSync(join(root, path), text);
    };
    write("scripts/licenses.json", JSON.stringify({ allowlist: cases.allowlist, exceptions: [] }));
    write(
      "node_modules/.pnpm/a@1.0.0/node_modules/a/package.json",
      JSON.stringify({ name: "a", version: "1.0.0", license: "MIT" }),
    );
    write(
      "node_modules/.pnpm/a@1.0.0/node_modules/@scope/b/package.json",
      JSON.stringify({ name: "@scope/b", version: "2.0.0", licenses: [{ type: "ISC" }] }),
    );
    write(
      "node_modules/.pnpm/c@1.0.0/node_modules/@playwright/test/package.json",
      JSON.stringify({ name: "@playwright/test", version: "1.0.0", license: "Apache-2.0" }),
    );
    write(
      "node_modules/.pnpm/c@1.0.0/node_modules/c/package.json",
      JSON.stringify({ name: "c", version: "1.0.0", license: "GPL-3.0-only" }),
    );
    write(
      ".venv/lib/python3.14/site-packages/pkg-1.0.dist-info/METADATA",
      "Name: pkg\nVersion: 1.0\nLicense-Expression: MIT\n\n",
    );

    const scan = scanRepo(root);
    assert.equal(scan.js.length, 4);
    assert.equal(scan.py.length, 1);
    assert.deepEqual(
      scan.playwright.map((r) => r.key),
      ["@playwright/test@1.0.0"],
    );
    assert.deepEqual(
      scan.results.filter((r) => !r.ok).map((r) => r.key),
      ["c@1.0.0"],
    );
    assert.deepEqual(scan.problems, []);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("a package with no licence in its metadata needs an exception that says so", () => {
  const infos = [
    { name: "bare", version: "1.0.0", expression: null, note: "no licence", kind: "py" as const },
  ];
  const withException = {
    allowlist: cases.allowlist,
    exceptions: [
      { package: "bare@1.0.0", license: NONE_DECLARED, reason: "MIT text read from it" },
    ],
  };
  assert.equal(checkPackages(infos, withException).results[0]?.ok, true);
  const wrongText = {
    allowlist: cases.allowlist,
    exceptions: [{ package: "bare@1.0.0", license: "MIT", reason: "x" }],
  };
  assert.equal(checkPackages(infos, wrongText).results[0]?.ok, false);
});

test("an excepted dev-only package that is in the bundle inputs or the licence file fails", () => {
  const exceptions = [{ package: "axe-core@4.14.1" }, { package: "@axe-core/playwright@4.14.1" }];
  assert.deepEqual(
    shippedProblems(["/frontend/src/index.ts", "/node_modules/lit/index.js"], "lit\n", exceptions),
    [],
  );
  assert.match(
    shippedProblems(["/node_modules/axe-core/axe.js"], "", exceptions).join("\n"),
    /axe-core@4\.14\.1 .* in the bundle inputs/,
  );
  assert.match(
    shippedProblems([], "axe-core 4.14.1 MPL", exceptions).join("\n"),
    /named in the bundle licence file/,
  );
});
