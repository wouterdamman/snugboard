// Helper for the motion guard test (decision 0008, contract section 4). Not a test: it is imported
// by unguarded-motion.test.ts. It looks only inside css`...` template literals.
import { readdirSync } from "node:fs";

export interface MotionFinding {
  readonly file: string;
  readonly line: number;
  readonly text: string;
}

// Only the no-preference media feature is a guard. `reduce` and other queries are not.
const GUARD_RE = /@media\s*\(\s*prefers-reduced-motion\s*:\s*no-preference\s*\)\s*\{/;
// Properties and at-rules that move something. `transition-*` and `animation-*` count too.
const MOTION_RE =
  /(?<![\w-])(?:transition|animation|scroll-behavior|will-change)(?:-[\w-]+)?\s*:|@(?:-webkit-)?keyframes\b/g;
const MOTION_ONLY_CALL_RE = /\bmotionOnly\s*\(\s*css`/g;

/** Replaces every character except a newline with a space, so offsets and line numbers hold. */
function blank(text: string): string {
  return text.replace(/[^\n]/g, " ");
}

function replaceRange(text: string, from: number, to: number, replacement: string): string {
  return text.slice(0, from) + replacement + text.slice(to);
}

/** Index of the backtick that closes the template literal opened at `open`. */
function literalEnd(source: string, open: number): number {
  let i = open + 1;
  while (i < source.length) {
    const ch = source.charAt(i);
    if (ch === "\\") {
      i += 2;
    } else if (ch === "`") {
      return i;
    } else if (ch === "$" && source.charAt(i + 1) === "{") {
      i = afterBraces(source, i + 1);
    } else {
      i += 1;
    }
  }
  return source.length;
}

/** Index just after the `}` that closes the `{` at `open`. */
function afterBraces(source: string, open: number): number {
  let depth = 0;
  for (let i = open; i < source.length; i += 1) {
    const ch = source.charAt(i);
    if (ch === "{") depth += 1;
    if (ch === "}") {
      depth -= 1;
      if (depth === 0) return i + 1;
    }
  }
  return source.length;
}

/** Index of the `}` that closes the `{` at `open`, or the last index when it is not closed. */
function closingBrace(text: string, open: number): number {
  const after = afterBraces(text, open);
  return Math.min(after - 1, text.length - 1);
}

/** Blanks every motionOnly(css`...`) call, the css inside it included. */
function blankMotionOnlyCalls(source: string): string {
  let masked = source;
  for (const match of source.matchAll(MOTION_ONLY_CALL_RE)) {
    const start = match.index;
    const open = start + match[0].length - 1;
    let close = literalEnd(source, open) + 1;
    while (/\s/.test(source.charAt(close))) close += 1;
    if (source.charAt(close) === ")") close += 1;
    masked = replaceRange(masked, start, close, blank(masked.slice(start, close)));
  }
  return masked;
}

/** Blanks comments and guarded blocks inside one literal body, then returns the cleaned body. */
function cleanBody(body: string): string {
  let text = body
    .replace(/\/\*[\s\S]*?\*\//g, (comment) => blank(comment))
    .replace(/^[ \t]*\/\/.*$/gm, (comment) => blank(comment));
  for (;;) {
    const guard = GUARD_RE.exec(text);
    if (!guard) break;
    const start = guard.index;
    const end = closingBrace(text, start + guard[0].length - 1) + 1;
    text = replaceRange(text, start, end, blank(text.slice(start, end)));
  }
  return text;
}

function lineOf(source: string, index: number): number {
  let line = 1;
  for (let i = 0; i < index; i += 1) {
    if (source.charAt(i) === "\n") line += 1;
  }
  return line;
}

/** Reports every motion property or at-rule that is not inside the no-preference guard. */
export function findUnguardedMotion(source: string, file: string): MotionFinding[] {
  const findings: MotionFinding[] = [];
  let masked = blankMotionOnlyCalls(source);
  const cssStart = /\bcss`/g;
  for (;;) {
    const start = cssStart.exec(masked);
    if (!start) break;
    const open = start.index + start[0].length - 1;
    const close = literalEnd(masked, open);
    const body = cleanBody(masked.slice(open + 1, close));
    for (const hit of body.matchAll(MOTION_RE)) {
      const index = open + 1 + hit.index;
      const line = lineOf(source, index);
      const text = (source.split("\n")[line - 1] ?? "").trim();
      findings.push({ file, line, text });
    }
    masked = replaceRange(masked, open + 1, close, body);
    cssStart.lastIndex = close + 1;
  }
  return findings;
}

/** Every .ts file under frontend/src except the motion tokens, as forward-slash paths from root. */
export function listMotionFiles(root: string): string[] {
  const entries = readdirSync(`${root}/frontend/src`, { recursive: true, encoding: "utf8" });
  return entries
    .map((entry) => `frontend/src/${entry.replace(/\\/g, "/")}`)
    .filter((file) => file.endsWith(".ts") && file !== "frontend/src/design/motion.ts")
    .sort();
}
