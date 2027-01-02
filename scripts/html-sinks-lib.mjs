import { readFileSync } from "node:fs";
import { isLocalUrlBinding } from "./html-sinks-url.mjs";

// Second net for decision 0005, for what GritQL cannot see: text inside Lit templates, names
// written as template literals, setAttribute with a dangerous name, string timers and
// suppression comments for our security rules. A net for mistakes, not a wall: a name built at
// run time (`el[name]`) or code written to get around it is not caught.

// The names live in a JSON file so that this file does not trip the lint rule that bans them.
const { sinkNames: SINK_NAMES, urlAttributes: URL_ATTRS } = JSON.parse(
  readFileSync(new URL("./html-sinks-names.json", import.meta.url), "utf8"),
);

/** Remove comments, keep everything else (strings and templates) and keep line breaks. */
export function stripComments(text) {
  let out = "";
  let i = 0;
  const n = text.length;
  const templateStack = []; // brace depths of open ${ } inside templates
  let mode = "code";
  let depth = 0;
  let quote = "";
  while (i < n) {
    const c = text[i];
    const d = text[i + 1];
    if (mode === "code") {
      if (c === "/" && d === "/") {
        while (i < n && text[i] !== "\n") i++;
        continue;
      }
      if (c === "/" && d === "*") {
        i += 2;
        while (i < n && !(text[i] === "*" && text[i + 1] === "/")) {
          if (text[i] === "\n") out += "\n";
          i++;
        }
        i += 2;
        continue;
      }
      if (c === '"' || c === "'") {
        mode = "string";
        quote = c;
      } else if (c === "`") {
        mode = "template";
      } else if (c === "{") {
        depth++;
      } else if (c === "}") {
        if (templateStack.length && templateStack[templateStack.length - 1] === depth) {
          templateStack.pop();
          mode = "template";
        } else depth--;
      }
      out += c;
      i++;
    } else if (mode === "string") {
      out += c;
      if (c === "\\") {
        out += d ?? "";
        i += 2;
        continue;
      }
      if (c === quote) mode = "code";
      i++;
    } else {
      // template
      out += c;
      if (c === "\\") {
        out += d ?? "";
        i += 2;
        continue;
      }
      if (c === "`") mode = "code";
      else if (c === "$" && d === "{") {
        out += "{";
        i += 2;
        templateStack.push(depth);
        mode = "code";
        continue;
      }
      i++;
    }
  }
  return out;
}

/** Bodies of html`...` and svg`...` templates, with the line of their start. */
export function litTemplates(text) {
  const found = [];
  const re = /\b(?:html|svg)\s*`/g;
  for (;;) {
    const m = re.exec(text);
    if (!m) break;
    let i = re.lastIndex;
    let depth = 0; // inside ${ }
    const start = i;
    while (i < text.length) {
      const c = text[i];
      if (c === "\\") i += 2;
      else if (c === "$" && text[i + 1] === "{") {
        depth++;
        i += 2;
      } else if (c === "}" && depth > 0) {
        depth--;
        i++;
      } else if (c === "`" && depth === 0) break;
      else i++;
    }
    found.push({ body: text.slice(start, i), line: text.slice(0, start).split("\n").length });
    re.lastIndex = i + 1;
  }
  return found;
}

const lineOf = (text, index) => text.slice(0, index).split("\n").length;

// The three uses of browser storage (T10, T51): the screen choice of this device (contract 1.8) with the
// last look of a person (decision 0039), and which lists of Home a person folded on this device (decision
// 0055), in a file of its own because the first load does not need it, and when a tablet on the wall goes to rest
// (decision 0060), in two files: one that only looks whether it is on. Only these files, only localStorage, only
// reading and writing their own keys and removing the look, and only with the key written out as a plain string.
// Everything else that names browser storage is refused, as before.
export const STORAGE_FILE = "frontend/src/layout/device-store.ts";
export const FOLDS_FILE = "frontend/src/modules/kept-folds.ts";
export const REST_FILE = "frontend/src/modules/kept-rest.ts";
export const HEAR_REST_FILE = "frontend/src/app/hear-rest.ts";

// The one script address that is not a plain string (T36): the first file for an old browser loads
// the panel next to it. Only this file, and only an assignment that is written exactly like this. The
// check does not see what receives it, nor how often it stands there: a change of that file needs
// a review of its own. `panelAddress` accepts one exact shape, and `start` only our own origin.
export const START_SOURCE = "frontend/src/start.ts";
const START_LINE = /^\.src = panelAddress\(src\);/;
/**
 * The one place that gives a file to the browser: an address that the browser makes itself for text with
 * the type of JSON, so it is never a page or a script, and never another site (contract 2.7b).
 */
export const DOWNLOAD_SOURCE = "frontend/src/edit/download.ts";
const DOWNLOAD_LINE =
  /^\.href = URL\.createObjectURL\(new Blob\(\[text\], \{ type: "application\/json" \}\)\);/;
