// Release package (0.4.6): one zip with the integration and its built frontend.
// - Same commit gives the same bytes: files sorted, a fixed time stamp, no compression, no
//   user or host information in the zip.
// - The zip root is the content of custom_components/snugboard/ (the HACS zip_release layout);
//   unzip it into <config>/custom_components/snugboard/.
// - package-info.json lists every other file with its size and SHA-256, plus the version.
// No dependencies: only node:zlib (crc32) and node:crypto.

import { createHash } from "node:crypto";
import { crc32 } from "node:zlib";
import { CHUNK_NAME, FONT_NAME, PANEL_FILE, SHIPPED_NAME } from "./build-lib.mjs";
import { fileProblems } from "./bundle-check-lib.mjs";

export const INFO_NAME = "package-info.json";
// 1980-01-01 00:00:00, the earliest time a zip can hold.
const DOS_DATE = 0x0021;
const DOS_TIME = 0;
// Files that must be in the package, and patterns that must not be.
export const REQUIRED = [
  "manifest.json",
  "__init__.py",
  "frontend/snugboard-panel.js",
  "frontend/snugboard-start.js",
  "LICENSE",
  INFO_NAME,
];
export const FORBIDDEN = [
  /(^|\/)\.[^/]+$/, // dot files such as .gitkeep, .env
  /\.map$/,
  /(^|\/)__pycache__(\/|$)/,
  /\.pyc$/,
  /(^|\/)private(\/|$)/i,
  /(^|\/)node_modules(\/|$)/,
  /(^|\/)tests?(\/|$)/,
];

export const sha256 = (buf) => createHash("sha256").update(buf).digest("hex");

/** Names must be plain relative paths inside the package. */
export function safeName(name) {
  return (
    name.length > 0 &&
    !name.startsWith("/") &&
    !name.includes("\\") &&
    !name.split("/").some((part) => part === ".." || part === "." || part === "")
  );
}

/**
 * @param {{path: string, data: Buffer}[]} files the component files and LICENSE, without the info file
 * @param {string} version
 * @returns {{info: object, entries: {path: string, data: Buffer}[]}}
 */
export function buildEntries(files, version) {
  const sorted = [...files].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  for (const file of sorted) {
    if (!safeName(file.path)) throw new Error(`unsafe path in the package: ${file.path}`);
    if (FORBIDDEN.some((re) => re.test(file.path))) {
      throw new Error(`forbidden file in the package: ${file.path}`);
    }
  }
  const info = {
    name: "snugboard",
    version,
    files: sorted.map((f) => ({ path: f.path, bytes: f.data.length, sha256: sha256(f.data) })),
  };
  const infoData = Buffer.from(`${JSON.stringify(info, null, 2)}\n`, "utf8");
  return { info, entries: [...sorted, { path: INFO_NAME, data: infoData }] };
}

function u16(n) {
  const b = Buffer.alloc(2);
  b.writeUInt16LE(n);
  return b;
}
function u32(n) {
  const b = Buffer.alloc(4);
  b.writeUInt32LE(n >>> 0);
  return b;
}

/** A zip with stored (not compressed) entries. */
export function writeZip(entries) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const { path, data } of entries) {
    const name = Buffer.from(path, "utf8");
    const crc = crc32(data);
    const local = Buffer.concat([
      u32(0x04034b50),
      u16(20),
      u16(0x0800),
      u16(0),
      u16(DOS_TIME),
      u16(DOS_DATE),
      u32(crc),
      u32(data.length),
      u32(data.length),
      u16(name.length),
      u16(0),
      name,
      data,
    ]);
    centrals.push(
      Buffer.concat([
        u32(0x02014b50),
        u16(0x031e),
        u16(20),
        u16(0x0800),
        u16(0),
        u16(DOS_TIME),
        u16(DOS_DATE),
        u32(crc),
        u32(data.length),
        u32(data.length),
        u16(name.length),
        u16(0),
        u16(0),
        u16(0),
        u16(0),
        u32((0o100644 << 16) >>> 0),
        u32(offset),
        name,
      ]),
    );
    locals.push(local);
    offset += local.length;
  }
  const centralBuf = Buffer.concat(centrals);
  const end = Buffer.concat([
    u32(0x06054b50),
    u16(0),
    u16(0),
    u16(entries.length),
    u16(entries.length),
    u32(centralBuf.length),
    u32(offset),
    u16(0),
  ]);
  return Buffer.concat([...locals, centralBuf, end]);
}

