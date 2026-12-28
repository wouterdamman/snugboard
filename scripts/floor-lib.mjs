// Browser floor check (decision 0008). The data comes from @mdn/browser-compat-data;
// every function here takes its input as an argument, so the checks are easy to test.
import bcd from "@mdn/browser-compat-data" with { type: "json" };

// The supported floor. Keys are the browser names used by browser-compat-data.
export const FLOOR = Object.freeze({
  chrome: "67",
  chrome_android: "67",
  webview_android: "67",
  edge: "79",
  firefox: "98",
  safari: "15.4",
  safari_ios: "15.4",
  samsunginternet_android: "9",
});

const isObject = (value) => value !== null && typeof value === "object";

/** Compares dotted versions part by part as numbers: "15.4" < "15.10". */
export function compareVersions(a, b) {
  const pa = a.split(".").map(Number);
  const pb = b.split(".").map(Number);
  const length = Math.max(pa.length, pb.length);
  for (let i = 0; i < length; i += 1) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (diff !== 0) return diff < 0 ? -1 : 1;
  }
  return 0;
}

// "≤79" counts as 79. "false" and "preview" mean not usable. true, null and
// anything else we do not understand count as "no version known".
function parseVersion(value) {
  if (value === false || value === "preview") return { kind: "never" };
  if (typeof value !== "string") return { kind: "unknown" };
  const match = /^≤?\s*(\d+(?:\.\d+)*)$/.exec(value.trim());
  return match ? { kind: "version", version: match[1] } : { kind: "unknown" };
}

/** The browsers of a `__compat.support` entry that are too new for the floor. */
export function unsupportedBrowsers(support, floor = FLOOR) {
  return Object.keys(floor).filter((browser) => browserTooNew(support?.[browser], floor[browser]));
}

function browserTooNew(entry, floorVersion) {
  const statements = (Array.isArray(entry) ? entry : [entry]).filter(isObject);
  // Flags, prefixed and alternative-name statements do not count for the floor.
  const eligible = statements.filter((s) => !s.flags && !s.prefix && !s.alternative_name);
  if (eligible.length === 0) return false;
  // A statement usable at the floor is added at or below it and not removed at or below it.
  // BCD can list an old statement that was removed and a newer one that replaces it
  // (Firefox outline: partial until 88, full from 88), so any usable statement counts.
  const usable = eligible.some((s) => {
    const added = parseVersion(s.version_added);
    if (added.kind === "never") return false;
    if (added.kind === "version" && compareVersions(added.version, floorVersion) > 0) return false;
    const removed = parseVersion(s.version_removed);
    return !(removed.kind === "version" && compareVersions(removed.version, floorVersion) <= 0);
  });
  return !usable;
}

/** True when any floor browser says the feature is too new. */
export function isUnsupportedAtFloor(support) {
  return unsupportedBrowsers(support).length > 0;
}

// Names that are not API names: private keys, symbols, and events.
function skipName(key) {
  return (
    key === "__compat" ||
    key.startsWith("_") ||
    key.startsWith("@") ||
    /_event$/.test(key) ||
    /\s/.test(key)
  );
}

function collectNames(node, map, recurse) {
  for (const [key, child] of Object.entries(node)) {
    if (skipName(key) || !isObject(child)) continue;
    if (child.__compat) {
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(child.__compat.support);
    }
    if (recurse) collectNames(child, map, recurse);
  }
}

// A name is banned only when every entry with that name is too new at the floor.
function bannedNames(map) {
  const out = new Map();
  for (const [name, supports] of map) {
    const per = supports.map((s) => unsupportedBrowsers(s));
    if (per.every((list) => list.length > 0)) {
      const union = Object.keys(FLOOR).filter((b) => per.some((list) => list.includes(b)));
      out.set(name, union);
    }
  }
  return out;
}

/** Builds the banned-name tables from a browser-compat-data object. */
export function buildIndex(data) {
  const js = new Map();
  collectNames(data.javascript.builtins, js, true);
  collectNames(data.api, js, true);
  const properties = new Map();
  collectNames(data.css.properties, properties, false);
  const selectors = new Map();
  collectNames(data.css.selectors, selectors, false);
  const atRules = new Map();
  collectNames(data.css["at-rules"], atRules, false);
  const functions = new Map();
  collectNames(data.css.types, functions, true);
  return {
    js: bannedNames(js),
    cssProperties: bannedNames(properties),
    cssSelectors: bannedNames(selectors),
    cssAtRules: bannedNames(atRules),
    cssFunctions: bannedNames(functions),
    // Flex gap (Chrome 84) is a sub-feature of gap; the special rule uses it.
    flexGap: unsupportedBrowsers(data.css.properties.gap?.flex_context?.__compat?.support),
  };
}

