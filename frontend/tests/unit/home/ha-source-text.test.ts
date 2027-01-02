// A net over the source text for the rules of threat model T10. The behaviour is proven in
// ha-source.test.ts; this only catches a careless edit: it looks at words, not at what code does,
// so code that wants to get around it can. A poisoned dependency is not stopped by anything here.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { ALLOWED_WS_TYPES } from "../../../src/home/ha/socket.ts";

const SRC = fileURLToPath(new URL("../../../src", import.meta.url));

function filesIn(dir: string): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) found.push(...filesIn(path));
    else if (entry.name.endsWith(".ts")) found.push(path);
  }
  return found;
}

const files = filesIn(SRC).map((path) => ({
  name: path.slice(SRC.length + 1),
  text: readFileSync(path, "utf8"),
}));

/** The text without comments, so that a comment about the rule is not a use of it. */
const code = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

test("the source files exist, so the scan below looks at something", () => {
  assert.ok(files.length > 20);
  assert.ok(files.some((file) => file.name === "home/ha/socket.ts"));
});

test("only the wrapper calls callWS, and only the source calls callService", () => {
  for (const file of files) {
    const text = code(file.text);
    const allowedWs = ["home/ha/socket.ts", "types.ts"].includes(file.name);
    assert.ok(allowedWs || !/\bcallWS\b/.test(text), `${file.name} uses callWS`);
    const allowedService = ["home/ha/source.ts", "types.ts"].includes(file.name);
    assert.ok(allowedService || !/\bcallService\b/.test(text), `${file.name} uses callService`);
    assert.ok(
      !/\bsendWS\b|\bsendMessage(Promise)?\b|\bsubscribeMessage\b|\bsubscribeEvents\b/.test(text),
      `${file.name} sends a message of its own`,
    );
  }
});

/**
 * The one use of browser storage: the screen choice of this device (contract 1.8, section 1) and the
 * last look of a person (decision 0039), in one file, with the key written out. Exactly these calls
 * are taken out before the scan, so any other use in that file, or the same call in another file, is
 * still found.
 */
