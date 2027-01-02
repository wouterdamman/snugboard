// The state of an item that no other card draws, as a text a person reads (the fallback card,
// contract 1.4 to 1.7, section 5). In this order:
//   1. a state that Home Assistant defines for the domain (and class) gets our word;
//   2. a moment (a timestamp sensor, a button or scene that was used, a date, a time, an
//      input_datetime) is shown in the language and zone of the person, only for a complete ISO form;
//   3. a number of a sensor keeps the digits it was reported with;
//   4. any other text stays what it is, cleaned, and gets a capital and spaces only when the whole
//      text is snake case, and only when the result is not a word of ours that says closed, locked, clear or fine (a
//      sensor that says `closed` or `ok` must not read like our "Closed").
// It never says good or bad, and never gives an unknown state an icon or tone of its own.
import { domainKey } from "../../data/kinds.ts";
import { STATE_WORDS, type StateWord, stateWordOf } from "../../data/state-words.ts";
import type { Item } from "../../data/types.ts";
import { cleanName } from "../../home/text.ts";
import { formatDateTime } from "../../i18n/format-date.ts";
import {
  formatDate,
  formatTimeOfDay,
  formatWallClock,
  parseIsoDate,
  parseIsoInstant,
  parseIsoTime,
  parseWallClock,
} from "../../i18n/format-moment.ts";
import { formatReported } from "../../i18n/format-reported.ts";
import { messagesFor } from "../../i18n/index.ts";

/**
 * At most this many characters of a state are shown, counted in whole characters. A state of Home
 * Assistant is never longer, so a message can be read to its end.
 */
export const STATE_LIMIT = 255;
/** The same for a unit. */
export const UNIT_LIMIT = 12;

/** The first `limit` characters of a text, never cutting inside a character. */
export function clip(text: string, limit: number): string {
  const characters = Array.from(text);
  return characters.length <= limit ? text : `${characters.slice(0, limit).join("")}\u2026`;
}

/** Domains whose state is a number that a unit goes with. */
const NUMBER_DOMAINS: ReadonlySet<string> = new Set([
  "sensor",
  "number",
  "input_number",
  "counter",
]);

type MomentForm = "instant" | "date" | "time" | "input";
type Moment = { readonly form: MomentForm; readonly label: "lastUsed" | "lastEvent" | null };

/**
 * Domains whose state is a moment by definition. A button, a scene and an event say when they were
 * last used (core: `button/entity.py`, `scene/entity.py`, `event/entity.py`: the state is an ISO
 * time of the last press, activation or event), the others are the date or time itself.
 */
const MOMENTS: ReadonlyMap<string, Moment> = new Map([
  ["button", { form: "instant", label: "lastUsed" }],
  ["input_button", { form: "instant", label: "lastUsed" }],
  ["scene", { form: "instant", label: "lastUsed" }],
  ["event", { form: "instant", label: "lastEvent" }],
  ["date", { form: "date", label: null }],
  ["time", { form: "time", label: null }],
  ["datetime", { form: "instant", label: null }],
  ["input_datetime", { form: "input", label: null }],
]);

function deviceClassOf(item: Item): string | null {
  const value = item.entity.state?.attributes.get("device_class");
  return typeof value === "string" ? value.trim().toLowerCase() : null;
}

function momentOf(domain: string, deviceClass: string | null): Moment | null {
  const known = MOMENTS.get(domain);
  if (known !== undefined) return known;
  if (domain !== "sensor") return null;
  if (deviceClass === "timestamp" || deviceClass === "uptime")
    return { form: "instant", label: null };
  if (deviceClass === "date") return { form: "date", label: null };
  return null;
}

/** The moment as text, or null when the text is not a complete moment of that form. */
function momentText(moment: Moment, raw: string, language: string): string | null {
  const t = messagesFor(language).cards.fallback;
  let text: string | null = null;
  if (moment.form === "instant") {
    const at = parseIsoInstant(raw);
    text = at === null ? null : formatDateTime(language, at);
  } else if (moment.form === "date") {
    const at = parseIsoDate(raw);
    text = at === null ? null : formatDate(language, at);
  } else if (moment.form === "time") {
    const at = parseIsoTime(raw);
    text = at === null ? null : formatTimeOfDay(language, at);
  } else {
    // input_datetime: a date and a time, a date, or a time, as the helper is set up.
    const wall = parseWallClock(raw);
    const day = parseIsoDate(raw);
    const time = parseIsoTime(raw);
    if (wall !== null) text = formatWallClock(language, wall);
    else if (day !== null) text = formatDate(language, day);
    else if (time !== null) text = formatTimeOfDay(language, time);
  }
  if (text === null) return null;
  if (moment.label === "lastUsed") return t.lastUsed(text);
  return moment.label === "lastEvent" ? t.lastEvent(text) : text;
}

