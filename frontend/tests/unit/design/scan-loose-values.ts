// Helper for the loose-value check (contract 0.6, section 4). Not a test: the unit runner only
// picks up *.test.ts. It finds colours and lengths that are written as values instead of
// var(--sb-*) tokens, in style code only: the body of css`` and unsafeCSS`` templates and quoted
// string literals that contain a colour. Comments are ignored. Line numbers are kept.
import { readdirSync } from "node:fs";
import { join, sep } from "node:path";

export interface Finding {
  readonly file: string;
  /** 1-based line in the original source. */
  readonly line: number;
  /** The source line, trimmed. */
  readonly text: string;
  readonly reason: string;
}

interface Span {
  /** Offset of the first character of the body, after the opening quote or backtick. */
  readonly start: number;
  /** Offset just after the last character of the body. */
  readonly end: number;
}

const HEX_COLOUR =
  /#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{4}|[0-9a-fA-F]{3})(?![0-9a-zA-Z_-])/g;
const COLOUR_FUNCTION = /(?<![\w-])(?:rgba?|hsla?)\(/gi;
// A number with one of the units the design system replaces. Not %, fr, ms or s, and not exactly
// 100vh: that is the height of the screen, not a size that somebody chose.
const LENGTH = /(?<![\w.])(?!100vh(?![\w-]))(\d+(?:\.\d+)?|\.\d+)(px|rem|em|vw|vh)(?![\w-])/g;
const ONLY_LENGTH = /^\s*-?(?:\d+(?:\.\d+)?|\.\d+)(?:px|rem|em|vw|vh)\s*$/;
// `property: value` inside a style attribute or a string.
const DECLARATION = /(?<![\w-])([a-z][a-z-]*)\s*:\s*([^;"'`}<>]*)/g;
// A plain token reference such as var(--sb-space-3). A fallback inside var() is still scanned.
const TOKEN_REFERENCE = /var\(\s*--sb-[a-z0-9-]+\s*\)/g;

function blankOut(text: string, pattern: RegExp): string {
  return text.replace(pattern, (match) => match.replace(/[^\n]/g, " "));
}

/** Blanks /* *\/ and // comments in a css body. Keeps newlines so line numbers hold. */
function stripCssComments(body: string): string {
  const noBlock = blankOut(body, /\/\*[\s\S]*?\*\//g);
  return blankOut(noBlock, /(?<!:)\/\/[^\n]*/g);
}

/** Finds the css`` and unsafeCSS`` bodies and the quoted string literals of a source file. */
function findSpans(source: string): { css: Span[]; other: Span[] } {
  const css: Span[] = [];
  const other: Span[] = [];
  const n = source.length;
  let i = 0;
  while (i < n) {
    const c = source.charAt(i);
    const next = source.charAt(i + 1);
    if (c === "/" && next === "/") {
      const end = source.indexOf("\n", i);
      i = end === -1 ? n : end;
      continue;
    }
    if (c === "/" && next === "*") {
      const end = source.indexOf("*/", i + 2);
      i = end === -1 ? n : end + 2;
      continue;
    }
    if (c === '"' || c === "'") {
      let j = i + 1;
      while (j < n && source.charAt(j) !== c && source.charAt(j) !== "\n") {
        j += source.charAt(j) === "\\" ? 2 : 1;
      }
      other.push({ start: i + 1, end: Math.min(j, n) });
      i = j + 1;
      continue;
    }
    if (c === "`") {
      let j = i + 1;
      while (j < n && source.charAt(j) !== "`") {
        j += source.charAt(j) === "\\" ? 2 : 1;
      }
      const end = Math.min(j, n);
      if (/(?:^|[^\w$])(?:css|unsafeCSS)\s*$/.test(source.slice(Math.max(0, i - 40), i))) {
        css.push({ start: i + 1, end });
      } else {
        // html``, svg`` and plain templates can carry style attributes and colours too.
        other.push({ start: i + 1, end });
      }
      i = j + 1;
      continue;
    }
    i += 1;
  }
  return { css, other };
}

function lineStarts(source: string): number[] {
  const starts = [0];
  for (let i = 0; i < source.length; i += 1) {
    if (source.charAt(i) === "\n") starts.push(i + 1);
  }
  return starts;
}

function lineOf(starts: readonly number[], offset: number): number {
  let low = 0;
  let high = starts.length - 1;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if ((starts[mid] ?? 0) <= offset) low = mid;
    else high = mid - 1;
  }
  return low + 1;
}

/**
 * Scans one source file. `text` is the source as written; `file` is only copied into the findings.
 * Returns an empty list when every colour and length is a token or zero.
 */
export function scanLooseValues(source: string, file: string): Finding[] {
  const starts = lineStarts(source);
  const lines = source.split("\n");
  const { css, other } = findSpans(source);
  const findings: Finding[] = [];

  const report = (offset: number, match: string, reason: string) => {
    const line = lineOf(starts, offset);
    findings.push({
      file,
      line,
      text: (lines[line - 1] ?? "").trim(),
      reason: `${reason}: ${match}`,
    });
  };

  const scanColours = (body: string, base: number) => {
    for (const m of body.matchAll(HEX_COLOUR)) report(base + (m.index ?? 0), m[0], "hex colour");
    for (const m of body.matchAll(COLOUR_FUNCTION))
      report(base + (m.index ?? 0), m[0], "colour function");
  };

  for (const span of css) {
    const raw = source.slice(span.start, span.end);
    const body = blankOut(stripCssComments(raw), TOKEN_REFERENCE);
    scanColours(body, span.start);
    for (const m of body.matchAll(LENGTH)) {
      if (Number.parseFloat(m[1] ?? "") === 0) continue;
      report(span.start + (m.index ?? 0), m[0], "loose length");
    }
  }

  // Every other string or template: colours anywhere, and lengths only where they are styles:
  // a string that is only a length (`el.style.padding = "13px"`), or a `property: value`
  // declaration (a style="" attribute). Icon paths and viewBox values never match.
  for (const span of other) {
    const body = blankOut(source.slice(span.start, span.end), TOKEN_REFERENCE);
    scanColours(body, span.start);
    if (ONLY_LENGTH.test(body)) report(span.start, body.trim(), "loose length");
    for (const d of body.matchAll(DECLARATION)) {
      for (const m of (d[2] ?? "").matchAll(LENGTH)) {
        if (Number.parseFloat(m[1] ?? "") === 0) continue;
        report(
          span.start + (d.index ?? 0) + (d[0].length - (d[2] ?? "").length) + (m.index ?? 0),
          m[0],
          "loose length",
        );
      }
    }
  }

  return findings.sort((a, b) => a.line - b.line);
}

/** Every .ts file under frontend/src except frontend/src/design/, relative to root, with forward slashes. */
export function listScannedFiles(root: string): string[] {
  const base = "frontend/src";
  return readdirSync(join(root, base), { recursive: true, encoding: "utf8" })
    .map((entry) => `${base}/${entry.split(sep).join("/")}`)
    .filter((path) => path.endsWith(".ts") && !path.startsWith(`${base}/design/`))
    .sort();
}