let cachedIndex;
/** The index from the installed browser-compat-data, built once. */
export function floorIndex() {
  cachedIndex ??= buildIndex(bcd);
  return cachedIndex;
}

// ---------------------------------------------------------------------------
// Scanning

const REGEX_AFTER_WORDS = new Set([
  "return",
  "typeof",
  "instanceof",
  "in",
  "of",
  "new",
  "delete",
  "void",
  "throw",
  "case",
  "do",
  "else",
  "yield",
  "await",
]);

// Blanks comments, strings and regex literals in TS source, keeps newlines and
// line numbers. Collects comments, and the bodies of css and html tagged templates.
function lexTs(text) {
  const out = [];
  const comments = [];
  const templates = [];
  const stack = [{ tpl: false, depth: 0, interp: false }];
  let line = 1;
  let regexOk = true;
  let i = 0;
  const n = text.length;

  const blankChunk = (chunk) => {
    for (const c of chunk) {
      if (c === "\n") {
        line += 1;
        out.push("\n");
      } else {
        out.push(" ");
      }
    }
  };

  while (i < n) {
    const top = stack[stack.length - 1];
    const ch = text[i];

    if (top.tpl) {
      if (ch === "`") {
        templates.push({ tag: top.tag, line: top.line, text: top.buf });
        stack.pop();
        out.push(" ");
        i += 1;
        regexOk = false;
      } else if (ch === "$" && text[i + 1] === "{") {
        top.buf += " ";
        stack.push({ tpl: false, depth: 0, interp: true });
        out.push(" ", " ");
        i += 2;
        regexOk = true;
      } else if (ch === "\\") {
        const next = text[i + 1] ?? "";
        top.buf += ch + next;
        blankChunk(ch + next);
        i += 2;
      } else {
        top.buf += ch;
        blankChunk(ch);
        i += 1;
      }
      continue;
    }

    if (ch === "\n") {
      line += 1;
      out.push("\n");
      i += 1;
      continue;
    }
    if (/\s/.test(ch)) {
      out.push(ch);
      i += 1;
      continue;
    }
    if (ch === "/" && text[i + 1] === "/") {
      const end = text.indexOf("\n", i);
      const stop = end < 0 ? n : end;
      comments.push({ line, text: text.slice(i, stop) });
      blankChunk(text.slice(i, stop));
      i = stop;
      continue;
    }
    if (ch === "/" && text[i + 1] === "*") {
      const end = text.indexOf("*/", i + 2);
      const stop = end < 0 ? n : end + 2;
      comments.push({ line, text: text.slice(i, stop) });
      blankChunk(text.slice(i, stop));
      i = stop;
      continue;
    }
    if (ch === '"' || ch === "'") {
      let j = i + 1;
      while (j < n && text[j] !== ch && text[j] !== "\n") {
        j += text[j] === "\\" ? 2 : 1;
      }
      const stop = j < n && text[j] === ch ? j + 1 : Math.min(j, n);
      blankChunk(text.slice(i, stop));
      i = stop;
      regexOk = false;
      continue;
    }
    if (ch === "`") {
      const tail = out.slice(-50).join("");
      const tagMatch = /(?:^|[^\w$.])(css|html)\s*$/.exec(tail);
      stack.push({ tpl: true, tag: tagMatch ? tagMatch[1] : null, line, buf: "" });
      out.push(" ");
      i += 1;
      continue;
    }
    if (ch === "/" && regexOk) {
      let j = i + 1;
      let inClass = false;
      while (j < n) {
        const c = text[j];
        if (c === "\\") {
          j += 2;
          continue;
        }
        if (c === "\n") break;
        if (inClass) {
          if (c === "]") inClass = false;
        } else if (c === "[") {
          inClass = true;
        } else if (c === "/") {
          break;
        }
        j += 1;
      }
      if (j < n && text[j] === "/") {
        j += 1;
        while (j < n && /[a-z]/i.test(text[j])) j += 1;
      }
      blankChunk(text.slice(i, j));
      i = j;
      regexOk = false;
      continue;
    }
    if (ch === "{") {
      top.depth += 1;
      out.push(ch);
      i += 1;
      regexOk = true;
      continue;
    }
    if (ch === "}") {
      if (top.interp && top.depth === 0) {
        stack.pop();
        out.push(" ");
        i += 1;
        regexOk = false;
        continue;
      }
      top.depth = Math.max(0, top.depth - 1);
      out.push(ch);
      i += 1;
      regexOk = true;
      continue;
    }
    if (/[A-Za-z_$]/.test(ch)) {
      let j = i + 1;
      while (j < n && /[\w$]/.test(text[j])) j += 1;
      const word = text.slice(i, j);
      out.push(word);
      i = j;
      regexOk = REGEX_AFTER_WORDS.has(word);
      continue;
    }
    if (/[0-9]/.test(ch)) {
      let j = i + 1;
      while (j < n && /[\w.]/.test(text[j])) j += 1;
      out.push(text.slice(i, j));
      i = j;
      regexOk = false;
      continue;
    }
    out.push(ch);
    i += 1;
    regexOk = !(ch === ")" || ch === "]");
  }
  return { code: out.join(""), comments, templates };
}