/**
 * Every word of ours that says something is closed, locked, armed, clear or fine, in both languages,
 * in lower case, and a few that are not ours. A text from a device that reads like one of these
 * keeps its own look. Written out, because only the words of one language are on the page; a test
 * compares this list with the words.
 */
export const APPROVAL_WORDS: ReadonlySet<string> = new Set([
  "ok",
  "okay",
  "fine",
  "safe",
  "secure",
  "good",
  "all clear",
  "healthy",
  "closed",
  "clear",
  "no motion",
  "locked",
  "not low",
  "disarmed",
  "armed, home",
  "armed, away",
  "armed, night",
  "armed, vacation",
  "armed, exceptions",
  "pending",
  "arming",
  "disarming",
  "triggered",
  "no problem",
  "no hazard",
  "up to date",
  "normal",
  "dry",
  "dicht",
  "niets gemeld",
  "geen beweging",
  "vergrendeld",
  "niet laag",
  "uit",
  "aan, thuis",
  "aan, weg",
  "aan, nacht",
  "aan, vakantie",
  "aan, uitzonderingen",
  "wacht",
  "gaat aan",
  "gaat uit",
  "afgegaan",
  "geen probleem",
  "geen gevaar",
  "bijgewerkt",
  "normaal",
  "droog",
]);

const SNAKE = /^[a-z]+(?:_[a-z]+)*$/;

/**
 * "not_running" as "Not running". Only when the whole raw text is lower case words joined by
 * underscores (no digits, capitals, spaces or other characters, so nothing changes its meaning),
 * and only when the result is not one of our words that say closed, locked, armed, clear or fine: then the text stays as it was.
 */
export function readable(raw: string): string | null {
  if (raw.length > STATE_LIMIT || !SNAKE.test(raw)) return null;
  const spaced = raw.replace(/_/g, " ");
  const text = spaced.charAt(0).toUpperCase() + spaced.slice(1);
  return APPROVAL_WORDS.has(text.toLowerCase()) ? null : text;
}

/** Our English words for a state that are not just its name in the code. A test compares them. */
const OTHER_NAMES: { readonly [W in StateWord]?: string } = {
  aboveHorizon: "above the horizon",
  belowHorizon: "below the horizon",
  lightningRainy: "thunder and rain",
  pouring: "pouring rain",
  rainy: "rain",
  snowy: "snow",
  snowyRainy: "sleet",
  windyVariant: "windy and cloudy",
  disconnected: "not connected",
  glassBreak: "glass breaking",
  lightDetected: "light",
};

/** The word that a state stands for, by our English word for it in lower case. */
export const BY_ENGLISH_WORD: ReadonlyMap<string, StateWord> = new Map(
  STATE_WORDS.map((word) => [
    OTHER_NAMES[word] ?? word.replace(/[A-Z]/g, (letter) => ` ${letter.toLowerCase()}`),
    word,
  ]),
);

/**
 * Our word in the language of the page for a raw state that reads exactly like one of our English
 * words ("idle" as "Rust" in Dutch), so a sensor that says `idle` never shows an English word in a
 * Dutch page. Null for any other text: a word that is not ours stays as the device said it.
 */
function ownWordFor(text: string, language: string): string | null {
  const key = BY_ENGLISH_WORD.get(text.toLowerCase());
  return key === undefined ? null : messagesFor(language).cards.states[key];
}

/** The state of an item as the text it is, followed by its unit. Empty when there is nothing to say. */
export function stateText(item: Item, language: string): string {
  const state = item.entity.state;
  if (state === null || typeof state.value !== "string") return "";
  const raw = state.value;
  const domain = domainKey(item.entity);
  const deviceClass = deviceClassOf(item);
  const t = messagesFor(language).cards;
  const unit = cleanName(state.attributes.get("unit_of_measurement"));
  const withUnit = (text: string) => (unit === null ? text : `${text} ${clip(unit, UNIT_LIMIT)}`);

  const word = stateWordOf(domain, deviceClass, raw);
  if (word !== null) return t.states[word];

  const moment = momentOf(domain, deviceClass);
  if (moment !== null) {
    const when = momentText(moment, raw, language);
    if (when !== null) return when;
  }
  if (NUMBER_DOMAINS.has(domain)) {
    const number = formatReported(language, raw);
    if (number !== null) return withUnit(number);
  }
  const clean = cleanName(raw, STATE_LIMIT);
  if (clean === null) return "";
  const spoken = readable(raw);
  const text = spoken === null ? clean : (ownWordFor(spoken, language) ?? spoken);
  return withUnit(text);
}
