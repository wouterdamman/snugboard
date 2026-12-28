// The one way the other scripts get a pinned tool: the verified binary path, downloaded first when needed.
import { ensureTool } from "./fetch-tool.mjs";

/** @param {string} name a key of scripts/tools.json, e.g. "gitleaks" */
export function toolPath(name) {
  return ensureTool(name);
}
