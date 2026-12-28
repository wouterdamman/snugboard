#!/usr/bin/env node
// Secret scan with gitleaks (pinned, see scripts/tools.json). Two scans, both with .gitleaks.toml:
//   - working tree: the files git knows (tracked and untracked, not ignored)
//   - history: every commit reachable from any ref (gitleaks git)
// Usage: node scripts/scan-secrets.mjs [--root <dir>]
// Exit 0: clean. Exit 1: at least one finding. Exit 2: the scanner or the setup failed.
// Output is file, line and rule id only. The matched text is never printed (gitleaks --redact).
import { spawnSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { repoFiles } from "./test-layout.mjs";
import { toolPath } from "./tool-path.mjs";

const defaultRoot = fileURLToPath(new URL("..", import.meta.url));
const MAX_BUFFER = 64 * 1024 * 1024;

/**
 * Scans the repository at `root`. Returns { files, findings } where each finding is
 * { scope, rule, file, line, commit? }. Throws when gitleaks fails for a reason other than findings.
 */
export async function scanRepo(root) {
  const config = join(root, ".gitleaks.toml");
  if (!existsSync(config)) throw new Error(`no .gitleaks.toml in ${root}`);
  // A .gitleaksignore (or a baseline) would let a finding be waved away by one line in a file.
  // The only exceptions are the two narrow [[allowlists]] of .gitleaks.toml, which are reviewed.
  const ignoreFiles = repoFiles(root).filter((name) => /(^|\/)\.gitleaksignore$/.test(name));
  if (ignoreFiles.length > 0) {
    throw new Error(
      `${ignoreFiles.join(", ")}: a .gitleaksignore is not allowed, use a narrow allowlist in .gitleaks.toml`,
    );
  }
  const gitleaks = await toolPath("gitleaks");
  const work = mkdtempSync(join(tmpdir(), "snugboard-secrets-"));
  try {
    // gitleaks dir takes one folder and no file list: copy the files git knows into a temp folder.
    // Symlinks and other non-regular files are not copied, so nothing outside the repo is read.
    const tree = join(work, "tree");
    const names = repoFiles(root);
    for (const name of names) {
      const source = join(root, name);
      if (!lstatSync(source).isFile()) continue;
      const target = join(tree, name);
      mkdirSync(dirname(target), { recursive: true });
      copyFileSync(source, target);
    }
    // --ignore-gitleaks-allow: a "gitleaks:allow" comment in a file does not hide a finding.
    // --gitleaks-ignore-path points at an empty folder, so no .gitleaksignore is ever read.
    const emptyIgnore = join(work, "no-ignore-file");
    mkdirSync(emptyIgnore);
    const shared = [
      "--config",
      config,
      "--redact",
      "--no-banner",
      "--log-level",
      "error",
      "--ignore-gitleaks-allow",
      "--gitleaks-ignore-path",
      emptyIgnore,
    ];

    const treeFindings = runGitleaks(
      gitleaks,
      "working tree",
      ["dir", tree, ...shared],
      join(work, "tree.json"),
    ).map((f) => ({ ...f, file: relative(tree, f.file) }));

    const historyFindings = runGitleaks(
      gitleaks,
      "history",
      ["git", root, "--log-opts=--all", ...shared],
      join(work, "history.json"),
    );

    return {
      files: names.length,
      findings: [...treeFindings, ...historyFindings],
    };
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

function runGitleaks(gitleaks, scope, args, reportPath) {
  const result = spawnSync(
    gitleaks,
    [...args, "--report-format", "json", "--report-path", reportPath],
    { encoding: "utf8", maxBuffer: MAX_BUFFER },
  );
  // 0: clean, 1: findings (gitleaks' default exit code). Anything else is a failure.
  if (result.error || (result.status !== 0 && result.status !== 1)) {
    throw new Error(`gitleaks failed in the ${scope} scan (exit ${result.status ?? "none"})`);
  }
  if (result.status === 0) return [];
  const report = JSON.parse(readFileSync(reportPath, "utf8"));
  if (!Array.isArray(report) || report.length === 0) {
    throw new Error(`gitleaks reported findings in the ${scope} scan but the report is empty`);
  }
  return report.map((f) => ({
    scope,
    rule: String(f.RuleID),
    file: String(f.File),
    line: Number(f.StartLine),
    ...(f.Commit ? { commit: String(f.Commit).slice(0, 12) } : {}),
  }));
}

export function formatFinding(finding) {
  const where = finding.commit ? `history, commit ${finding.commit}` : "working tree";
  return `secret-scan: ${finding.rule} ${finding.file}:${finding.line} (${where})`;
}

async function main(argv) {
  const flag = argv.indexOf("--root");
  const root = flag === -1 ? defaultRoot : resolve(argv[flag + 1] ?? "");
  try {
    const { files, findings } = await scanRepo(root);
    for (const finding of findings) console.log(formatFinding(finding));
    if (findings.length > 0) {
      console.error(
        `secret-scan: ${findings.length} finding(s); see the file, line and rule above`,
      );
      process.exit(1);
    }
    console.log(`secret-scan: ok (${files} files in the working tree, and the git history)`);
  } catch (error) {
    console.error(`secret-scan: ${error.message}`);
    process.exit(2);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  await main(process.argv);
}
