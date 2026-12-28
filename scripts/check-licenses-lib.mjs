// Licence decisions for the dependency scan. Pure functions: no file access here.
// check-licenses.mjs reads the files and passes the text in.
//
// Rules: an SPDX expression passes when the allowlist covers it. OR passes when one side passes,
// AND needs both sides, WITH is not evaluated (it fails). An identifier that is not a known SPDX id
// is "unknown" and fails. A licence text that does not parse as an SPDX expression fails. Nothing is
// guessed from free text such as "BSD" or "Apache 2.0".

// SPDX identifiers the scan recognises. Being listed here does not allow a licence: only the
// allowlist in scripts/licenses.json does. Listing lets a known-but-forbidden licence be reported as
// "not on the allowlist" and anything else as "unknown".
export const KNOWN_SPDX = new Set([
  "0BSD",
  "AGPL-3.0-only",
  "AGPL-3.0-or-later",
  "Apache-1.1",
  "Apache-2.0",
  "Artistic-2.0",
  "BlueOak-1.0.0",
  "BSD-1-Clause",
  "BSD-2-Clause",
  "BSD-3-Clause",
  "BSD-4-Clause",
  "BSL-1.0",
  "CC-BY-3.0",
  "CC-BY-4.0",
  "CC-BY-SA-4.0",
  "CC0-1.0",
  "EPL-2.0",
  "EUPL-1.2",
  "GPL-2.0-only",
  "GPL-2.0-or-later",
  "GPL-3.0-only",
  "GPL-3.0-or-later",
  "ISC",
  "LGPL-2.1-only",
  "LGPL-2.1-or-later",
  "LGPL-3.0-only",
  "LGPL-3.0-or-later",
  "MIT",
  "MIT-0",
  "MPL-1.1",
  "MPL-2.0",
  "MPL-2.0-no-copyleft-exception",
  "OFL-1.1",
  "PSF-2.0",
  "Python-2.0",
  "Unlicense",
  "WTFPL",
  "Zlib",
]);

// Official trove classifiers whose SPDX id is exact. Classifiers without a version or with
// "or later" wording (BSD, Apache, GPL, AGPL) are left out on purpose: they stay unknown.
export const CLASSIFIER_SPDX = new Map([
  ["License :: OSI Approved :: MIT License", "MIT"],
  ["License :: OSI Approved :: MIT No Attribution License (MIT-0)", "MIT-0"],
  ["License :: OSI Approved :: ISC License (ISCL)", "ISC"],
  ["License :: OSI Approved :: Mozilla Public License 2.0 (MPL 2.0)", "MPL-2.0"],
  ["License :: OSI Approved :: Python Software Foundation License", "PSF-2.0"],
  ["License :: OSI Approved :: The Unlicense (Unlicense)", "Unlicense"],
  ["License :: CC0 1.0 Universal (CC0 1.0) Public Domain Dedication", "CC0-1.0"],
]);

const OPERATORS = new Set(["AND", "OR", "WITH"]);
const ID_RE = /^[A-Za-z0-9.+-]+$/;
const PACKAGE_RE = /^(?:@[^/@\s]+\/)?[^@/\s]+@[^@\s]+$/;

function tokenize(text) {
  return text.match(/\(|\)|[^\s()]+/g) ?? [];
}

// Recursive descent: OR is the loosest binding, then AND, then WITH.
function parseTokens(tokens) {
  let pos = 0;
  const peek = () => tokens[pos];
  const next = () => tokens[pos++];

  function primary() {
    const token = next();
    if (token === undefined) throw new Error("the expression ends early");
    if (token === "(") {
      const inner = orExpr();
      if (next() !== ")") throw new Error("a ( has no matching )");
      return inner;
    }
    if (token === ")" || OPERATORS.has(token) || !ID_RE.test(token)) {
      throw new Error(`unexpected "${token}"`);
    }
    return { type: "id", id: token };
  }

  function withExpr() {
    let node = primary();
    if (peek() === "WITH") {
      next();
      const exception = next();
      if (exception === undefined || OPERATORS.has(exception) || !ID_RE.test(exception)) {
        throw new Error("WITH must be followed by an exception id");
      }
      if (node.type !== "id") throw new Error("WITH must follow a licence id");
      node = { type: "with", id: node.id, exception };
    }
    return node;
  }

  function andExpr() {
    let node = withExpr();
    while (peek() === "AND") {
      next();
      node = { type: "and", left: node, right: withExpr() };
    }
    return node;
  }

  function orExpr() {
    let node = andExpr();
    while (peek() === "OR") {
      next();
      node = { type: "or", left: node, right: andExpr() };
    }
    return node;
  }

  if (tokens.length === 0) throw new Error("the expression is empty");
  const ast = orExpr();
  if (pos !== tokens.length) throw new Error(`unexpected "${tokens[pos]}"`);
  return ast;
}

