#!/usr/bin/env node
// Private data without the word list (T45). Looks for private IP addresses, MAC addresses,
// JWT-like tokens, coordinates and e-mail addresses in:
//   1. the tracked tree (always),
//   2. the commits a pull request adds: added lines and commit messages of BASE_SHA..HEAD_SHA
//      (only when BASE_SHA is set and a real commit),
//   3. the pull request title and body (PR_TITLE and PR_BODY from the environment).
// It never prints the matched text, only file, line and rule. The exceptions are in
// scripts/private-patterns.json, by exact file and exact line text, each with a reason.
// Usage: node scripts/scan-private-patterns.mjs [--root <dir>] [--tree-only]
// Exit 0 clean, 1 findings, 2 setup failed.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { exceptionProblems, findInText } from "./private-patterns-lib.mjs";

const defaultRoot = fileURLToPath(new URL("..", import.meta.url));
const ZERO = /^0+$/;
// Never read: the sponsor's private folder (also not tracked), and files that are data, not text.
const SKIP = [
  /^docs\/private\//,
  /\.(png|jpg|jpeg|gif|webp|ico|woff2?|zip|pdf)$/i,
  /(^|\/)(pnpm-lock\.yaml|uv\.lock)$/,
];

function git(root, args) {
  return execFileSync("git", args, { cwd: root, encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });
}

function loadExceptions(root) {
  const file = join(root, "scripts/private-patterns.json");
  if (!existsSync(file)) return { list: [], problems: [] };
  const list = JSON.parse(readFileSync(file, "utf8")).exceptions ?? [];
  return { list, problems: exceptionProblems(list) };
}

const exceptedFor = (list, file) =>
  new Set(list.filter((e) => e.file === file).map((e) => e.line.trim()));

/** @returns {{where: string, rule: string}[]} */
export function scanTree(root, list) {
  const out = [];
  for (const file of git(root, ["ls-files", "-z"]).split("\0").filter(Boolean)) {
    if (SKIP.some((re) => re.test(file))) continue;
    const full = join(root, file);
    if (!existsSync(full)) continue;
    const buf = readFileSync(full);
    if (buf.includes(0)) continue; // binary
    for (const f of findInText(buf.toString("utf8"), exceptedFor(list, file))) {
      out.push({ where: `${file}:${f.line}`, rule: f.rule });
    }
  }
  return out;
}

/** Added lines (file and new line number) and commit messages of base..head. */
export function scanRange(root, base, head, list) {
  const out = [];
  const messages = git(root, ["log", "--format=%H%x1f%B%x1e", `${base}..${head}`]);
  for (const record of messages.split("\x1e")) {
    const [sha, body] = record.trim().split("\x1f");
    if (!sha || body === undefined) continue;
    for (const f of findInText(body)) {
      out.push({ where: `commit ${sha.slice(0, 10)} message:${f.line}`, rule: f.rule });
    }
  }
  const diff = git(root, [
    "diff",
    "--unified=0",
    "--no-color",
    "--no-ext-diff",
    `${base}...${head}`,
  ]);
  let file = null;
  let line = 0;
  for (const text of diff.split("\n")) {
    if (text.startsWith("+++ ")) {
      file = text.startsWith("+++ b/") ? text.slice(6) : null;
    } else if (text.startsWith("@@")) {
      const m = /\+(\d+)/.exec(text);
      line = m ? Number(m[1]) : 0;
    } else if (text.startsWith("+") && file) {
      if (!SKIP.some((re) => re.test(file))) {
        for (const f of findInText(text.slice(1), exceptedFor(list, file))) {
          out.push({ where: `${file}:${line} (added)`, rule: f.rule });
        }
      }
      line += 1;
    }
  }
  return out;
}

export function scanPullRequestText(title, body) {
  const out = [];
  for (const f of findInText(title ?? ""))
    out.push({ where: `pull request title:${f.line}`, rule: f.rule });
  for (const f of findInText(body ?? ""))
    out.push({ where: `pull request body:${f.line}`, rule: f.rule });
  return out;
}

function main(argv) {
  const flag = argv.indexOf("--root");
  const root = flag === -1 ? defaultRoot : resolve(argv[flag + 1] ?? "");
  const treeOnly = argv.includes("--tree-only");
  const { list, problems } = loadExceptions(root);
  for (const p of problems) console.log(`private-patterns: config: ${p}`);
  const findings = scanTree(root, list);
  let scopes = "the tracked tree";
  const base = process.env.BASE_SHA ?? "";
  if (!treeOnly && base !== "" && !ZERO.test(base)) {
    try {
      git(root, ["cat-file", "-e", `${base}^{commit}`]);
      findings.push(...scanRange(root, base, process.env.HEAD_SHA || "HEAD", list));
      scopes += ", the commits it adds";
    } catch {
      console.log("private-patterns: base commit not available, only the tree was scanned");
    }
  }
  // The title and body come from the event file the runner writes (GITHUB_EVENT_PATH), not from
  // env: a step's env is printed in the job log, and that would print the value. PR_TITLE and
  // PR_BODY stay as an override for tests only.
  let title = process.env.PR_TITLE;
  let prBody = process.env.PR_BODY;
  const eventPath = process.env.GITHUB_EVENT_PATH;
  if (title === undefined && prBody === undefined && eventPath && existsSync(eventPath)) {
    const pr = JSON.parse(readFileSync(eventPath, "utf8")).pull_request;
    if (pr) {
      title = pr.title ?? "";
      prBody = pr.body ?? "";
    }
  }
  if (!treeOnly && (title !== undefined || prBody !== undefined)) {
    findings.push(...scanPullRequestText(title, prBody));
    scopes += ", the pull request title and body";
  }
  for (const f of findings) console.log(`private-patterns: ${f.rule} ${f.where}`);
  if (findings.length > 0 || problems.length > 0) {
    console.error(
      `private-patterns: ${findings.length} finding(s); only file, line and rule are shown, never the value`,
    );
    process.exitCode = 1;
    return;
  }
  console.log(`private-patterns: ok (${scopes})`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    main(process.argv);
  } catch (error) {
    console.error(`private-patterns: ${error.message}`);
    process.exitCode = 2;
  }
}