/** Reads a zip made by writeZip (and refuses anything it does not understand). */
export function readZip(buf) {
  const eocd = buf.length - 22;
  if (eocd < 0 || buf.readUInt32LE(eocd) !== 0x06054b50)
    throw new Error("not a zip (no end record)");
  const count = buf.readUInt16LE(eocd + 10);
  const centralSize = buf.readUInt32LE(eocd + 12);
  let pos = buf.readUInt32LE(eocd + 16);
  if (pos + centralSize !== eocd)
    throw new Error("zip: central directory does not end where it should");
  const files = [];
  for (let i = 0; i < count; i += 1) {
    if (buf.readUInt32LE(pos) !== 0x02014b50) throw new Error("zip: bad central entry");
    const method = buf.readUInt16LE(pos + 10);
    const crc = buf.readUInt32LE(pos + 16);
    const size = buf.readUInt32LE(pos + 20);
    const usize = buf.readUInt32LE(pos + 24);
    const nameLen = buf.readUInt16LE(pos + 28);
    const extraLen = buf.readUInt16LE(pos + 30);
    const commentLen = buf.readUInt16LE(pos + 32);
    const localOffset = buf.readUInt32LE(pos + 42);
    const path = buf.subarray(pos + 46, pos + 46 + nameLen).toString("utf8");
    if (method !== 0)
      throw new Error(`zip: ${path} is compressed, the package uses stored entries`);
    if (size !== usize) throw new Error(`zip: ${path} sizes differ`);
    if (buf.readUInt32LE(localOffset) !== 0x04034b50)
      throw new Error(`zip: bad local header for ${path}`);
    const localName = buf.readUInt16LE(localOffset + 26);
    const localExtra = buf.readUInt16LE(localOffset + 28);
    const localPath = buf.subarray(localOffset + 30, localOffset + 30 + localName).toString("utf8");
    if (localPath !== path) {
      throw new Error(
        `zip: the name in the local header (${localPath}) differs from the central name (${path})`,
      );
    }
    const start = localOffset + 30 + localName + localExtra;
    const data = buf.subarray(start, start + size);
    if (crc32(data) !== crc) throw new Error(`zip: bad CRC for ${path}`);
    files.push({ path, data });
    pos += 46 + nameLen + extraLen + commentLen;
  }
  return files;
}

/**
 * What may go into the package: the files git tracks in the component folder, the exact build
 * output, and nothing else. Anything else on disk is refused by name (never skipped silently).
 * @param {{tracked: string[], onDisk: string[], build: string[], exclude: string[], ignoredDirs: string[]}} input
 *   paths relative to the component folder
 * @returns {{include: string[], problems: string[]}}
 */
export function selectFiles({ tracked, onDisk, build, exclude, ignoredDirs }) {
  const include = new Set([
    ...tracked.filter((p) => !exclude.includes(p)),
    ...build.filter((p) => onDisk.includes(p)),
  ]);
  const problems = [];
  for (const need of build) {
    if (!onDisk.includes(need)) problems.push(`build output missing, run the build: ${need}`);
  }
  const known = new Set([...tracked, ...build]);
  for (const path of onDisk) {
    if (known.has(path)) continue;
    if (ignoredDirs.some((dir) => path.split("/").includes(dir))) continue;
    const name = path.startsWith("frontend/") ? path.slice("frontend/".length) : "";
    problems.push(
      CHUNK_NAME.test(name) ||
        FONT_NAME.test(name) ||
        /^chunk-[A-Z0-9]{8}\.js\.LEGAL\.txt$/.test(name)
        ? `left over from an older build, not in the list of this build: ${path}`
        : `not tracked by git and not build output: ${path}`,
    );
  }
  for (const path of tracked) {
    if (!onDisk.includes(path)) problems.push(`tracked but missing on disk: ${path}`);
  }
  return { include: [...include].sort(), problems };
}

/**
 * @param {Buffer} buf
 * @param {{expected?: string[]}} [options] expected: the exact list of file names (without
 *   package-info.json and LICENSE, which are always expected) the package must hold
 * @returns {string[]} problems; empty means the package is good
 */
