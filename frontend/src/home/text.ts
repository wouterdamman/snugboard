// Text from Home Assistant is hostile input (threat model T08). The two helpers here are shared by
// the real source and by the model, which do not otherwise know each other.

/** The longest name that is kept, in characters (code points). */
export const MAX_NAME_LENGTH = 80;

/** What is looked at of a name. A longer text is cut first, so a name of megabytes costs nothing. */
const MAX_NAME_INPUT = 10_000;

/** The longest entity id, as in Home Assistant. */
export const MAX_ID_LENGTH = 255;

/**
 * Removed, not replaced: control characters and format characters (Unicode categories Cc and Cf).
 * That is the direction characters (marks, embeddings, overrides, isolates), the zero-width ones,
 * the soft hyphen, the byte order mark and the invisible tag characters. A right-to-left override
 * can turn "locked" into "dekcol".
 */
const INVISIBLE = /[\p{Cc}\p{Cf}]/gu;

/** A mark, a variation selector or a skin tone: it belongs to the character before it. */
const CLINGS = /^(?:\p{M}|\ufe0f|[\u{1f3fb}-\u{1f3ff}])/u;

/**
 * A name that is safe to show as text: no control, direction or zero-width characters, every run
 * of white space turned into one space, and at most `limit` characters, never cut inside a
 * character (a surrogate pair, or a letter and its accent). A lone surrogate is removed. Returns
 * null for anything that is not text, or when nothing is left: the caller then picks a word.
 */
export function cleanName(value: unknown, limit = MAX_NAME_LENGTH): string | null {
  if (typeof value !== "string") return null;
  const text = value
    .slice(0, MAX_NAME_INPUT)
    // Tabs and line breaks are white space, not nothing: "a<tab>b" is two words.
    .replace(/\s+/g, " ")
    .replace(INVISIBLE, "")
    .replace(/ {2,}/g, " ")
    .trim();
  const kept: string[] = [];
  for (const character of text) {
    const lone = character.length === 1 && character >= "\ud800" && character <= "\udfff";
    if (lone) continue;
    if (kept.length === limit) {
      // Cut. A mark right after the cut belongs to the last character, so that one goes too.
      if (CLINGS.test(character)) kept.pop();
      break;
    }
    kept.push(character);
  }
  const name = kept.join("").trim();
  return name === "" ? null : name;
}

/** A Home Assistant entity id: `domain.object_id`, lower case, digits and underscores. */
const ENTITY_ID = /^[a-z0-9_]+\.[a-z0-9_]+$/;

export function isEntityId(value: unknown): value is string {
  return typeof value === "string" && value.length <= MAX_ID_LENGTH && ENTITY_ID.test(value);
}

/** A plain decimal number, at most 20 characters: no hex, no exponent, no empty text. */
const DECIMAL = /^[+-]?\d+(\.\d+)?$/;
const MAX_NUMBER_LENGTH = 20;

/**
 * The number in a state, or null when it is not a plain decimal. A state is hostile input:
 * `Number("")` is 0, `Number("0x1F")` is 31 and `Number("1e308")` is 309 digits long.
 */
export function parseDecimal(text: unknown): number | null {
  if (typeof text !== "string" || text.length > MAX_NUMBER_LENGTH || !DECIMAL.test(text)) {
    return null;
  }
  const value = Number(text);
  return Number.isFinite(value) ? value : null;
}
