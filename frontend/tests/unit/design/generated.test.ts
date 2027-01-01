import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { designTokens } from "../../../src/design/all.ts";
import { buildThemeCss, generateAll, replaceBlocks } from "../../../src/design/generate.ts";

const ROOT = fileURLToPath(new URL("../../../../", import.meta.url));
const SRC = join(ROOT, "frontend/src");
const GENERATED_DIR = join(SRC, "design/generated");
const REGENERATE = "node frontend/src/design/generate.ts";

// Components may set --sb-icon-size locally (frontend/src/icons/icons.ts reads it with a fallback).
// The slider writes how far its fill reaches into --sb-slider-fill, from a number it worked out.
const LOCAL_VARIABLES: ReadonlySet<string> = new Set([
  // How far the tiles of a grid stand apart (layout/grid.ts), with a fallback. Small cards on a phone: closer.
  "grid-gap",
  "grid-min",
  "icon-size",
  "slider-fill",
  "span",
  // How large a person wants the text (design/look.ts). Without it: 1.
  "scale",
  // The same for the two smallest kinds of text, when somebody made all text smaller. Without it: the scale.
  "small",
  // The font of the device, while a person chose another one (design/fonts.ts).
  "font-standard",
]);

function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (full === GENERATED_DIR) continue;
    if (entry.isDirectory()) out.push(...sourceFiles(full));
    else if (entry.name.endsWith(".ts")) out.push(full);
  }
  return out;
}

test("the generated files match the tokens and the guide on disk", () => {
  for (const [path, expected] of generateAll(ROOT)) {
    const actual = readFileSync(join(ROOT, path), "utf8");
    assert.equal(actual, expected, `${path} is out of date. Run \`${REGENERATE}\` and commit it.`);
  }
});

test("a planted change to a colour token changes the generated CSS", () => {
  const planted = structuredClone(designTokens);
  const black: Record<string, string> = planted.colors.black;
  black.accent = "#000001";
  const css = buildThemeCss(planted);
  assert.notEqual(css, buildThemeCss(designTokens));
  assert.ok(css.includes("--sb-accent: #000001;"));
});

test("a guide with a missing marker pair fails the replacement", () => {
  const guide = "# Guide\n\n<!-- generated:colors -->\n\n<!-- /generated:colors -->\n";
  assert.throws(() => replaceBlocks(guide, { colors: "x", contrast: "y" }), /contrast/);
  assert.throws(() => replaceBlocks("<!-- generated:colors -->\n", { colors: "x" }), /colors/);
  assert.equal(
    replaceBlocks(guide, { colors: "x" }),
    "# Guide\n\n<!-- generated:colors -->\n\nx\n\n<!-- /generated:colors -->\n",
  );
});

test("the theme CSS has the scales in :host, the default theme and one rule per theme", () => {
  const css = buildThemeCss(designTokens);
  assert.ok(css.startsWith(":host {\n"));
  assert.ok(css.includes('[data-theme="grey"], :host([data-theme="grey"]) {\n'));
  // Colours come from the tokens, never written here: changing a colour must not need a test edit.
  const card = (theme: "black" | "grey") =>
    `--sb-surface-card: ${designTokens.colors[theme]["surface-card"]};`;
  assert.notEqual(card("grey"), card("black"));
  assert.ok(css.includes(card("grey")), "grey theme keeps its own card colour");
  for (const line of [
    card("black"),
    "--sb-space-3: 12px;",
    "--sb-radius-round: 50%;",
    "--sb-font-weight-strong: 600;",
    "--sb-duration-slow: 320ms;",
    "--sb-font-size-body: calc(15px * var(--sb-scale, 1));",
    "--sb-tracking-number: -0.02em;",
  ]) {
    assert.ok(css.includes(line), `missing ${line}`);
  }
});

test("styles.ts never puts :focus-visible in a selector list and holds no unsafe helper", () => {
  const text = readFileSync(join(SRC, "design/styles.ts"), "utf8");
  assert.doesNotMatch(text, /,\s*:focus-visible|:focus-visible\s*,/);
  assert.equal(text.includes("unsafe"), false);
});

test("every --sb- variable used in the sources is defined in the generated CSS", () => {
  const css = buildThemeCss(designTokens);
  const used = new Set<string>();
  for (const file of sourceFiles(SRC)) {
    for (const match of readFileSync(file, "utf8").matchAll(/--sb-([a-z0-9-]+)/g)) {
      used.add(match[1] ?? "");
    }
  }
  used.delete("");
  assert.ok(used.size > 0, "no --sb- variables found in the sources");
  for (const name of used) {
    if (LOCAL_VARIABLES.has(name)) continue;
    assert.ok(css.includes(`--sb-${name}:`), `--sb-${name} is used in the sources but not defined`);
  }
});

test("no text becomes smaller than 11 px, also at the smallest size that somebody can choose", () => {
  const css = buildThemeCss(designTokens);
  const look = readFileSync(join(SRC, "design/look.ts"), "utf8");
  const least = Number(/"--sb-small", look\.textScale < ([\d.]+) \? "\1"/.exec(look)?.[1]);
  const sizes = Array.from(css.matchAll(/--sb-font-size-[a-z-]+: calc\(([\d.]+)px \* (.+)\);/g));
  assert.ok(sizes.length > 4);
  for (const [line, size, scale] of sizes)
    assert.ok(Number(size) * (scale?.includes("--sb-small") ? least : 0.8) >= 11, line);
});
