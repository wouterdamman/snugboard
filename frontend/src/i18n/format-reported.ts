// A number the way a device reported it, in the language of the person: the same digits, only the
// separators and grouping change. Nothing is rounded: "21.50" stays "21.50" and "3.14159" keeps its
// five digits. A number with more than 15 digits cannot be held exactly, so it stays as text (null).
import { languageOf } from "./first.ts";

/** A plain decimal without a leading zero: `0`, `-3`, `21.50`. No exponent, no hex, no separators. */
const PLAIN = /^[+-]?(0|[1-9]\d*)(?:\.(\d+))?$/;
const MAX_DIGITS = 15;
const MAX_INPUT = 40;

const formats = new Map<string, Intl.NumberFormat>();

export function formatReported(language: string, text: string): string | null {
  if (typeof text !== "string" || text.length > MAX_INPUT) return null;
  const match = PLAIN.exec(text);
  if (match === null) return null;
  const fraction = match[2] ?? "";
  const digits = text.replace(/\D/g, "").length;
  if (digits > MAX_DIGITS) return null;
  const value = Number(text);
  if (!Number.isFinite(value)) return null;
  const lang = languageOf(language);
  const key = `${lang}:${fraction.length}`;
  let format = formats.get(key);
  if (format === undefined) {
    format = new Intl.NumberFormat(lang, {
      minimumFractionDigits: fraction.length,
      maximumFractionDigits: fraction.length,
    });
    formats.set(key, format);
  }
  // "-0" and "-0.00" are zero, and zero has no sign.
  return format.format(value === 0 ? 0 : value);
}