/** Returns { ast } or { error }. */
export function parseExpression(text) {
  if (typeof text !== "string") return { error: "the licence is not a string" };
  try {
    return { ast: parseTokens(tokenize(text)) };
  } catch (error) {
    return { error: error.message };
  }
}

function decide(node, allowlist) {
  switch (node.type) {
    case "id":
      if (allowlist.includes(node.id)) return { ok: true, why: "" };
      if (KNOWN_SPDX.has(node.id)) return { ok: false, why: `${node.id} is not on the allowlist` };
      return { ok: false, why: `unknown licence "${node.id}"` };
    case "with":
      return { ok: false, why: `${node.id} WITH ${node.exception} is not evaluated` };
    case "and": {
      const left = decide(node.left, allowlist);
      return left.ok ? decide(node.right, allowlist) : left;
    }
    case "or": {
      const left = decide(node.left, allowlist);
      if (left.ok) return left;
      const right = decide(node.right, allowlist);
      return right.ok ? right : { ok: false, why: `${left.why}; ${right.why}` };
    }
    default:
      throw new Error(`unknown node ${node.type}`);
  }
}

/** Decides one licence text. Returns { ok, why }; why is "" when ok. */
export function checkExpression(text, allowlist) {
  if (text === null || text === undefined || String(text).trim() === "") {
    return { ok: false, why: "no licence declared" };
  }
  const trimmed = String(text).trim();
  const parsed = parseExpression(trimmed);
  if (parsed.error) {
    return { ok: false, why: `cannot read "${trimmed}" as an SPDX expression (${parsed.error})` };
  }
  return decide(parsed.ast, allowlist);
}

// The licence of an old-style package.json: `license: "MIT"`, `license: {type}` or
// `licenses: [{type}]` (the legacy array means one of the listed licences, so it becomes an OR).
function licenseFromPackageJson(json) {
  const license = json.license;
  if (typeof license === "string") return license.trim() || null;
  if (license && typeof license === "object") {
    return typeof license.type === "string" ? license.type.trim() || null : null;
  }
  if (license === undefined && Array.isArray(json.licenses) && json.licenses.length > 0) {
    const types = json.licenses.map((item) => {
      if (typeof item === "string") return item.trim();
      return item && typeof item.type === "string" ? item.type.trim() : "";
    });
    if (types.some((type) => type === "")) return null;
    return types.length === 1 ? types[0] : types.map((type) => `(${type})`).join(" OR ");
  }
  return null;
}

/** Name, version and licence of an installed package.json. expression is null when none is declared. */
export function jsPackageInfo(json) {
  if (json === null || typeof json !== "object" || Array.isArray(json)) {
    return { name: "?", version: "?", expression: null, note: "package.json is not an object" };
  }
  const name = typeof json.name === "string" ? json.name : "?";
  const version = typeof json.version === "string" ? json.version : "?";
  const expression = licenseFromPackageJson(json);
  return { name, version, expression, note: expression === null ? "no licence field" : "" };
}

function metadataBlock(text) {
  return text.split(/\r?\n\r?\n/, 1)[0] ?? "";
}

function metadataValue(block, key) {
  const prefix = `${key}:`;
  for (const line of block.split(/\r?\n/)) {
    if (line.startsWith(prefix)) return line.slice(prefix.length).trim();
  }
  return null;
}

/** Name, version and licence from a METADATA file: License-Expression first, else one License classifier. */
export function pyPackageInfo(text) {
  const block = metadataBlock(text);
  const name = metadataValue(block, "Name") ?? "?";
  const version = metadataValue(block, "Version") ?? "?";
  const expression = metadataValue(block, "License-Expression");
  if (expression) return { name, version, expression, note: "" };
  const classifiers = block
    .split(/\r?\n/)
    .filter((line) => line.startsWith("Classifier: License ::"))
    .map((line) => line.slice("Classifier: ".length).trim());
  if (classifiers.length === 0) {
    return {
      name,
      version,
      expression: null,
      note: "no License-Expression and no License classifier",
    };
  }
  if (classifiers.length > 1) {
    return {
      name,
      version,
      expression: null,
      note: `${classifiers.length} licence classifiers and no License-Expression`,
    };
  }
  const mapped = CLASSIFIER_SPDX.get(classifiers[0]);
  if (!mapped) {
    return {
      name,
      version,
      expression: null,
      note: `licence classifier not in the table: "${classifiers[0]}"`,
    };
  }
  return { name, version, expression: mapped, note: "" };
}

/** What an exception writes in "license" for a package whose metadata names no licence. */
export const NONE_DECLARED = "none declared";

