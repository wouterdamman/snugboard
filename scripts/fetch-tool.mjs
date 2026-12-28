#!/usr/bin/env node
// Downloads a pinned tool for this platform into .tools/<name>-<version>/ and prints the binary path.
//
// Usage:
//   node scripts/fetch-tool.mjs <name>                        download, verify, unpack
//   node scripts/fetch-tool.mjs <name> --from-archive <file>  same checks on a local copy (tests the guard)
//
// The SHA-256 is checked against scripts/tools.json before anything is unpacked. A mismatch
// exits 1 and names the file. Nothing from the archive is run: tar only unpacks the binary member.
import { execFile } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { readFile } from "node:fs/promises";
import { basename, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { digestMatches, platformKey, sha256Hex, tableProblems } from "./fetch-tool-lib.mjs";

const execFileAsync = promisify(execFile);
const root = fileURLToPath(new URL("..", import.meta.url));
const toolsDir = join(root, ".tools");
const MARKER = ".verified";
const MAX_BYTES = 200 * 1024 * 1024;
const TIMEOUT_MS = 120_000;

/**
 * Returns the path of the verified binary for `name`, downloading and unpacking it first when needed.
 * `fromArchive` replaces the download with a local file; the checksum check still applies.
 */
export async function ensureTool(name, { fromArchive } = {}) {
  const table = JSON.parse(readFileSync(join(root, "scripts/tools.json"), "utf8"));
  const problems = tableProblems(table);
  if (problems.length > 0) throw new Error(`scripts/tools.json: ${problems.join("; ")}`);
  const tool = table[name];
  if (!tool) throw new Error(`unknown tool "${name}"; known: ${Object.keys(table).join(", ")}`);

  const entry = tool.platforms[platformKey(process.platform, process.arch)];
  const dir = join(toolsDir, `${name}-${tool.version}`);
  const binary = join(dir, tool.binary);
  const marker = join(dir, MARKER);
  // Already there, from this pin: nothing to do. An explicit local archive is always checked.
  if (
    !fromArchive &&
    existsSync(binary) &&
    existsSync(marker) &&
    readFileSync(marker, "utf8").trim() === entry.sha256
  ) {
    return binary;
  }

  const fileName = basename(new URL(entry.url).pathname);
  mkdirSync(toolsDir, { recursive: true });
  const work = mkdtempSync(join(toolsDir, `.work-${name}-`));
  try {
    const bytes = fromArchive ? await readFile(resolve(fromArchive)) : await download(entry.url);
    const actual = sha256Hex(bytes);
    if (!digestMatches(actual, entry.sha256)) {
      throw new Error(
        `checksum mismatch for ${fileName}: expected ${entry.sha256}, got ${actual}. Refusing to unpack.`,
      );
    }

    const archive = join(work, fileName);
    writeFileSync(archive, bytes);
    let extracted = archive;
    if (entry.archive === "tar.gz") {
      const out = join(work, "unpacked");
      mkdirSync(out);
      // Argument array, no shell. Only the binary member is extracted.
      await execFileAsync("tar", ["-xzf", archive, "-C", out, tool.binary]);
      extracted = join(out, tool.binary);
    }
    if (!existsSync(extracted)) throw new Error(`${fileName} does not contain ${tool.binary}`);
    chmodSync(extracted, 0o755);

    mkdirSync(dir, { recursive: true });
    rmSync(binary, { force: true });
    renameSync(extracted, binary);
    writeFileSync(marker, `${entry.sha256}\n`);
    return binary;
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

async function download(url) {
  const response = await fetch(url, {
    redirect: "follow",
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`download failed: HTTP ${response.status} for ${url}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.length > MAX_BYTES) throw new Error(`download too large: ${bytes.length} bytes`);
  return bytes;
}

async function main(argv) {
  const args = argv.slice(2);
  let fromArchive;
  const flag = args.indexOf("--from-archive");
  if (flag !== -1) {
    fromArchive = args[flag + 1];
    args.splice(flag, 2);
    if (!fromArchive) usage();
  }
  if (args.length !== 1) usage();
  try {
    console.log(await ensureTool(args[0], { fromArchive }));
  } catch (error) {
    console.error(`fetch-tool: ${error.message}`);
    process.exit(1);
  }
}

function usage() {
  console.error("usage: node scripts/fetch-tool.mjs <name> [--from-archive <file>]");
  process.exit(2);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  await main(process.argv);
}