const KEPT =
  /\blocalStorage\.(?:(?:getItem|setItem)\("snugboard\.(?:screen|look)"|removeItem\("snugboard\.look")(?=[,)])/g;
/** And which lists of Home a person folded on this device (contract 3.2), in a file that is fetched with them. */
const FOLDS = /\blocalStorage\.(?:getItem|setItem)\("snugboard\.folds"(?=[,)])/g;
/** And when a tablet on the wall goes to rest (contract 3.3e). The second file only looks whether it is on. */
const REST = /\blocalStorage\.(?:getItem|setItem)\("snugboard\.rest"(?=[,)])/g;
const HEAR_REST = /\blocalStorage\.getItem\("snugboard\.rest"(?=\))/g;
const withoutKept = (name: string, text: string) =>
  name === "layout/device-store.ts"
    ? text.replace(KEPT, "")
    : name === "modules/kept-folds.ts"
      ? text.replace(FOLDS, "")
      : name === "modules/kept-rest.ts"
        ? text.replace(REST, "")
        : name === "app/hear-rest.ts"
          ? text.replace(HEAR_REST, "")
          : text;

test("the exception for browser storage is four files, each with its own keys and calls", () => {
  const store = "layout/device-store.ts";
  const left = (name: string, text: string) => /\blocalStorage\b/.test(withoutKept(name, text));
  for (const key of ["screen", "look"]) {
    assert.equal(left(store, `localStorage.getItem("snugboard.${key}")`), false);
    assert.equal(left(store, `localStorage.setItem("snugboard.${key}", choice)`), false);
    assert.equal(left("panel.ts", `localStorage.getItem("snugboard.${key}")`), true);
    assert.equal(left(store, `localStorage.getItem("snugboard.${key}" + x)`), true);
  }
  assert.equal(left(store, 'localStorage.removeItem("snugboard.look")'), false);
  assert.equal(left(store, 'localStorage.removeItem("snugboard.screen")'), true);
  assert.equal(left(store, 'localStorage.getItem("snugboard.looks")'), true);
  assert.equal(left(store, 'localStorage.getItem("hassTokens")'), true);
  assert.equal(left(store, "localStorage.getItem(key)"), true);
  assert.equal(left(store, "localStorage.clear()"), true);
  assert.equal(left(store, "const s = localStorage;"), true);
  const folds = "modules/kept-folds.ts";
  assert.equal(left(folds, 'localStorage.getItem("snugboard.folds")'), false);
  assert.equal(left(folds, 'localStorage.setItem("snugboard.folds", choice)'), false);
  for (const other of [
    'localStorage.removeItem("snugboard.folds")',
    'localStorage.getItem("snugboard.look")',
    "localStorage.getItem(key)",
  ])
    assert.equal(left(folds, other), true, other);
  assert.equal(left(store, 'localStorage.getItem("snugboard.folds")'), true);
  const get = 'localStorage.getItem("snugboard.rest")';
  const set = 'localStorage.setItem("snugboard.rest", text)';
  assert.deepEqual(
    [left("modules/kept-rest.ts", get), left("modules/kept-rest.ts", set)],
    [false, false],
  );
  assert.deepEqual([left("app/hear-rest.ts", get), left("app/hear-rest.ts", set)], [false, true]);
  assert.equal(left(folds, get), true);
  assert.equal(left("modules/kept-rest.ts", 'localStorage.getItem("snugboard.look")'), true);
});

test("no file reads the login or the token storage, or names a token command", () => {
  const patterns: [RegExp, string][] = [
    [/\.auth\b/, ".auth"],
    [/\bhass\??\.connection\b/, "hass.connection"],
    [/\baccess_token\b|\brefresh_token\b|\baccessToken\b|\brefreshToken\b/, "a token name"],
    [/\bhassTokens\b/, "hassTokens"],
    [/\blocalStorage\b|\bsessionStorage\b/, "browser storage"],
    [/long_lived_access_token/, "the token command"],
    [/\bcallApi(Raw)?\b/, "an API call of hass"],
  ];
  for (const file of files) {
    const text = withoutKept(file.name, code(file.text));
    for (const [pattern, what] of patterns) {
      assert.ok(!pattern.test(text), `${file.name} mentions ${what}`);
    }
  }
});

test("the one request outside the socket is GET /api/ for the time, made by the source", () => {
  for (const file of files) {
    const text = code(file.text);
    if (!/\bfetchWithAuth\b/.test(text)) continue;
    // The type of `hass` names it; the source calls it, with this path and nothing else.
    assert.ok(
      ["types.ts", "home/ha/source.ts"].includes(file.name),
      `${file.name} uses fetchWithAuth`,
    );
    if (file.name === "home/ha/source.ts") {
      const calls = [...text.matchAll(/\bfetchWithAuth\(([^)]*)\)/g)];
      assert.equal(calls.length, 1, "one call");
      assert.match(calls[0]?.[1] ?? "", /^"\/api\/",/, "the path is /api/");
    }
  }
});

test("every message type in the source is on the allow list", () => {
  const allowed: readonly string[] = ALLOWED_WS_TYPES;
  const found = new Set<string>();
  for (const file of files.filter((f) => f.name.startsWith("home/ha/"))) {
    for (const match of code(file.text).matchAll(/\btype:\s*"([^"]+)"/g))
      found.add(match[1] as string);
    for (const match of code(file.text).matchAll(/"([a-z_]+\/[a-z_/]+)"/g))
      found.add(match[1] as string);
  }
  assert.ok(found.has("ping") && found.has("history/history_during_period"));
  for (const type of found) assert.ok(allowed.includes(type), `${type} is not on the allow list`);
});