function makeLineOf(text, base) {
  const newlines = [];
  for (let i = 0; i < text.length; i += 1) {
    if (text.charCodeAt(i) === 10) newlines.push(i);
  }
  return (index) => {
    let lo = 0;
    let hi = newlines.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (newlines[mid] < index) lo = mid + 1;
      else hi = mid;
    }
    return base + lo;
  };
}

// floor-ok markers: a reason is required. Returns the lines that are exempt.
function floorOk(comments) {
  const ok = new Set();
  const problems = [];
  for (const comment of comments) {
    for (const m of comment.text.matchAll(/floor-ok:(.*)$/gm)) {
      const line = comment.line + (comment.text.slice(0, m.index).match(/\n/g)?.length ?? 0);
      const reason = m[1].replace(/\*\/\s*$/, "").trim();
      if (reason) {
        ok.add(line);
      } else {
        problems.push({
          line,
          name: "floor-ok",
          browsers: [],
          message: "floor-ok: needs a reason that says what the fallback is",
        });
      }
    }
  }
  return { ok, problems };
}

const newerMessage = (name, browsers) =>
  `${name} is newer than the browser floor (${browsers.join(", ")})`;

function finish(candidates, ok) {
  return candidates
    .filter((c) => !(ok.has(c.line) || ok.has(c.line - 1)))
    .map((c) => ({
      line: c.line,
      name: c.name,
      browsers: c.browsers,
      message: c.message ?? newerMessage(c.name, c.browsers),
    }));
}

const prevNonSpace = (s, i) => {
  let j = i - 1;
  while (j >= 0 && /\s/.test(s[j])) j -= 1;
  return j >= 0 ? s[j] : "";
};
const nextNonSpace = (s, i) => {
  let j = i;
  while (j < s.length && /\s/.test(s[j])) j += 1;
  return j < s.length ? s[j] : "";
};

// Keywords and TypeScript modifiers. They are never API names, so they are not reported.
const KEYWORDS = new Set([
  "try",
  "catch",
  "finally",
  "override",
  "static",
  "protected",
  "public",
  "private",
  "readonly",
  "abstract",
  "declare",
  "implements",
  "interface",
  "package",
  "super",
  "this",
  "new",
  "typeof",
  "void",
  "delete",
  "in",
  "of",
  "with",
  "yield",
  "await",
  "return",
  "import",
  "export",
  "default",
  "case",
  "switch",
  "break",
  "continue",
  "do",
  "while",
  "for",
  "if",
  "else",
  "throw",
  "var",
  "let",
  "const",
  "function",
  "class",
  "extends",
  "from",
  "as",
  "is",
  "keyof",
  "infer",
  "satisfies",
  "enum",
  "namespace",
  "module",
  "type",
  "async",
  "null",
  "true",
  "false",
  "undefined",
]);