const STORAGE_CALLS = {
  [STORAGE_FILE]:
    /^\s*\.\s*(?:(?:getItem|setItem)\s*\(\s*(["'])snugboard\.(?:screen|look)\1|removeItem\s*\(\s*(["'])snugboard\.look\2)\s*[,)]/,
  [FOLDS_FILE]: /^\s*\.\s*(?:getItem|setItem)\s*\(\s*(["'])snugboard\.folds\1\s*[,)]/,
  [REST_FILE]: /^\s*\.\s*(?:getItem|setItem)\s*\(\s*(["'])snugboard\.rest\1\s*[,)]/,
  [HEAR_REST_FILE]: /^\s*\.\s*getItem\s*\(\s*(["'])snugboard\.rest\1\s*\)/,
};

/**
 * @param {string} rawText the source
 * @param {string} [file] the path from the root of the repository, with forward slashes
 * @returns {{line: number, message: string}[]}
 */
export function scan(rawText, file = "") {
  const text = stripComments(rawText);
  const problems = [];
  const add = (index, message) => problems.push({ line: lineOf(text, index), message });

  // 1. Lit templates: sink bindings and attributes with data, event handler attributes.
  for (const { body, line } of litTemplates(text)) {
    const base = line - 1;
    const addIn = (idx, message) =>
      problems.push({ line: base + body.slice(0, idx).split("\n").length, message });
    const sinks = new RegExp(`(?:^|[\\s"'])\\.?(${SINK_NAMES.join("|")})\\s*=`, "gi");
    for (const m of body.matchAll(sinks)) addIn(m.index, `${m[1]} binding in a template`);
    const urls = new RegExp(
      `(?:^|[\\s"'])\\.?(${URL_ATTRS.join("|")})\\s*=\\s*["']?[^>]*?\\$\\{`,
      "gi",
    );
    for (const m of body.matchAll(urls)) {
      // The one way for data into a picture: src=${localUrl(x)} on an <img> (html-sinks-url.mjs).
      if (isLocalUrlBinding(body, m.index)) continue;
      addIn(
        m.index,
        `${m[1]} binding with data in a template: use the checked helper, not a raw binding`,
      );
    }
    for (const m of body.matchAll(/(?:^|[\s"'])(on[a-z]+)\s*=/gi))
      addIn(m.index, `${m[1]} text attribute in a template: use @event bindings`);
  }

  // 2. Names written as strings or template literals in brackets.
  const bracket = new RegExp(
    `\\[\\s*["'\`](${[...SINK_NAMES, "write", "writeln"].join("|")})["'\`]\\s*\\]`,
    "g",
  );
  for (const m of text.matchAll(bracket)) add(m.index, `${m[1]} written as a key`);

  // 3. document.write on any document-like receiver.
  for (const m of text.matchAll(
    /\b(?:document|ownerDocument|contentDocument|doc)\s*\.\s*(write|writeln)\s*\(/g,
  ))
    add(m.index, `${m[1]} on a document`);

  // 4. setAttribute and setAttributeNS with a dangerous or non-literal name.
  for (const m of text.matchAll(/\.\s*setAttribute(NS)?\s*\(\s*([^,)]*?)\s*(?:,|\))/g)) {
    let arg = m[2] ?? "";
    if (m[1]) {
      // setAttributeNS(ns, name, value): the name is the second argument
      const after = text.slice(m.index ?? 0).match(/setAttributeNS\s*\(\s*[^,]*,\s*([^,)]*)/);
      arg = after?.[1]?.trim() ?? arg;
    }
    const literal = /^["'`]([^"'`]*)["'`]$/.exec(arg);
    if (!literal) add(m.index ?? 0, "setAttribute with a name that is not a plain string");
    else {
      const name = (literal[1] ?? "").toLowerCase();
      const local = name.split(":").pop() ?? name;
      if (name.startsWith("on") || URL_ATTRS.includes(local))
        add(m.index ?? 0, `setAttribute("${name}") is banned`);
    }
  }

  // 5. Timers: allow only a function expression, an arrow function or a plain identifier.
  // Not caught: an identifier that holds a string, or a string built elsewhere.
  for (const m of text.matchAll(/\b(setTimeout|setInterval)\s*\(\s*/g)) {
    const rest = text.slice((m.index ?? 0) + m[0].length, (m.index ?? 0) + m[0].length + 200);
    const ok =
      /^(async\s+)?function\b/.test(rest) ||
      /^(async\s*)?\([^)]*\)\s*(:[^=]*)?=>/.test(rest) ||
      /^(async\s+)?[A-Za-z_$][\w$]*\s*=>/.test(rest) ||
      /^[A-Za-z_$][\w$.]*\s*[,):]/.test(rest);
    if (!ok) add(m.index ?? 0, `${m[1]} with something that is not a function`);
  }

  // 5b. Direct assignment of an address or a style text, navigation, and a renamed template tag.
  // A plain string as the whole value is fine. `x.src === y` is a comparison, not an assignment.
  for (const m of text.matchAll(
    /\.\s*(src|href|action|formAction|cssText)\s*(?:\+|\|\||\?\?|&&)?=(?!=)(?!\s*(?:"[^"\n]*"|'[^'\n]*')\s*[;,)\n])/g,
  ))
    if (
      !(file === START_SOURCE && START_LINE.test(text.slice(m.index ?? 0))) &&
      !(file === DOWNLOAD_SOURCE && DOWNLOAD_LINE.test(text.slice(m.index ?? 0)))
    )
      add(m.index ?? 0, `${m[1]} assigned from data: use the checked helper`);
  for (const m of text.matchAll(
    /\blocation\s*=(?!=)|\blocation\s*\.\s*(?:assign|replace)\s*\(|\bwindow\s*\.\s*open\s*\(/g,
  ))
    add(m.index ?? 0, "navigation from code: use the checked helper");
  for (const m of text.matchAll(/\b(?:html|svg)\s+as\s+(?!html\b|svg\b)[\w$]+/g))
    add(m.index ?? 0, "html and svg may not be renamed: this check looks for their names");

  // 6. Suppressions. Only one named rule outside our security rules may be suppressed, so
  // `biome-ignore lint:` (every rule at once) is refused too.
  for (const m of rawText.matchAll(/biome-ignore\b(?!-)([^\n]*)/g))
    if (!/^\s+lint\/(?!plugin\b|security\b)\w+\/\w+/.test(m[1] ?? ""))
      problems.push({
        line: lineOf(rawText, m.index ?? 0),
        message: "a suppression must name one rule, and never a security rule",
      });
  for (const m of rawText.matchAll(
    /biome-ignore(?:-all|-start)?[^\n]*(?:plugin|security|noRestrictedImports|noGlobalEval)/g,
  ))
    problems.push({
      line: lineOf(rawText, m.index ?? 0),
      message: "suppression of a security rule",
    });
  for (const m of rawText.matchAll(/biome-ignore-(?:all|start)\b/g))
    problems.push({
      line: lineOf(rawText, m.index ?? 0),
      message: "a file-wide or range suppression is not allowed",
    });

  // 7. Reading the login of Home Assistant (T10, decision 0005 net). The panel gets what it needs
  // through the hass object's data and services; the token and the browser storage are not
  // ours to read. The only exceptions are in STORAGE_CALLS.
  for (const m of text.matchAll(/\.\s*auth\b/g)) add(m.index ?? 0, "reading .auth (the login)");
  for (const m of text.matchAll(/\[\s*["'`]auth["'`]\s*\]/g))
    add(m.index ?? 0, 'reading ["auth"] (the login)');
  for (const m of text.matchAll(/\{[^{}]*\bauth\b[^{}]*\}/g))
    add(m.index ?? 0, "auth in braces: destructuring the login, or a key called auth");
  for (const m of text.matchAll(/\b(accessToken|access_token|refresh_token|hassTokens)\b/g))
    add(m.index ?? 0, `${m[1]}: the login tokens are not ours to read`);
  const storageCall = Object.hasOwn(STORAGE_CALLS, file) ? STORAGE_CALLS[file] : null;
  for (const m of text.matchAll(/\b(localStorage|sessionStorage|indexedDB)\b/g)) {
    const after = text.slice((m.index ?? 0) + m[0].length);
    if (storageCall !== null && m[1] === "localStorage" && storageCall.test(after)) continue;
    add(
      m.index ?? 0,
      storageCall !== null
        ? `${m[1]}: this file may only call getItem or setItem on localStorage with its own keys, or removeItem with "snugboard.look"`
        : `${m[1]}: browser storage is only used in ${STORAGE_FILE}, ${FOLDS_FILE}, ${REST_FILE} and ${HEAR_REST_FILE}`,
    );
  }
  // In a storage file the name of the storage may not be built or reached by a key.
  if (storageCall !== null)
    for (const m of text.matchAll(/\b(?:window|globalThis|self)\s*\[/g))
      add(m.index ?? 0, "computed access on the global object in the storage file");
  for (const m of text.matchAll(/\bdocument\s*\.\s*cookie\b|\[\s*["'`]cookie["'`]\s*\]/g))
    add(m.index ?? 0, "document.cookie is not used");

  const seen = new Set();
  return problems.filter((p) => {
    const key = `${p.line}:${p.message}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** Every grit rule file must be listed in the biome config, or a rule could be dropped silently. */
export function unlistedPlugins(grits, biomeJsonText) {
  const plugins = JSON.parse(biomeJsonText).plugins ?? [];
  return grits.filter((g) => !plugins.includes(`./${g}`));
}
