// Generator of the design system's generated output (contract 0.6, section 2).
// `node frontend/src/design/generate.ts` writes the files; `--check` compares them and writes nothing.
// Node only: this file reads and writes files. The browser never loads it.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { designTokens } from "./all.ts";
import { type ContrastResult, checkContrast } from "./contrast.ts";
import { STATE_CUES, STATE_NAMES } from "./state-cues.ts";
import {
  COLOR_TOKENS,
  CONTRAST_RULES,
  type Colors,
  type ColorToken,
  type ContrastRule,
  CSS_PREFIX,
  DEFAULT_THEME,
  type DesignTokens,
  DURATION_NAMES,
  EASING_NAMES,
  FONT_SIZE_NAMES,
  FONT_WEIGHT_NAMES,
  HEIGHT_NAMES,
  ICON_SIZE_NAMES,
  LINE_NAMES,
  MIN_CONTRAST,
  RADIUS_NAMES,
  type Scales,
  SPACE_STEPS,
  THEME_NAMES,
  type ThemeName,
  TRACKING_NAMES,
} from "./tokens.ts";

export const THEME_CSS_PATH = "frontend/src/design/generated/theme-css.ts";
export const GUIDE_PATH = "docs/design-guide.md";
export const ICON_SOURCES_PATH = "frontend/src/icons/SOURCES.json";

/** The icon list as written by SOURCES.json (only the fields the guide shows). */
export interface IconSource {
  readonly name: string;
  readonly upstream: string;
}
export interface IconSources {
  readonly repository: string;
  readonly commit: string;
  readonly icons: readonly IconSource[];
}

const THEME_LABELS: Readonly<Record<ThemeName, string>> = {
  black: "Black",
  grey: "Grey",
  white: "White",
  pastel: "Pastel",
};

type Pair<K extends string, V> = readonly [K, V];

/** The entries of `record` in the order of `names` (the name lists of tokens.ts). */
function pairs<K extends string, V>(
  record: Readonly<Record<K, V>>,
  names: readonly K[],
): Pair<K, V>[] {
  return names.map((name) => [name, record[name]] as const);
}

const px = (value: number): string => `${value}px`;

/**
 * Names that nothing uses yet. They stay in the tokens and in the guide, but nobody downloads them. A
 * test says so when the code starts to use one.
 */
export const NOT_SHIPPED: ReadonlySet<string> = new Set([
  "signal-ok",
  "signal-caution",
  "signal-warning",
  "signal-severe",
  "state-off",
  "duration-fast",
  "font-size-number-hero",
  "height-segment",
  "height-tile-wide",
]);

/** What a person can ask for on top of a theme. After the themes, so it wins. */
const WISHES = `
:host([data-wishes~="high_contrast"]) {
  --sb-text-secondary: var(--sb-text-soft);
  --sb-text-muted: var(--sb-text-soft);
  --sb-line: var(--sb-text-soft);
}

:host([data-wishes~="reduce_motion"]) {
  --sb-duration-normal: 0s;
  --sb-duration-slow: 0s;
}
`;

function declaration(name: string, value: string): string {
  return `  --${CSS_PREFIX}-${name}: ${value};`;
}

