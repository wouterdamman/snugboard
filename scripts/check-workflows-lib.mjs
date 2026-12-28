// Checks GitHub Actions workflow files for the rules in our way of working. No YAML parser: the
// files are simple, so this reads them line by line. A net for mistakes in our own workflows,
// not a full YAML reader: an unusual layout (flow style for jobs, anchors, multi-line
// expressions) can hide a problem, so keep the workflows in the plain style they use now.

const PIN = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_./-]+)?@[0-9a-f]{40}$/;
const VERSION_COMMENT = /^#\s*v\d+(?:\.\d+)*(?![\w.])/;
const WRITE_REASON = /#\s*write:\s*\S/;
const UPLOAD_REASON = /#[^\n]*#\s*upload:\s*\S|^#\s*upload:\s*\S/;
const UPLOAD_ACTION = /^actions\/upload-artifact@/;
const MAX_RETENTION_DAYS = 7;
const WRITE_VALUE = /:\s*write(?:-all)?\b/;

// Publishing steps: we publish nothing from CI. Cache writes are allowed on purpose.
const PUBLISH = [
  ["gh release", /\bgh\s+release\b/],
  ["npm publish", /\bnpm\s+publish\b/],
  ["pnpm publish", /\bpnpm\s+publish\b/],
  ["twine", /\btwine\b/],
  ["docker push", /\bdocker\s+push\b/],
  ["docker login", /\bdocker\s+login\b/],
  ["actions/upload-pages-artifact", /actions\/upload-pages-artifact\b/],
  ["actions/deploy-pages", /actions\/deploy-pages\b/],
  ["softprops/action-gh-release", /softprops\/action-gh-release\b/],
];

// Event fields that anyone can write to (titles, bodies, branch names, commit messages).
const ATTACKER_TEXT = [
  /\bgithub\.event\.pull_request\.(?:title|body|head\.ref)\b/,
  /\bgithub\.head_ref\b/,
  /\bgithub\.event\.comment\.body\b/,
  /\bgithub\.event\.issue\.(?:title|body)\b/,
  /\bgithub\.event\.review\.body\b/,
  /\bgithub\.event\.commits(?:\[[^\]]*\]|\.\*|\.\d+)\.message\b/,
  /\bgithub\.event\.head_commit\.message\b/,
];

/** Splits a line into its code and its trailing YAML comment. A '#' starts a comment at the start of a line or after a space. */
export function splitComment(line) {
  const m = /(^|\s)#/.exec(line);
  if (!m) return { code: line, comment: "" };
  const at = m.index + m[1].length;
  return { code: line.slice(0, at), comment: line.slice(at) };
}

const indentOf = (text) => text.search(/\S/);

/**
 * Checks one workflow file. Returns problems as { file, line, rule, message }.
 * Rules: pin, pull-request-target, top-permissions, write-permission, secrets, publish,
 * timeout, run-expression, runs-on.
 */
