// pnpm demo:pr <number>: opens the demo house that CI built for a pull request, on 127.0.0.1.
// It downloads the artifact with the GitHub login of `gh`, checks it, and serves it from memory
// with the strict policy of serve.mjs. Nothing is built, installed or hosted.
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ARTIFACT, parseNumber, pickRun, readDemo } from "./demo-pr-lib.mjs";
import { portFrom, startServer } from "./serve.mjs";

const REPO = "wouterdamman/snugboard";

function gh(args) {
  const result = spawnSync("gh", args, { encoding: "utf8", maxBuffer: 32 * 1024 * 1024 });
  if (result.error) throw new Error("the GitHub command line tool (gh) is not installed");
  if (result.status !== 0) throw new Error(`gh ${args[0]} ${args[1]}: ${result.stderr.trim()}`);
  return result.stdout;
}

try {
  const number = parseNumber(process.argv[2]);
  const port = portFrom(process.env);
  const pr = JSON.parse(
    gh(["pr", "view", String(number), "--repo", REPO, "--json", "isCrossRepository,headRefOid"]),
  );
  const runs = JSON.parse(
    gh(["api", `repos/${REPO}/actions/workflows/browser.yml/runs?head_sha=${pr.headRefOid}`]),
  ).workflow_runs;
  const run = pickRun(pr, runs, REPO);
  const dir = mkdtempSync(join(tmpdir(), "snugboard-demo-"));
  let demo;
  try {
    gh(["run", "download", String(run), "--repo", REPO, "--name", ARTIFACT, "--dir", dir]);
    demo = readDemo(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  const server = startServer(port, demo);
  server.on("error", (error) => {
    console.error(
      `demo:pr: ${error.message}. Choose another port: PORT=5000 pnpm demo:pr ${number}`,
    );
    process.exit(1);
  });
  server.on("listening", () => {
    console.log(`Demo house of pull request ${number}, commit ${pr.headRefOid.slice(0, 7)}:`);
    console.log(`http://127.0.0.1:${port}/demo.html`);
    console.log("Stop with Ctrl+C.");
  });
} catch (error) {
  console.error(`demo:pr: ${error.message}`);
  process.exit(1);
}
