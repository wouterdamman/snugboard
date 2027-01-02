// A date with a time through the browser's own functions (contract 1.3, section 10). Apart from
// format.ts, because the first load needs only numbers.
import { languageOf } from "./first.ts";
import { DASH } from "./format.ts";

const dateFormats = new Map<string, Intl.DateTimeFormat>();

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