// Names declared in the file: variables, functions, parameters, object keys,
// type members and class fields. A declared name is not reported, for bare
// identifiers or as a member, because the file defines its own meaning for it.
function declaredNames(code) {
  const names = new Set();
  const addParams = (list) => {
    for (const piece of list.split(",")) {
      const m = /^\s*(?:\.\.\.)?([A-Za-z_$][\w$]*)/.exec(piece);
      if (m) names.add(m[1]);
    }
  };
  for (const m of code.matchAll(
    /\b(?:const|let|var|function|class|interface|type|enum|namespace)\s+([A-Za-z_$][\w$]*)/g,
  )) {
    names.add(m[1]);
  }
  // Function parameters, with an optional generic list: function f<T>(a, b)
  for (const m of code.matchAll(/\bfunction\b\s*[\w$]*\s*(?:<[^()]*>)?\s*\(([^()]*)\)/g))
    addParams(m[1]);
  for (const m of code.matchAll(/\(([^()]*)\)\s*(?::\s*[^=;{()]+)?=>/g)) addParams(m[1]);
  for (const m of code.matchAll(/([A-Za-z_$][\w$]*)\s*=>/g)) names.add(m[1]);
  // Import bindings: import X, { a, b as c, type D } from, import * as ns from.
  for (const m of code.matchAll(/\bimport\s+([^;]*?)\s+from\b/g)) {
    for (const piece of m[1].replace(/[{}]/g, ",").split(",")) {
      const p = piece.trim().replace(/^type\s+/, "");
      const alias = /\bas\s+([A-Za-z_$][\w$]*)$/.exec(p);
      const id = alias ? alias[1] : /^[A-Za-z_$][\w$]*$/.test(p) ? p : null;
      if (id) names.add(id);
    }
  }
  for (const m of code.matchAll(
    /([A-Za-z_$][\w$]*)\s*(?:<[^()]*>)?\s*\(([^()]*)\)\s*(?::\s*[^{;=()]+)?\{/g,
  )) {
    names.add(m[1]);
    addParams(m[2]);
  }
  // Keys and members at the start of a statement or line: `name:`, `name?:`,
  // `name(...): T;` (interface method), `name = ` (class field).
  const modifiers =
    "(?:(?:readonly|static|override|protected|public|private|abstract|declare|async)\\s+)*";
  const key = new RegExp(
    `(?:^|[;{},\\n])[ \\t]*${modifiers}([A-Za-z_$][\\w$]*)\\??\\s*(?::|=(?!=)|\\([^\\n]*\\)\\s*(?::[^;{}\\n]*)?[;{])`,
    "g",
  );
  for (const m of code.matchAll(key)) names.add(m[1]);
  return names;
}

// A call of a method (x.name( or x?.name?.( or x.name<T>() is always checked.
const CALL_AFTER = /\s*(?:\?\.\s*)?(?:<[^()]*>\s*)?\(/y;

function scanTs(text, index, options) {
  const { code, comments, templates } = lexTs(text);
  const { ok, problems } = floorOk(comments);
  const lineOf = makeLineOf(code, 1);
  const candidates = [];
  const declared = declaredNames(code);

  // Member names: x.name and x?.name. A plain read (no call) is skipped when a file of ours
  // declares the name as a key, member or binding, because then the file defines its own meaning
  // for it. A call is never skipped, so x.at(0) and x.flatMap(f) are still reported.
  for (const m of code.matchAll(/(?:\?\.|(?<!\.)\.(?!\.))\s*([A-Za-z_$][\w$]*)/g)) {
    const name = m[1];
    if (!index.js.has(name)) continue;
    const end = m.index + m[0].length;
    CALL_AFTER.lastIndex = end;
    const isCall = CALL_AFTER.test(code);
    const declaredHere = declared.has(name) || options.declaredMembers.has(name);
    if (!isCall && declaredHere) continue;
    candidates.push({ line: lineOf(end - name.length), name, browsers: index.js.get(name) });
  }

  // Bare identifiers (globals), minus local declarations, keywords and object keys.
  for (const m of code.matchAll(/(?<![\w$#])[A-Za-z_$][\w$]*/g)) {
    const name = m[0];
    if (!index.js.has(name) || declared.has(name) || KEYWORDS.has(name)) continue;
    if (prevNonSpace(code, m.index) === ".") continue;
    const end = m.index + name.length;
    const prev = prevNonSpace(code, m.index);
    if (nextNonSpace(code, end) === ":" && (prev === "" || "{,(;[".includes(prev))) continue;
    candidates.push({ line: lineOf(m.index), name, browsers: index.js.get(name) });
  }

  const hits = finish(candidates, ok);
  for (const t of templates) {
    if (t.tag === "css") {
      hits.push(...scanCss(t.text, t.line, index));
    } else if (t.tag === "html") {
      for (const style of t.text.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)) {
        const bodyStart = style.index + style[0].indexOf(">") + 1;
        const startLine = t.line + (t.text.slice(0, bodyStart).match(/\n/g)?.length ?? 0);
        hits.push(...scanCss(style[1], startLine, index));
      }
    }
  }
  hits.push(...problems);
  return hits.sort((a, b) => a.line - b.line);
}

// Blanks comments and strings in CSS, keeps newlines.
function stripCss(text, startLine) {
  const out = [];
  const comments = [];
  let line = startLine;
  let i = 0;
  const n = text.length;
  const blank = (chunk) => {
    for (const c of chunk) {
      if (c === "\n") {
        line += 1;
        out.push("\n");
      } else {
        out.push(" ");
      }
    }
  };
  while (i < n) {
    const ch = text[i];
    if (ch === "/" && text[i + 1] === "*") {
      const end = text.indexOf("*/", i + 2);
      const stop = end < 0 ? n : end + 2;
      comments.push({ line, text: text.slice(i, stop) });
      blank(text.slice(i, stop));
      i = stop;
    } else if (ch === '"' || ch === "'") {
      let j = i + 1;
      while (j < n && text[j] !== ch && text[j] !== "\n") j += text[j] === "\\" ? 2 : 1;
      const stop = j < n && text[j] === ch ? j + 1 : Math.min(j, n);
      blank(text.slice(i, stop));
      i = stop;
    } else if (ch === "\n") {
      line += 1;
      out.push("\n");
      i += 1;
    } else {
      out.push(ch);
      i += 1;
    }
  }
  return { clean: out.join(""), comments };
}

// True when the position is inside a :not( ... ) group of the selector.
function insideNot(prelude, position) {
  for (const m of prelude.matchAll(/:not\(/g)) {
    const open = m.index + 4;
    let depth = 0;
    for (let j = open; j < prelude.length; j += 1) {
      if (prelude[j] === "(") depth += 1;
      else if (prelude[j] === ")") depth -= 1;
      if (depth === 0) {
        if (position > open && position < j) return true;
        break;
      }
    }
  }
  return false;
}

const SPECIAL_GAP = new Set(["gap", "row-gap", "column-gap"]);

function scanCss(text, startLine, index) {
  const { clean, comments } = stripCss(text, startLine);
  const { ok, problems } = floorOk(comments);
  const lineOf = makeLineOf(clean, startLine);
  const candidates = [];
  const frames = [];

  const atRule = (trimmed, at) => {
    const m = /^@([\w-]+)/.exec(trimmed);
    if (!m || !index.cssAtRules.has(m[1])) return;
    candidates.push({ line: lineOf(at), name: `@${m[1]}`, browsers: index.cssAtRules.get(m[1]) });
  };

  const selectorHits = (prelude, offset) => {
    for (const m of prelude.matchAll(/::?([A-Za-z][\w-]*)/g)) {
      const name = m[1];
      const at = m.index;
      if (name === "focus-visible") {
        // Chrome below 86 drops a whole selector list that has :focus-visible, so it is only
        // allowed inside :not(), as in :focus:not(:focus-visible) (decision 0008).
        if (!insideNot(prelude, at)) {
          candidates.push({
            line: lineOf(offset + at),
            name: ":focus-visible",
            browsers: index.cssSelectors.get("focus-visible") ?? [],
          });
        }
        continue;
      }
      if (index.cssSelectors.has(name)) {
        candidates.push({
          line: lineOf(offset + at),
          name: m[0],
          browsers: index.cssSelectors.get(name),
        });
      }
    }
  };

  const checkFlexGap = (frame) => {
    const flex = frame.decls.some((d) => {
      if (d.name !== "display") return false;
      const tokens = d.value
        .toLowerCase()
        .replace(/!\s*important/, "")
        .trim()
        .split(/\s+/);
      return tokens.includes("flex") || tokens.includes("inline-flex");
    });
    if (!flex) return;
    // Flex gap needs Chrome 84; grid gap is fine. Hard-coded because it is a sub-feature in BCD.
    for (const d of frame.decls) {
      if (!SPECIAL_GAP.has(d.name)) continue;
      candidates.push({
        line: d.line,
        name: d.name,
        browsers: index.flexGap,
        message: `${d.name} in a flex container is newer than the browser floor (${index.flexGap.join(", ")})`,
      });
    }
  };

  const statement = (stmt, offset) => {
    const trimmed = stmt.trim();
    if (!trimmed) return;
    const start = offset + (stmt.length - stmt.trimStart().length);
    if (trimmed.startsWith("@")) {
      atRule(trimmed, start);
      return;
    }
    const colon = stmt.indexOf(":");
    if (colon < 0) return;
    const name = stmt.slice(0, colon).trim();
    if (!/^-?[A-Za-z][\w-]*$/.test(name)) return;
    const value = stmt.slice(colon + 1);
    const line = lineOf(offset + stmt.indexOf(name));
    const frame = frames[frames.length - 1];
    if (frame) frame.decls.push({ name, value, line });
    if (index.cssProperties.has(name) && !SPECIAL_GAP.has(name)) {
      candidates.push({ line, name, browsers: index.cssProperties.get(name) });
    }
    for (const m of value.matchAll(/(?<![\w-])(-?[A-Za-z][\w-]*)\(/g)) {
      if (index.cssFunctions.has(m[1])) {
        candidates.push({
          line: lineOf(offset + colon + 1 + m.index),
          name: `${m[1]}()`,
          browsers: index.cssFunctions.get(m[1]),
        });
      }
    }
  };

  let stmtStart = 0;
  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i];
    if (ch === "{") {
      const prelude = clean.slice(stmtStart, i);
      const trimmed = prelude.trim();
      if (trimmed.startsWith("@")) {
        atRule(trimmed, stmtStart + (prelude.length - prelude.trimStart().length));
        frames.push({ kind: "at", decls: [] });
      } else {
        selectorHits(prelude, stmtStart);
        frames.push({ kind: "rule", decls: [] });
      }
      stmtStart = i + 1;
    } else if (ch === ";" || ch === "}") {
      statement(clean.slice(stmtStart, i), stmtStart);
      if (ch === "}") {
        const frame = frames.pop();
        if (frame?.kind === "rule") checkFlexGap(frame);
      }
      stmtStart = i + 1;
    }
  }
  statement(clean.slice(stmtStart), stmtStart);

  return [...finish(candidates, ok), ...problems];
}

/**
 * The names a TypeScript file declares as keys, members, bindings and variables. The floor check
 * passes the union over all our files as `declaredMembers`, so a member declared in one file and
 * read in another is not reported.
 */
export function declaredNamesIn(text) {
  return declaredNames(lexTs(text).code);
}

/**
 * Scans source text for APIs and CSS newer than the floor.
 * kind "ts" for TypeScript (css templates are scanned as CSS), "css" for stylesheets.
 * options.declaredMembers: names declared in any of our files (see declaredNamesIn).
 * Returns [{line, name, browsers, message}], sorted by line.
 */
export function scan(text, kind, index = floorIndex(), options = {}) {
  if (kind === "css") {
    return scanCss(text, 1, index).sort((a, b) => a.line - b.line);
  }
  if (kind === "ts") {
    return scanTs(text, index, { declaredMembers: options.declaredMembers ?? new Set() });
  }
  throw new Error(`scan: unknown kind "${kind}"`);
}

/**
 * Checks the entries of scripts/floor-node-only.json (shape only): an array of
 * { file, reason } with a .ts file and a non-empty reason, each file listed once.
 * Returns one message per problem.
 */
export function nodeOnlyProblems(list) {
  if (!Array.isArray(list)) return ["floor-node-only.json must be an array"];
  const problems = [];
  const seen = new Set();
  for (const [i, entry] of list.entries()) {
    const where = `entry ${i + 1}`;
    if (!isObject(entry) || typeof entry.file !== "string" || !entry.file.endsWith(".ts")) {
      problems.push(`${where}: needs a "file" that ends in .ts`);
      continue;
    }
    if (typeof entry.reason !== "string" || entry.reason.trim() === "") {
      problems.push(`${where} (${entry.file}): needs a non-empty "reason"`);
    }
    if (seen.has(entry.file)) problems.push(`${where}: ${entry.file} is listed twice`);
    seen.add(entry.file);
  }
  return problems;
}

/**
 * The listed Node-only files that a bundle includes. `metafile` is esbuild's metafile
 * (its inputs are keyed by path relative to the working directory).
 */
export function nodeOnlyLeaks(metafile, listed) {
  const bundled = new Set(Object.keys(metafile.inputs));
  return listed.filter((file) => bundled.has(file));
}
