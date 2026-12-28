// Checks of the integration's data files.
// T18: translation files carry text that Home Assistant shows, so they must not carry markup or
//   a script address, and every translation has the same keys and placeholders as strings.json.
// T29: manifest.json asks for no Python requirement and lists exactly the dependencies we use.

// The integration's own dependencies, exact. Another one must be added here on purpose.
export const MANIFEST_DEPENDENCIES = ["frontend", "http", "panel_custom", "websocket_api"];

/** Flattens nested objects into "a.b.c" -> string. Arrays count as one value per index. */
export function flatten(value, prefix = "") {
  const out = new Map();
  if (typeof value === "string") {
    out.set(prefix, value);
  } else if (value && typeof value === "object") {
    for (const [key, child] of Object.entries(value)) {
      const path = prefix === "" ? key : `${prefix}.${key}`;
      for (const [k, v] of flatten(child, path)) out.set(k, v);
    }
  } else {
    out.set(prefix, String(value));
  }
  return out;
}

const placeholders = (text) => [...text.matchAll(/\{([^{}]*)\}/g)].map((m) => m[1]).sort();

/**
 * @param {string} name file name for messages
 * @param {unknown} json parsed translation file
 * @returns {string[]}
 */
export function translationTextProblems(name, json) {
  const problems = [];
  for (const [path, text] of flatten(json)) {
    if (/[<>]/.test(text)) problems.push(`${name}: ${path} contains < or >`);
    if (/javascript:/i.test(text)) problems.push(`${name}: ${path} contains javascript:`);
  }
  return problems;
}

/**
 * @param {unknown} reference parsed strings.json
 * @param {Record<string, unknown>} translations file name -> parsed translation
 * @returns {string[]}
 */
export function translationShapeProblems(reference, translations) {
  const problems = [];
  const ref = flatten(reference);
  for (const [name, json] of Object.entries(translations)) {
    const got = flatten(json);
    for (const key of ref.keys()) if (!got.has(key)) problems.push(`${name}: missing key ${key}`);
    for (const key of got.keys())
      if (!ref.has(key)) problems.push(`${name}: key ${key} is not in strings.json`);
    for (const [key, text] of ref) {
      const other = got.get(key);
      if (other === undefined) continue;
      if (placeholders(text).join(",") !== placeholders(other).join(",")) {
        problems.push(`${name}: ${key} has other placeholders than strings.json`);
      }
    }
  }
  return problems;
}

/** @returns {string[]} */
export function manifestProblems(manifest) {
  const problems = [];
  if (
    Array.isArray(manifest.requirements)
      ? manifest.requirements.length > 0
      : "requirements" in manifest
  ) {
    problems.push(
      "manifest.json: requirements must be absent or an empty list (no Python package is installed)",
    );
  }
  const deps = Array.isArray(manifest.dependencies) ? [...manifest.dependencies].sort() : null;
  if (deps === null || deps.join(",") !== [...MANIFEST_DEPENDENCIES].sort().join(",")) {
    problems.push(
      `manifest.json: dependencies must be exactly ${JSON.stringify(MANIFEST_DEPENDENCIES)}, found ${JSON.stringify(manifest.dependencies)}`,
    );
  }
  if (
    "after_dependencies" in manifest &&
    !(Array.isArray(manifest.after_dependencies) && manifest.after_dependencies.length === 0)
  ) {
    problems.push("manifest.json: after_dependencies is not expected");
  }
  return problems;
}
