// Numbers and dates through the browser's own functions (contract 1.3, section
// 10). The language is always one of ours (`languageOf`), so a hostile `lang` cannot make `Intl`
// throw. Nothing here is built from data: a value that is not a finite number gives an en dash.
import { languageOf } from "./first.ts";

export const DASH = "\u2013";

const numberFormats = new Map<string, Intl.NumberFormat>();
const dateFormats = new Map<string, Intl.DateTimeFormat>();

/** A number with a fixed count of digits after the point (0 to 4), in the language of the page. */
export function formatNumber(language: string, value: number, digits = 0): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return DASH;
  const fraction = Number.isInteger(digits) ? Math.min(4, Math.max(0, digits)) : 0;
  const lang = languageOf(language);
  const key = `${lang}:${fraction}`;
  let format = numberFormats.get(key);
  if (format === undefined) {
    format = new Intl.NumberFormat(lang, {
      minimumFractionDigits: fraction,
      maximumFractionDigits: fraction,
    });
    numberFormats.set(key, format);
  }
  // A value that rounds to zero is zero: "-0" and "-0%" are never shown.
  return format.format(Number(value.toFixed(fraction)) === 0 ? 0 : value);
}

/**
 * Date and time in explicit fields, because the `dateStyle` option is newer than the floor
 * (Chrome 76). `zone` is a time zone name; one that the browser does not know is ignored.
 */
export function formatDateTime(language: string, ms: number, zone?: string): string {
  if (typeof ms !== "number" || !Number.isFinite(ms) || Number.isNaN(new Date(ms).getTime())) {
    return DASH;
  }
  const lang = languageOf(language);
  const key = `${lang}:${zone ?? ""}`;
  let format = dateFormats.get(key);
  if (format === undefined) {
    const fields: Intl.DateTimeFormatOptions = {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    };
    try {
      format = new Intl.DateTimeFormat(
        lang,
        zone === undefined ? fields : { ...fields, timeZone: zone },
      );
    } catch {
      format = new Intl.DateTimeFormat(lang, fields);
    }
    dateFormats.set(key, format);
  }
  return format.format(new Date(ms));
}
