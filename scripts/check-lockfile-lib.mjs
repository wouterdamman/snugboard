// Checks pnpm-lock.yaml and uv.lock for packages that do not come from a registry we trust:
// git, tarball, directory and plain http sources, a missing integrity or hash, or a registry
// other than npm's and PyPI's. Reads the files line by line (no YAML or TOML parser), so keep
// the lock files in the layout the tools write.

const PYPI_SIMPLE = "https://pypi.org/simple";
const PYPI_FILES = "https://files.pythonhosted.org/";
const SHA512_INTEGRITY = /\bintegrity:\s*sha512-[A-Za-z0-9+/]+=*/;
const SHA256_HASH = /\bhash\s*=\s*"sha256:[0-9a-f]{64}"/;
// Sources that fetch code from outside a registry, wherever they appear in the file.
const INSECURE_TEXT = /http:\/\/|git\+|git:\/\/|ssh:\/\/|github:/;

/** Lines that name a plain http, git or ssh address, in any part of the file. */
function insecureLines(lines) {
  const problems = [];
  lines.forEach((text, i) => {
    if (INSECURE_TEXT.test(text))
      problems.push({
        line: i + 1,
        rule: "url",
        message: "plain http, git or ssh address: only registry packages are allowed",
      });
  });
  return problems;
}

/** @returns {{line: number, rule: string, message: string}[]} */
export function checkPnpmLock(text) {
  const lines = text.split("\n");
  const problems = [...insecureLines(lines)];
  const add = (line, rule, message) => problems.push({ line, rule, message });

  // Entries of the packages: section are the keys indented two spaces under it.
  const entries = [];
  let inPackages = false;
  let entry = null;
  lines.forEach((raw, i) => {
    const n = i + 1;
    if (/^\S/.test(raw)) {
      inPackages = /^packages:\s*$/.test(raw);
      entry = null;
      return;
    }
    if (!inPackages || raw.trim() === "") return;
    const indent = raw.search(/\S/);
    if (indent === 2 && /:\s*$/.test(raw)) {
      entry = {
        line: n,
        key: raw
          .trim()
          .replace(/:\s*$/, "")
          .replace(/^['"]|['"]$/g, ""),
        body: [],
      };
      entries.push(entry);
    } else if (entry && indent > 2) {
      entry.body.push({ n, text: raw });
    }
  });

  if (entries.length === 0) add(1, "packages", "no packages found under packages:");
  for (const e of entries) {
    if (/@(?:git\+|github:|https?:|file:|link:|git:)/.test(e.key))
      add(e.line, "resolution-source", `${e.key}: package from outside a registry`);

    const res = e.body.find((b) => /^ {4}resolution:/.test(b.text));
    if (!res) {
      add(e.line, "integrity", `${e.key}: no resolution`);
      continue;
    }
    // Inline form (resolution: {...}) or block form (the keys on the lines below it).
    let resText = res.text.replace(/^ {4}resolution:/, "").trim();
    if (resText === "") {
      // The lines below it that are more indented than the resolution key itself.
      const below = e.body.slice(e.body.indexOf(res) + 1);
      const sibling = below.findIndex((b) => b.text.search(/\S/) <= 4);
      const nested = sibling < 0 ? below : below.slice(0, sibling);
      resText = nested.map((b) => b.text.trim()).join(" ");
    }
    if (!SHA512_INTEGRITY.test(resText))
      add(res.n, "integrity", `${e.key}: resolution has no sha512 integrity`);
    for (const m of resText.matchAll(/([A-Za-z_][\w-]*)\s*:/g)) {
      if (m[1] !== "integrity")
        add(
          res.n,
          "resolution-source",
          `${e.key}: resolution key ${m[1]} (tarball, git and directory sources are not allowed)`,
        );
    }
  }
  return problems;
}

/** @returns {{line: number, rule: string, message: string}[]} */
export function checkUvLock(text) {
  const lines = text.split("\n");
  const problems = [...insecureLines(lines)];
  const add = (line, rule, message) => problems.push({ line, rule, message });

  // [[package]] tables run until the next table header.
  const packages = [];
  let current = null;
  lines.forEach((raw, i) => {
    const n = i + 1;
    if (/^\[\[package\]\]\s*$/.test(raw)) {
      current = { line: n, lines: [] };
      packages.push(current);
    } else if (/^\[/.test(raw)) {
      current = null;
    } else if (current) {
      current.lines.push({ n, text: raw });
    }
  });

  if (packages.length === 0) add(1, "packages", "no [[package]] tables found");
  for (const pkg of packages) {
    const nameLine = pkg.lines.find((l) => /^name\s*=/.test(l.text));
    const name = nameLine
      ? nameLine.text.replace(/^name\s*=\s*/, "")
      : `package at line ${pkg.line}`;

    const source = pkg.lines.find((l) => /^source\s*=/.test(l.text));
    if (source) {
      const isProject = /^source\s*=\s*\{\s*virtual\s*=\s*"\."\s*\}\s*$/.test(source.text);
      const isPypi = source.text.trim() === `source = { registry = "${PYPI_SIMPLE}" }`;
      if (!isProject && !isPypi)
        add(
          source.n,
          "source",
          `${name}: source must be ${PYPI_SIMPLE} or the project itself (virtual = ".")`,
        );
    }

    // Each sdist and wheel entry is one line with its url and hash.
    for (const l of pkg.lines) {
      if (/^source\s*=/.test(l.text) || !/\burl\s*=/.test(l.text)) continue;
      const url = /\burl\s*=\s*"([^"]*)"/.exec(l.text)?.[1] ?? "";
      if (!url.startsWith(PYPI_FILES))
        add(l.n, "url", `${name}: artifact url must start with ${PYPI_FILES}`);
      if (!SHA256_HASH.test(l.text)) add(l.n, "hash", `${name}: artifact has no sha256 hash`);
    }
  }
  return problems;
}
