import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { parseNumber, pickRun, readDemo } from "../../../scripts/demo-pr-lib.mjs";
import { CSP, startServer } from "../../../scripts/serve.mjs";

const REPO = "owner/repo";
const pr = { isCrossRepository: false, headRefOid: "a".repeat(40) };
const run = {
  id: 7,
  head_sha: pr.headRefOid,
  event: "pull_request",
  conclusion: "success" as string | null,
  head_repository: { full_name: REPO },
};

test("only a plain pull request number is accepted", () => {
  assert.equal(parseNumber("63"), 63);
  for (const bad of [undefined, "", "0", "-1", "6 3", "--repo", "63/../1"]) {
    assert.throws(() => parseNumber(bad), /number of a pull request/);
  }
});

test("the green run of the newest commit is picked", () => {
  const red = { ...run, id: 6, conclusion: "failure" };
  assert.equal(pickRun(pr, [red, run], REPO), 7);
});

test("a fork, another commit, another event and a red run are refused", () => {
  assert.throws(() => pickRun({ ...pr, isCrossRepository: true }, [run], REPO), /fork/);
  const fork = { ...run, head_repository: { full_name: "stranger/repo" } };
  assert.throws(() => pickRun(pr, [fork], REPO), /no browser run/);
  assert.throws(() => pickRun(pr, [{ ...run, head_repository: null }], REPO), /no browser run/);
  assert.throws(() => pickRun(pr, [{ ...run, head_sha: "b".repeat(40) }], REPO), /no browser run/);
  assert.throws(() => pickRun(pr, [{ ...run, event: "push" }], REPO), /no browser run/);
  assert.throws(() => pickRun(pr, [{ ...run, conclusion: null }], REPO), /not green/);
});

test("the artifact holds the page, the entry and chunk files of the right name, all plain files", () => {
  const work = mkdtempSync(join(tmpdir(), "snugboard-test-"));
  const make = (name: string, fill: (dir: string) => void) => {
    const dir = join(work, name);
    mkdirSync(dir);
    fill(dir);
    return dir;
  };
  try {
    const good = make("good", (dir) => {
      writeFileSync(join(dir, "demo.html"), "<p>x</p>");
      writeFileSync(join(dir, "demo.js"), "1;");
    });
    assert.equal(readDemo(good).js.toString(), "1;");
    const extra = make("extra", (dir) => {
      for (const name of ["demo.html", "demo.js", "more.js"]) writeFileSync(join(dir, name), "x");
    });
    assert.throws(() => readDemo(extra), /exactly/);
    const chunked = make("chunked", (dir) => {
      for (const name of ["demo.html", "demo.js", "chunk-4AOXHT7C.js"]) {
        writeFileSync(join(dir, name), name);
      }
    });
    const read = readDemo(chunked);
    assert.deepEqual([...read.chunks.keys()], ["/chunk-4AOXHT7C.js"]);
    assert.equal(read.chunks.get("/chunk-4AOXHT7C.js")?.toString(), "chunk-4AOXHT7C.js");
    const oddChunk = make("odd-chunk", (dir) => {
      for (const name of ["demo.html", "demo.js", "chunk-short.js"])
        writeFileSync(join(dir, name), "x");
    });
    assert.throws(() => readDemo(oddChunk), /exactly/);
    const link = make("link", (dir) => {
      writeFileSync(join(dir, "demo.html"), "x");
      symlinkSync(join(good, "demo.js"), join(dir, "demo.js"));
    });
    assert.throws(() => readDemo(link), /not a plain file/);
    const empty = make("empty", (dir) => {
      writeFileSync(join(dir, "demo.html"), "x");
      writeFileSync(join(dir, "demo.js"), "");
    });
    assert.throws(() => readDemo(empty), /strange size/);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

test("the downloaded demo is served with the strict policy, and nothing else is reachable", async () => {
  const server = startServer(0, { html: Buffer.from("<p>pr</p>"), js: Buffer.from("1;") });
  try {
    await new Promise((resolve) => server.once("listening", resolve));
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const page = await fetch(`${base}/demo.html`);
    assert.equal(await page.text(), "<p>pr</p>");
    assert.equal(page.headers.get("content-security-policy"), CSP);
    assert.equal((await fetch(`${base}/demo.js`)).headers.get("content-security-policy"), CSP);
    for (const path of ["/", "/snugboard-panel.js", "/package.json"]) {
      const other = await fetch(base + path);
      assert.equal(other.status, 404, path);
      assert.equal(other.headers.get("content-security-policy"), CSP);
    }
  } finally {
    server.close();
  }
});