export function verifyPackage(buf, options = {}) {
  const problems = [];
  let files;
  try {
    files = readZip(buf);
  } catch (error) {
    return [String(error instanceof Error ? error.message : error)];
  }
  const names = files.map((f) => f.path);
  if (new Set(names).size !== names.length) problems.push("duplicate names in the zip");
  for (const f of files) {
    if (!safeName(f.path)) problems.push(`unsafe path: ${f.path}`);
    if (f.path !== INFO_NAME && FORBIDDEN.some((re) => re.test(f.path))) {
      problems.push(`forbidden file: ${f.path}`);
    }
  }
  for (const need of REQUIRED) if (!names.includes(need)) problems.push(`missing: ${need}`);
  if (options.expected) {
    const expected = new Set([...options.expected, "LICENSE", INFO_NAME]);
    for (const name of names)
      if (!expected.has(name)) problems.push(`not expected in the package: ${name}`);
    for (const name of expected)
      if (!names.includes(name)) problems.push(`expected but missing: ${name}`);
  }
  const infoFile = files.find((f) => f.path === INFO_NAME);
  const manifestFile = files.find((f) => f.path === "manifest.json");
  if (!infoFile) return problems;
  let info;
  try {
    info = JSON.parse(infoFile.data.toString("utf8"));
  } catch {
    return [...problems, `${INFO_NAME} is not JSON`];
  }
  const listed = new Map((info.files ?? []).map((f) => [f.path, f]));
  for (const f of files) {
    if (f.path === INFO_NAME) continue;
    const entry = listed.get(f.path);
    if (!entry) problems.push(`not listed in ${INFO_NAME}: ${f.path}`);
    else if (entry.sha256 !== sha256(f.data) || entry.bytes !== f.data.length) {
      problems.push(`checksum or size differs from ${INFO_NAME}: ${f.path}`);
    }
  }
  for (const path of listed.keys())
    if (!names.includes(path)) problems.push(`listed but missing: ${path}`);
  if (manifestFile) {
    const manifest = JSON.parse(manifestFile.data.toString("utf8"));
    if (manifest.version !== info.version) {
      problems.push(`version differs: manifest ${manifest.version}, info ${info.version}`);
    }
    if (manifest.domain !== "snugboard") problems.push(`unexpected domain ${manifest.domain}`);
  }
  const built = files.filter(
    (f) => f.path.startsWith("frontend/") && SHIPPED_NAME.test(f.path.slice("frontend/".length)),
  );
  for (const f of files) {
    if (f.path.startsWith("frontend/") && !f.path.endsWith("/.gitkeep")) {
      if (!SHIPPED_NAME.test(f.path.slice("frontend/".length)))
        problems.push(`not a file of the build in frontend/: ${f.path}`);
    }
  }
  for (const f of built) problems.push(...fileProblems(f.path, f.data));
  problems.push(...chunkProblems(built));
  const panel = files.find((f) => f.path === `frontend/${PANEL_FILE}`);
  if (panel && panel.data.length < 1000) problems.push("the panel bundle is suspiciously small");
  if (panel?.data.toString("utf8").includes("sourceMappingURL")) {
    problems.push("the panel bundle points at a source map that is not shipped");
  }
  return problems;
}

const CHUNK_REFERENCE = /["'`]\.\/(chunk-[A-Z0-9]{8}\.js)["'`]/g;

/**
 * The chunks and the files that name them agree: every chunk that a file imports is in the
 * package, and every chunk is imported by some file. A list that names a file that is not there
 * (or a file that nobody asks for) is a broken build.
 * @param {{path: string, data: Buffer}[]} built the files of the build, with their paths in frontend/
 */
export function chunkProblems(built) {
  const problems = [];
  const names = new Set(built.map((f) => f.path.slice("frontend/".length)));
  const asked = new Set();
  for (const f of built) {
    if (!f.path.endsWith(".js")) continue;
    for (const m of f.data.toString("utf8").matchAll(CHUNK_REFERENCE)) {
      asked.add(m[1]);
      if (!names.has(m[1])) problems.push(`${f.path} imports ${m[1]}, which is not in the package`);
    }
  }
  for (const name of names) {
    if (CHUNK_NAME.test(name) && !asked.has(name))
      problems.push(`frontend/${name} is in the package but no file imports it`);
  }
  return problems;
}
