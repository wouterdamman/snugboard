import assert from "node:assert/strict";
import { test } from "node:test";
import { acceptsGzip, CSP, DEFAULT_PORT, portFrom } from "../../../scripts/serve.mjs";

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
  assert.match(CSP, /font-src 'self'(;|$)/);
  assert.doesNotMatch(CSP, /https?:|\*/);
});

test("only a chunk file of the exact shape is served from the working tree", async () => {
  const { CHUNK } = await import("../../../scripts/serve.mjs");
  assert.ok(CHUNK.test("/chunk-4AOXHT7C.js"));
  assert.ok(CHUNK.test("/font-4AOXHT7C.woff2"));
  for (const bad of [
    "/chunk-4aoxht7c.js",
    "/chunk-4AOXHT7.js",
    "/font-4AOXHT7C.js",
    "/chunk-4AOXHT7C.woff2",
    "/fonts/legible.woff2",
    "/chunk-4AOXHT7C.js.map",
    "/chunk-../package.json",
    "/chunk-4AOXHT7C.jsx",
    "//chunk-4AOXHT7C.js",
    "/x/chunk-4AOXHT7C.js",
  ]) {
    assert.equal(CHUNK.test(bad), false, bad);
  }
});

test("only the chunks that the last build of the panel lists are served for the test page", async () => {
  const { mkdtempSync, mkdirSync, rmSync, writeFileSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const { panelChunks } = await import("../../../scripts/serve.mjs");
  const base = mkdtempSync(join(tmpdir(), "sb-serve-"));
  try {
    // No list yet: no chunks.
    assert.deepEqual([...(await panelChunks(`${base}/`))], []);
    mkdirSync(join(base, "dist"));
    const outputs = Object.fromEntries(
      ["snugboard-panel.js", "chunk-AAAAAAAA.js", "chunk-AAAAAAAA.js.LEGAL.txt"].map((n) => [
        `x/${n}`,
        {},
      ]),
    );
    writeFileSync(join(base, "dist/panel-meta.json"), JSON.stringify({ outputs }));
    assert.deepEqual([...(await panelChunks(`${base}/`))], ["chunk-AAAAAAAA.js"]);
    // A list that is not ours is treated as no list.
    writeFileSync(join(base, "dist/panel-meta.json"), "{not json");
    assert.deepEqual([...(await panelChunks(`${base}/`))], []);
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
});

test("a file goes out compressed only to who asks for it", () => {
  for (const yes of ["gzip", "gzip, deflate, br, zstd", "br,GZIP"])
    assert.ok(acceptsGzip(yes), yes);
  for (const no of [undefined, "", "identity", "gzip;q=0", "x-gzip-not"])
    assert.ok(!acceptsGzip(no), no);
});