function scaleDeclarations(scales: Scales, tokens: DesignTokens): string[] {
  const out: string[] = [];
  for (const [step, value] of pairs(scales.space, SPACE_STEPS)) {
    out.push(declaration(`space-${step}`, px(value)));
  }
  for (const [name, value] of pairs(scales.radius, RADIUS_NAMES)) {
    out.push(declaration(`radius-${name}`, typeof value === "number" ? px(value) : value));
  }
  for (const [name, value] of pairs(scales.height, HEIGHT_NAMES)) {
    out.push(declaration(`height-${name}`, px(value)));
  }
  out.push(declaration("font-family", scales.fontFamily));
  for (const [name, value] of pairs(scales.fontSize, FONT_SIZE_NAMES)) {
    // The two smallest have a least size of their own, which the look sets.
    const scale = value < 15 ? "var(--sb-small, var(--sb-scale, 1))" : "var(--sb-scale, 1)";
    out.push(declaration(`font-size-${name}`, `calc(${px(value)} * ${scale})`));
  }
  for (const [name, value] of pairs(scales.fontWeight, FONT_WEIGHT_NAMES)) {
    out.push(declaration(`font-weight-${name}`, String(value)));
  }
  for (const [name, value] of pairs(scales.tracking, TRACKING_NAMES)) {
    out.push(declaration(`tracking-${name}`, `${value}em`));
  }
  for (const [name, value] of pairs(scales.line, LINE_NAMES)) {
    out.push(declaration(`line-${name}`, px(value)));
  }
  for (const [name, value] of pairs(scales.iconSize, ICON_SIZE_NAMES)) {
    out.push(declaration(`icon-size-${name}`, px(value)));
  }
  for (const [name, value] of pairs(tokens.motion.duration, DURATION_NAMES)) {
    out.push(declaration(`duration-${name}`, `${value}ms`));
  }
  for (const [name, value] of pairs(tokens.motion.easing, EASING_NAMES)) {
    out.push(declaration(`easing-${name}`, value));
  }
  return out;
}

function colorDeclarations(palette: Readonly<Record<ColorToken, string>>): string[] {
  return pairs(palette, COLOR_TOKENS).map(([token, value]) => declaration(token, value));
}

/**
 * The CSS of every theme: one `:host` rule with all scale variables, then one rule per theme in
 * THEME_NAMES order. The default theme is there without an attribute too.
 */
export function buildThemeCss(tokens: DesignTokens): string {
  const block = (selector: string, lines: string[]): string =>
    [
      `${selector} {`,
      ...lines.filter((line) => !NOT_SHIPPED.has(line.replace(/^ *--sb-|:.*$/g, ""))),
      "}",
    ].join("\n");
  const blocks = [block(":host", scaleDeclarations(tokens.scales, tokens))];
  for (const theme of THEME_NAMES) {
    const own = `[data-theme="${theme}"], :host([data-theme="${theme}"])`;
    blocks.push(
      block(
        theme === DEFAULT_THEME ? `:host, ${own}` : own,
        colorDeclarations(tokens.colors[theme]),
      ),
    );
  }
  return `${blocks.join("\n\n")}\n${WISHES}`;
}

/** The TypeScript module that ships the CSS as a Lit stylesheet. */
export function buildThemeModule(cssText: string): string {
  if (cssText.includes("`") || cssText.includes("${")) {
    throw new Error("theme css must not contain a backtick or a dollar sign before a brace");
  }
  return [
    "// Generated by frontend/src/design/generate.ts from the design tokens. Do not edit.",
    "// Change the tokens, then run `node frontend/src/design/generate.ts`.",
    'import { css } from "lit";',
    "",
    "export const themeStyles = css`",
    `${cssText}\`;`,
    "",
  ].join("\n");
}

function code(text: string): string {
  return `\`${text}\``;
}

function table(header: readonly string[], rows: readonly (readonly string[])[]): string {
  const lines = [`| ${header.join(" | ")} |`, `|${header.map(() => "---").join("|")}|`];
  for (const row of rows) lines.push(`| ${row.join(" | ")} |`);
  return lines.join("\n");
}

function section(
  title: string,
  header: readonly string[],
  rows: readonly (readonly string[])[],
): string {
  return `**${title}**\n\n${table(header, rows)}`;
}

function colorsBlock(colors: Colors): string {
  const header = ["Token", ...THEME_NAMES.map((theme) => THEME_LABELS[theme])];
  const rows = COLOR_TOKENS.map((token) => [
    code(token),
    ...THEME_NAMES.map((theme) => code(colors[theme][token])),
  ]);
  return table(header, rows);
}

function onCell(rule: ContrastRule): string {
  return rule.over === undefined ? code(rule.bg) : `${code(rule.bg)} over ${code(rule.over)}`;
}