export function checkWorkflow(file, text) {
  const problems = [];
  const add = (line, rule, message) => problems.push({ file, line, rule, message });
  const lines = text.split("\n");

  let topKey = null; // the column-0 key the current line belongs to
  let hasTopPermissions = false;
  let jobsIndent = null; // indent of the job ids under jobs:
  let job = null; // { id, line, bodyIndent, hasTimeout }
  const jobs = [];
  let perm = null; // { indent, scope: "top" | "job" } while inside a permissions block
  let run = null; // { itemIndent } while inside a run: | block

  for (let i = 0; i < lines.length; i++) {
    const n = i + 1;
    const raw = lines[i];
    if (/pull_request_target/.test(raw))
      add(n, "pull-request-target", "pull_request_target is not allowed");

    const { code, comment } = splitComment(raw);
    if (code.trim() === "") {
      // A blank line or a full-line comment: inside a run block it is still shell text.
      if (run) checkRunExpressions(raw, n);
      continue;
    }
    const indent = indentOf(code);
    const body = code.trim();

    // A run block ends at the first line that is not more indented than its item. Its lines are
    // shell text: they get the expression check here and the publish check below.
    if (run) {
      if (indent > run.itemIndent) checkRunExpressions(raw, n);
      else run = null;
    }

    if (perm && indent <= perm.indent) perm = null;

    if (indent === 0) {
      const key = /^([A-Za-z_][\w-]*):/.exec(code);
      topKey = key ? key[1] : null;
      if (topKey === "permissions") hasTopPermissions = true;
      jobsIndent = null;
      job = null;
    }

    if (topKey === "jobs" && indent > 0) {
      if (jobsIndent === null) jobsIndent = indent;
      const id = /^([\w-]+):\s*$/.exec(body);
      if (indent === jobsIndent && id) {
        job = {
          id: id[1],
          line: n,
          bodyIndent: null,
          hasTimeout: false,
          runsOn: null,
          runsOnLine: n,
        };
        jobs.push(job);
      } else if (job && job.bodyIndent === null && indent > jobsIndent) {
        job.bodyIndent = indent;
      }
      if (job && indent === job.bodyIndent && /^timeout-minutes\s*:/.test(body))
        job.hasTimeout = true;
      const runsOn = /^runs-on\s*:(.*)$/.exec(body);
      if (job && indent === job.bodyIndent && runsOn) {
        job.runsOn = runsOn[1].trim();
        job.runsOnLine = n;
      }
    }

    const permKey = /^(?:-\s+)?permissions\s*:/.exec(body);
    if (permKey) {
      const scope = indent === 0 ? "top" : "job";
      perm = { indent, scope };
    }
    if (perm && WRITE_VALUE.test(code)) {
      if (perm.scope === "top")
        add(
          n,
          "write-permission",
          "write at top-level permissions: set read and grant write per job",
        );
      else if (!WRITE_REASON.test(comment))
        add(
          n,
          "write-permission",
          "job-level write needs a `# write: <reason>` comment on the same line",
        );
    }

    if (/\$\{\{[^}]*\bsecrets\./.test(code))
      add(n, "secrets", "secrets expression: we need no secrets in workflows");
    if (/^(?:-\s+)?secrets\s*:/.test(body))
      add(n, "secrets", "secrets key: we need no secrets in workflows");

    const uses = /^(?:-\s+)?uses\s*:\s*(.*)$/.exec(body);
    if (uses) {
      const value = uses[1].trim().replace(/^["']|["']$/g, "");
      if (!PIN.test(value))
        add(n, "pin", `uses: ${value} must be owner/repo@<40 hex chars> (no ./ local actions)`);
      else if (!VERSION_COMMENT.test(comment.trim()))
        add(n, "pin", `uses: ${value} needs a \`# v<version>\` comment on the same line`);
      if (UPLOAD_ACTION.test(value)) checkUpload(i, indent, comment);
    }

    for (const [label, pattern] of PUBLISH)
      if (pattern.test(code))
        add(n, "publish", `publishing step (${label}): we publish nothing from CI`);

    const runLine = /^(-\s+)?run\s*:(.*)$/.exec(body);
    if (runLine) {
      const value = runLine[2].trim();
      const itemIndent = indent;
      checkRunExpressions(raw, n);
      if (/^[|>][-+0-9]*$/.test(value)) run = { itemIndent };
    }
  }

  // Every job needs a timeout.
  for (const j of jobs)
    if (!j.hasTimeout) add(j.line, "timeout", `job ${j.id} has no timeout-minutes`);

  // Only GitHub's own Linux runners with a version: never self-hosted, a label list, an
  // expression or "latest" (T38).
  for (const j of jobs) {
    const value = j.runsOn === null ? null : j.runsOn.replace(/\s+#.*$/, "");
    if (value === null || !/^ubuntu-\d{2}\.\d{2}$/.test(value))
      add(
        j.runsOnLine,
        "runs-on",
        `job ${j.id}: runs-on must be exactly ubuntu-<version> (for example ubuntu-24.04), never self-hosted, a label list or an expression`,
      );
  }

  if (!hasTopPermissions)
    add(1, "top-permissions", "no top-level permissions: key (set contents: read at the top)");

  // The one allowed upload (the demo house, inside this repository): it needs a reason on the
  // same line (`# v7.0.2 # upload: <reason>`) and `retention-days` of at most 7 in the step.
  function checkUpload(at, indent, comment) {
    const n = at + 1;
    if (!UPLOAD_REASON.test(comment.trim()))
      add(
        n,
        "publish",
        "actions/upload-artifact needs a `# upload: <reason>` comment on the same line",
      );
    const itemIndent = /^\s*-\s/.test(lines[at]) ? indent : indent - 2;
    let days = null;
    for (let j = at + 1; j < lines.length; j++) {
      const { code } = splitComment(lines[j]);
      if (code.trim() === "") continue;
      if (indentOf(code) <= itemIndent) break;
      const m = /^\s*retention-days\s*:\s*['"]?(\d+)['"]?\s*$/.exec(code);
      if (m) days = Number(m[1]);
    }
    if (days === null || days > MAX_RETENTION_DAYS)
      add(
        n,
        "publish",
        `actions/upload-artifact needs retention-days of at most ${MAX_RETENTION_DAYS} in its with: block`,
      );
  }

  function checkRunExpressions(raw, n) {
    for (const m of raw.matchAll(/\$\{\{([\s\S]*?)\}\}/g)) {
      const expr = m[1].trim();
      if (ATTACKER_TEXT.some((p) => p.test(expr)))
        add(
          n,
          "run-expression",
          `${expr} in a run block: pass it through env and read the shell variable`,
        );
    }
  }

  return problems;
}