function exceptionProblem(entry) {
  if (!entry || typeof entry !== "object") return "is not an object";
  if (typeof entry.package !== "string" || !PACKAGE_RE.test(entry.package)) {
    return `package must be the exact name@version, got ${JSON.stringify(entry.package)}`;
  }
  if (typeof entry.license !== "string" || entry.license.trim() === "") {
    return `${entry.package}: the licence it covers is missing`;
  }
  if (typeof entry.reason !== "string" || entry.reason.trim() === "") {
    return `${entry.package}: the reason is missing`;
  }
  return null;
}

/** Problems with scripts/licenses.json. An empty list means the config is usable. */
export function configProblems(config) {
  if (!config || typeof config !== "object" || Array.isArray(config)) {
    return ["the config must be an object"];
  }
  const problems = [];
  if (!Array.isArray(config.allowlist)) {
    problems.push("allowlist must be an array");
  } else {
    for (const id of config.allowlist) {
      if (!KNOWN_SPDX.has(id)) problems.push(`allowlist: "${id}" is not a known SPDX identifier`);
    }
  }
  if (!Array.isArray(config.exceptions)) {
    problems.push("exceptions must be an array");
  } else {
    config.exceptions.forEach((entry, index) => {
      const problem = exceptionProblem(entry);
      if (problem) problems.push(`exception #${index + 1} ${problem}`);
    });
  }
  return problems;
}

/**
 * Decides every package. Copies of the same name@version are one package; copies that disagree on
 * the licence fail. An exception applies only when its package and licence both match exactly, and
 * an exception that matches nothing is reported as a problem.
 * Returns { results, problems }; a result is { key, name, version, kind, expression, ok, why, excepted }.
 */
export function checkPackages(infos, config) {
  const problems = configProblems(config);
  const allowlist = Array.isArray(config?.allowlist) ? config.allowlist : [];
  const exceptions = (Array.isArray(config?.exceptions) ? config.exceptions : []).filter(
    (entry) => exceptionProblem(entry) === null,
  );

  const groups = new Map();
  for (const info of infos) {
    const groupKey = `${info.kind}:${info.name}@${info.version}`;
    const group = groups.get(groupKey);
    if (!group) {
      groups.set(groupKey, { ...info, key: `${info.name}@${info.version}`, disagree: false });
    } else if (group.expression !== info.expression) {
      group.disagree = true;
    }
  }

  const used = new Set();
  const results = [...groups.values()].map((group) => {
    let verdict;
    if (group.disagree) {
      verdict = { ok: false, why: "installed copies declare different licences" };
    } else if (group.expression === null) {
      verdict = { ok: false, why: group.note || "no licence declared" };
    } else {
      verdict = checkExpression(group.expression, allowlist);
    }
    let excepted = null;
    if (!verdict.ok && !group.disagree) {
      const entry = exceptions.find(
        (item) =>
          item.package === group.key && item.license === (group.expression ?? NONE_DECLARED),
      );
      if (entry) {
        used.add(entry);
        excepted = entry.reason;
        verdict = { ok: true, why: "" };
      }
    }
    return {
      key: group.key,
      name: group.name,
      version: group.version,
      kind: group.kind,
      expression: group.expression,
      ok: verdict.ok,
      why: verdict.why,
      excepted,
    };
  });

  for (const entry of exceptions) {
    if (!used.has(entry)) {
      problems.push(
        `exception for ${entry.package} (${entry.license}) matches no installed package: remove it`,
      );
    }
  }
  return { results, problems };
}

/** Count of packages per licence text, most frequent first. Packages without a licence count as "(none)". */
export function summariseCounts(results) {
  const counts = new Map();
  for (const result of results) {
    const key = result.expression ?? "(none)";
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

/**
 * An exception says "dev only, not shipped". This proves it: none of the excepted JavaScript
 * packages may be among the bundle inputs (esbuild metafile) or named in the bundle's licence
 * file. Python packages are never part of the bundle.
 * @param {string[]} inputPaths keys of metafile.inputs
 * @param {string} legalText content of the bundle's licence file ("" when there is none)
 * @param {{package: string}[]} exceptions
 * @returns {string[]} problems
 */
export function shippedProblems(inputPaths, legalText, exceptions) {
  const problems = [];
  for (const entry of exceptions) {
    const at = entry.package.lastIndexOf("@");
    const name = entry.package.slice(0, at);
    const inInputs = inputPaths.some((path) => path.includes(`/node_modules/${name}/`));
    if (inInputs)
      problems.push(
        `${entry.package} has an exception for "not shipped" but is in the bundle inputs`,
      );
    if (legalText.includes(name))
      problems.push(
        `${entry.package} has an exception for "not shipped" but is named in the bundle licence file`,
      );
  }
  return problems;
}
