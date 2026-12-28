// Pure helpers for fetch-tool.mjs: no network, no child processes, no file access.
// Kept apart so the checksum guard can be unit-tested without downloading anything.
import { createHash } from "node:crypto";

/** The platforms that have a pinned asset in scripts/tools.json. */
export const PLATFORMS = ["darwin-arm64", "linux-x64"];

const HEX64 = /^[0-9a-f]{64}$/;
const VERSION = /^\d+\.\d+\.\d+$/;

/** Maps node's process.platform and process.arch to a key of tools.json. Throws on anything else. */
export function platformKey(platform, arch) {
  const key = `${platform}-${arch}`;
  if (!PLATFORMS.includes(key)) {
    throw new Error(`no pinned tool for ${key}; pinned platforms: ${PLATFORMS.join(", ")}`);
  }
  return key;
}

/** SHA-256 of the given bytes as lowercase hex. */
export function sha256Hex(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

/**
 * True only when `expected` is a well-formed SHA-256 hex digest and `actual` equals it.
 * Case-insensitive. Anything malformed, missing or different is false (fails closed).
 */
export function digestMatches(actual, expected) {
  if (typeof actual !== "string" || typeof expected !== "string") return false;
  const want = expected.toLowerCase();
  if (!HEX64.test(want)) return false;
  return actual.toLowerCase() === want;
}

/** Lists every problem in a parsed scripts/tools.json. An empty list means the table is valid. */
export function tableProblems(table) {
  const problems = [];
  if (typeof table !== "object" || table === null || Array.isArray(table)) {
    return ["tools.json must be a JSON object"];
  }
  for (const [name, tool] of Object.entries(table)) {
    if (typeof tool !== "object" || tool === null) {
      problems.push(`${name}: entry must be an object`);
      continue;
    }
    if (typeof tool.version !== "string" || !VERSION.test(tool.version)) {
      problems.push(`${name}: version must be x.y.z`);
    }
    if (typeof tool.binary !== "string" || !/^[a-z0-9-]+$/.test(tool.binary)) {
      problems.push(`${name}: binary must be a plain file name`);
    }
    for (const platform of PLATFORMS) {
      const entry = tool.platforms?.[platform];
      if (!entry) {
        problems.push(`${name}: no ${platform} entry`);
        continue;
      }
      const prefix = `https://github.com/`;
      const releasePart = `/releases/download/v${tool.version}/`;
      if (
        typeof entry.url !== "string" ||
        !entry.url.startsWith(prefix) ||
        !entry.url.includes(releasePart)
      ) {
        problems.push(
          `${name} ${platform}: url must be a github.com release asset of v${tool.version}`,
        );
      }
      if (typeof entry.sha256 !== "string" || !HEX64.test(entry.sha256)) {
        problems.push(`${name} ${platform}: sha256 must be 64 lowercase hex characters`);
      }
      if (entry.archive !== "tar.gz" && entry.archive !== "binary") {
        problems.push(`${name} ${platform}: archive must be "tar.gz" or "binary"`);
      }
    }
  }
  return problems;
}
