// Private data without the word list (threat T45): patterns that look like data of a real
// home or person, found in text. The functions here never return the matched text, only the
// line and the rule, so nothing a scan prints can contain the value. Entity ids are left out
// on purpose: too noisy.
//
// A net for mistakes, not a wall: a value written in an unusual way (an address split over two
// lines, a number spelled out) is not seen.

export const RULES = [
  "private-ipv4",
  "private-ipv6",
  "mac-address",
  "jwt-like-token",
  "coordinates",
  "email-address",
];

// Documentation and example values that are fine to write down.
const IPV4 = /(?<![\d.])(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})(?![\d]|\.\d)/g;
const IPV6 =
  /(?<![0-9A-Fa-f:])((?:f[cd][0-9a-f]{2}|fe[89ab][0-9a-f])(?::[0-9a-f]{0,4}){2,7})(?![0-9A-Fa-f:])/gi;
const MAC = /(?<![0-9A-Fa-f:-])(?:[0-9A-Fa-f]{2}[:-]){5}[0-9A-Fa-f]{2}(?![0-9A-Fa-f:-])/g;
const JWT = /eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{4,}/g;
const COORDS = /(?<![\d.])-?\d{1,3}\.\d{4,}\s*[,;]\s*-?\d{1,3}\.\d{4,}(?![\d])/g;
const EMAIL =
  /[A-Za-z0-9._%+-]+@([A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,})(?![A-Za-z0-9-])/g;

function privateIpv4(a, b) {
  if (a === 10) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 169 && b === 254) return true; // link-local
  if (a === 100 && b >= 64 && b <= 127) return true; // carrier-grade NAT
  return false;
}

function allowedEmailDomain(domain) {
  const d = domain.toLowerCase();
  return (
    /^example\.(com|org|net|invalid)$/.test(d) ||
    /(^|\.)example$/.test(d) ||
    /(^|\.)invalid$/.test(d) ||
    d === "users.noreply.github.com" ||
    d === "noreply.github.com"
  );
}

/**
 * @param {string} line one line of text
 * @returns {string[]} the rules that match the line (each at most once)
 */
export function rulesInLine(line) {
  const found = new Set();
  for (const m of line.matchAll(IPV4)) {
    const parts = m.slice(1, 5).map(Number);
    if (parts.every((n) => n <= 255) && privateIpv4(parts[0], parts[1])) found.add("private-ipv4");
  }
  if (IPV6.test(line)) found.add("private-ipv6");
  IPV6.lastIndex = 0;
  if (MAC.test(line)) found.add("mac-address");
  MAC.lastIndex = 0;
  if (JWT.test(line)) found.add("jwt-like-token");
  JWT.lastIndex = 0;
  if (COORDS.test(line)) found.add("coordinates");
  COORDS.lastIndex = 0;
  for (const m of line.matchAll(EMAIL)) {
    const local = m[0].slice(0, m[0].lastIndexOf("@"));
    if (local.toLowerCase() === "noreply" && allowedEmailDomain(m[1])) continue;
    if (allowedEmailDomain(m[1])) continue;
    found.add("email-address");
  }
  return [...found];
}

/**
 * @param {string} text
 * @param {Set<string>} [excepted] exact trimmed text of lines that are allowed (exceptions by
 *   exact file and line, chosen by the caller for this file)
 * @returns {{line: number, rule: string}[]} one entry per rule per line, never the matched text
 */
export function findInText(text, excepted = new Set()) {
  const out = [];
  const lines = text.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? "";
    if (excepted.has(line.trim())) continue;
    for (const rule of rulesInLine(line)) out.push({ line: i + 1, rule });
  }
  return out;
}

/** Exact exceptions: { file, line, reason } where line is the exact trimmed text of the whole line. */
export function exceptionProblems(exceptions) {
  const problems = [];
  for (const [index, e] of exceptions.entries()) {
    if (!e || typeof e.file !== "string" || typeof e.line !== "string" || e.line === "") {
      problems.push(`exception ${index}: needs file and line (the exact text of the line)`);
    } else if (typeof e.reason !== "string" || e.reason.trim() === "") {
      problems.push(`exception ${index} (${e.file}): the reason is missing`);
    }
  }
  return problems;
}
