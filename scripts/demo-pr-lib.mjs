// The decisions of demo-pr.mjs, without network or processes, so that they can be tested.
import { lstatSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

export const ARTIFACT = "demo-house";
const FILES = ["demo.html", "demo.js"];
const MAX_BYTES = 5 * 1024 * 1024;

/** The pull request number from the command line, or an error. */
export function parseNumber(arg) {
  if (!/^[1-9]\d{0,6}$/.test(arg ?? "")) {
    throw new Error("give the number of a pull request, for example: pnpm demo:pr 63");
  }
  return Number(arg);
}

/**
 * Picks the browser run that built the demo of the newest commit of a pull request. Refuses a pull
 * request from a fork: its page would run a stranger's script in your browser (threat T38).
 * @param {{isCrossRepository: boolean, headRefOid: string}} pr
 * @param {{id: number, head_sha: string, event: string, conclusion: string | null, head_repository: {full_name: string} | null}[]} runs
 */
export function pickRun(pr, runs, repo) {
  if (pr.isCrossRepository !== false) {
    throw new Error("this pull request comes from a fork: its demo is not opened");
  }
  const own = runs.filter(
    (run) =>
      run.head_sha === pr.headRefOid &&
      run.event === "pull_request" &&
      run.head_repository?.full_name === repo,
  );
  if (own.length === 0) throw new Error("no browser run for the newest commit yet: try later");
  const green = own.find((run) => run.conclusion === "success");
  if (!green) throw new Error("the browser run of the newest commit is not green (or not ready)");
  return green.id;
}

const CHUNK_NAME = /^(?:chunk-[A-Z0-9]{8}\.js|font-[A-Z0-9]{8}\.woff2)$/;
const MAX_CHUNKS = 50;

/**
 * Reads the downloaded folder: the page, the entry and the chunk files of the entry (the code that
 * is fetched on demand), nothing else, plain files, not too large.
 */
export function readDemo(dir) {
  const names = readdirSync(dir).sort();
  const chunkNames = names.filter((name) => CHUNK_NAME.test(name));
  const rest = names.filter((name) => !CHUNK_NAME.test(name));
  if (rest.join() !== FILES.join() || chunkNames.length > MAX_CHUNKS) {
    throw new Error(`the artifact must hold exactly ${FILES.join(" and ")} and chunk files`);
  }
  const read = (name) => {
    const path = join(dir, name);
    const info = lstatSync(path);
    if (!info.isFile()) throw new Error(`${name} is not a plain file`);
    if (info.size === 0 || info.size > MAX_BYTES) throw new Error(`${name} has a strange size`);
    return readFileSync(path);
  };
  const [html, js] = FILES.map(read);
  const chunks = new Map(chunkNames.map((name) => [`/${name}`, read(name)]));
  return { html, js, chunks };
}