function ratioCell(results: readonly ContrastResult[], theme: ThemeName): string {
  const result = results.find((candidate) => candidate.theme === theme);
  if (result === undefined) throw new Error(`contrast: no result for theme ${theme}`);
  // Rounded down, so the table never shows a pass that is really a fail.
  const shown = (Math.floor(result.ratio * 10) / 10).toFixed(1);
  return result.pass ? shown : `**${shown}**`;
}

function contrastBlock(colors: Colors): string {
  const header = [
    "Text or graphic",
    "On",
    ...THEME_NAMES.map((theme) => THEME_LABELS[theme]),
    "Minimum",
  ];
  const rows = CONTRAST_RULES.map((rule) => {
    const results = checkContrast(colors, [rule]);
    return [
      code(rule.fg),
      onCell(rule),
      ...THEME_NAMES.map((theme) => ratioCell(results, theme)),
      MIN_CONTRAST[rule.kind].toFixed(1),
    ];
  });
  return table(header, rows);
}

function scalesBlock(scales: Scales): string {
  const header = ["Name", "Value", "Variable"];
  const variable = (name: string): string => code(`--${CSS_PREFIX}-${name}`);
  const sections = [
    section(
      "Space",
      header,
      pairs(scales.space, SPACE_STEPS).map(([name, value]) => [
        code(name),
        px(value),
        variable(`space-${name}`),
      ]),
    ),
    section(
      "Radius",
      header,
      pairs(scales.radius, RADIUS_NAMES).map(([name, value]) => [
        code(name),
        typeof value === "number" ? px(value) : value,
        variable(`radius-${name}`),
      ]),
    ),
    section(
      "Height",
      header,
      pairs(scales.height, HEIGHT_NAMES).map(([name, value]) => [
        code(name),
        px(value),
        variable(`height-${name}`),
      ]),
    ),
    section(
      "Font sizes",
      header,
      pairs(scales.fontSize, FONT_SIZE_NAMES).map(([name, value]) => [
        code(name),
        px(value),
        variable(`font-size-${name}`),
      ]),
    ),
    section(
      "Font weights",
      header,
      pairs(scales.fontWeight, FONT_WEIGHT_NAMES).map(([name, value]) => [
        code(name),
        String(value),
        variable(`font-weight-${name}`),
      ]),
    ),
    section(
      "Tracking",
      header,
      pairs(scales.tracking, TRACKING_NAMES).map(([name, value]) => [
        code(name),
        `${value}em`,
        variable(`tracking-${name}`),
      ]),
    ),
    section(
      "Line",
      header,
      pairs(scales.line, LINE_NAMES).map(([name, value]) => [
        code(name),
        px(value),
        variable(`line-${name}`),
      ]),
    ),
    section(
      "Icon size",
      header,
      pairs(scales.iconSize, ICON_SIZE_NAMES).map(([name, value]) => [
        code(name),
        px(value),
        variable(`icon-size-${name}`),
      ]),
    ),
    section(
      "Breakpoints",
      ["Name", "Value"],
      [
        [code("tablet"), px(scales.breakpoint.tablet)],
        [code("desktop"), px(scales.breakpoint.desktop)],
      ],
    ),
  ];
  return sections.join("\n\n");
}

function motionBlock(motion: DesignTokens["motion"]): string {
  const variable = (name: string): string => code(`--${CSS_PREFIX}-${name}`);
  return table(
    ["Name", "Value", "Variable"],
    [
      ...pairs(motion.duration, DURATION_NAMES).map(([name, value]) => [
        code(name),
        `${value}ms`,
        variable(`duration-${name}`),
      ]),
      ...pairs(motion.easing, EASING_NAMES).map(([name, value]) => [
        code(name),
        code(value),
        variable(`easing-${name}`),
      ]),
    ],
  );
}

function statesBlock(): string {
  const rows = STATE_NAMES.map((name) => {
    const cue = STATE_CUES[name];
    return [
      code(name),
      cue.icon === null ? "none" : code(cue.icon),
      cue.word === null ? "none" : code(cue.word),
      cue.border,
      cue.ring,
      cue.skeleton ? "yes" : "no",
    ];
  });
  return table(["State", "Icon", "Word", "Border", "Ring", "Placeholder bars"], rows);
}

