#!/usr/bin/env node
// T18 and T29: the translation files and manifest.json of custom_components/snugboard.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  manifestProblems,
  translationShapeProblems,
  translationTextProblems,
} from "./integration-check-lib.mjs";

const dir = join(fileURLToPath(new URL("..", import.meta.url)), "custom_components/snugboard");
const read = (path) => JSON.parse(readFileSync(join(dir, path), "utf8"));
const strings = read("strings.json");
const names = readdirSync(join(dir, "translations"))
  .filter((f) => f.endsWith(".json"))
  .sort();
const translations = Object.fromEntries(
  names.map((n) => [`translations/${n}`, read(`translations/${n}`)]),
);
const problems = [
  ...translationTextProblems("strings.json", strings),
  ...Object.entries(translations).flatMap(([n, j]) => translationTextProblems(n, j)),
  ...translationShapeProblems(strings, translations),
  ...manifestProblems(read("manifest.json")),
];
for (const p of problems) console.error(`check-integration: ${p}`);
if (problems.length > 0) process.exit(1);
console.log(
  `check-integration: ok (strings.json, ${names.length} translation file(s), manifest.json)`,
);
