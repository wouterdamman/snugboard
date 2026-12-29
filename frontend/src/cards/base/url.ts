// Addresses from data (contract 1.3, section 7, threat T09). A picture address from Home
// Assistant (`entity_picture`, a media image, a camera) is hostile input: `javascript:`, another
// site, or a path on our own origin with side effects (`/api/webhook/<id>`, `/api/hassio_ingress/`)
// must never reach a `src`. `localUrl` is the one way to fill `src` from data, and it only says
// yes to four exact prefixes on our own origin with plain characters after them. It returns the
// text it was given, or null. It never rewrites, so what was checked is what is used.
// Data never fills `href` or `style`: the lint refuses both (scripts/html-sinks-url.mjs).

export const LOCAL_URL_PREFIXES = [
  "/api/camera_proxy/",
  "/api/media_player_proxy/",
  "/api/image/serve/",
  "/local/",
] as const;

/** The longest address that is looked at. A longer one costs nothing and gives null. */
export const LOCAL_URL_MAX_LENGTH = 2048;

// Path: letters, digits and `. _ ~ - /`, and `%` with two hex digits. Query (after the first
// `?`): also `= & + ,`. Nothing else: no space, backslash, colon, `@`, `#`, quote, angle
// bracket, non-ASCII or control character, and no second `?`.
const PATH = /^(?:[A-Za-z0-9._~\-/]|%[0-9A-Fa-f]{2})+$/;
const QUERY = /^(?:[A-Za-z0-9._~\-/=&+,]|%[0-9A-Fa-f]{2})*$/;

/** `%2e` (dot), `%2f` (slash), `%5c` (backslash) and `%25` (a second round of encoding). */
const FORBIDDEN_ESCAPES = new Set(["2e", "2f", "5c", "25"]);

/**
 * A percent-encoded byte that is a control character or not ASCII is refused. Called only after
 * PATH and QUERY passed, so every `%` is followed by two hex digits.
 */
function escapesAreFine(text: string): boolean {
  for (let i = text.indexOf("%"); i >= 0; i = text.indexOf("%", i + 1)) {
    const hex = text.slice(i + 1, i + 3).toLowerCase();
    const code = Number.parseInt(hex, 16);
    if (FORBIDDEN_ESCAPES.has(hex) || code < 0x20 || code > 0x7e) return false;
  }
  return true;
}

/** The checked address, or null. `value` may be anything: it is hostile input. */
export function localUrl(value: unknown): string | null {
  if (typeof value !== "string" || value.length > LOCAL_URL_MAX_LENGTH) return null;
  const prefix = LOCAL_URL_PREFIXES.find((p) => value.startsWith(p));
  if (prefix === undefined || value.length === prefix.length) return null;
  const question = value.indexOf("?");
  const path = question < 0 ? value : value.slice(0, question);
  const query = question < 0 ? null : value.slice(question + 1);
  if (path.length === prefix.length || !PATH.test(path)) return null;
  if (query !== null && !QUERY.test(query)) return null;
  if (!escapesAreFine(value)) return null;
  // The rest after the prefix: no empty segment ("//") and no "." or ".." segment.
  const segments = path.slice(prefix.length).split("/");
  for (let i = 0; i < segments.length; i += 1) {
    const segment = segments[i];
    if (segment === "." || segment === "..") return null;
    // A trailing slash is fine; an empty segment anywhere else is "//".
    if (segment === "" && i !== segments.length - 1) return null;
  }
  return value;
}