function iconsBlock(source: IconSources): string {
  const line = `Source: ${source.repository}, pinned at commit ${source.commit}.`;
  const rows = source.icons.map((icon) => [code(icon.name), code(icon.upstream)]);
  return `${line}\n\n${table(["Name", "Upstream file"], rows)}`;
}

/** The markdown of each generated block of the guide, by block name. */
export function buildGuideBlocks(
  tokens: DesignTokens,
  icons?: IconSources,
): Record<string, string> {
  const blocks: Record<string, string> = {
    colors: colorsBlock(tokens.colors),
    contrast: contrastBlock(tokens.colors),
    scales: scalesBlock(tokens.scales),
    motion: motionBlock(tokens.motion),
    states: statesBlock(),
  };
  if (icons !== undefined) blocks.icons = iconsBlock(icons);
  return blocks;
}

const openMarker = (name: string): string => `<!-- generated:${name} -->`;
const closeMarker = (name: string): string => `<!-- /generated:${name} -->`;

/**
 * Replaces the text between each `<!-- generated:NAME -->` and `<!-- /generated:NAME -->` pair
 * with the block, surrounded by blank lines. Throws when a block has no marker pair, or a marker
 * has no block.
 */
export function replaceBlocks(guide: string, blocks: Readonly<Record<string, string>>): string {
  guide.replace(/<!-- generated:([a-z-]+) -->/g, (_match, name: string) => {
    if (!Object.hasOwn(blocks, name)) {
      throw new Error(`design guide has marker generated:${name} but no generated block for it`);
    }
    return "";
  });
  let out = guide;
  for (const name of Object.keys(blocks)) {
    const block = blocks[name] ?? "";
    const open = openMarker(name);
    const close = closeMarker(name);
    const start = out.indexOf(open);
    const end = out.indexOf(close);
    if (start === -1 || end === -1 || end < start) {
      throw new Error(
        `design guide is missing the marker pair ${open} ... ${close}; add it where the ${name} table belongs`,
      );
    }
    out = `${out.slice(0, start + open.length)}\n\n${block}\n\n${out.slice(end)}`;
  }
  return out;
}

/** The expected content of every generated file, by path relative to `root`. */
export function generateAll(root: string): Map<string, string> {
  const guidePath = join(root, GUIDE_PATH);
  if (!existsSync(guidePath)) throw new Error(`design guide is missing: ${GUIDE_PATH}`);
  const guide = readFileSync(guidePath, "utf8");
  const icons = JSON.parse(readFileSync(join(root, ICON_SOURCES_PATH), "utf8")) as IconSources;
  const files = new Map<string, string>();
  files.set(THEME_CSS_PATH, buildThemeModule(buildThemeCss(designTokens)));
  files.set(GUIDE_PATH, replaceBlocks(guide, buildGuideBlocks(designTokens, icons)));
  return files;
}

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");

function runCli(args: readonly string[]): number {
  const files = generateAll(ROOT);
  if (args.includes("--check")) {
    const stale: string[] = [];
    for (const [path, expected] of files) {
      const full = join(ROOT, path);
      const actual = existsSync(full) ? readFileSync(full, "utf8") : undefined;
      if (actual !== expected) stale.push(path);
    }
    if (stale.length > 0) {
      for (const path of stale) console.log(`design: out of date: ${path}`);
      console.log("design: run `node frontend/src/design/generate.ts` and commit the result");
      return 1;
    }
    console.log("design: generated files are up to date");
    return 0;
  }
  for (const [path, content] of files) {
    const full = join(ROOT, path);
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, content);
    console.log(`design: wrote ${path}`);
  }
  return 0;
}

function isDirectRun(): boolean {
  const entry = process.argv[1];
  return entry !== undefined && resolve(entry) === fileURLToPath(import.meta.url);
}

if (isDirectRun()) {
  try {
    process.exitCode = runCli(process.argv.slice(2));
  } catch (error) {
    console.error(`design: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  }
}
