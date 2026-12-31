// What the greeting and the summary tiles say, worked out from the model (docs/contracts/3.2-modules.md,
// sections 3 and 4). Pure. Every state and attribute is hostile input.
import { type Address, type FixedPage, roomAddress } from "../app/address.ts";
import { clip, readable, STATE_LIMIT, UNIT_LIMIT } from "../cards/base/state-text.ts";
import { shapeOf } from "../cards/history/periods.ts";
import { countedLights } from "../data/groups.ts";
import { meaning } from "../data/meaning.ts";
import { numberAttr } from "../data/number-attr.ts";
import { isLive, securitySummary } from "../data/security.ts";
import type { HomeModel, Item } from "../data/types.ts";
import { cleanName } from "../home/text.ts";
import { firstMessagesFor } from "../i18n/first.ts";
import { formatDateTime } from "../i18n/format-date.ts";
import { parseIsoInstant } from "../i18n/format-moment.ts";
import { formatReported } from "../i18n/format-reported.ts";
import type { Language } from "../i18n/messages.ts";
import { goingOn, meets } from "./going-on.ts";
import type { ModuleOptions } from "./options.ts";
import { MODULE_WORDS } from "./words.ts";

/** What the pages of the house show: hidden rooms and things are not in it. */
export function shownItems(model: HomeModel): readonly Item[] {
  const items: Item[] = [];
  for (const { roomIds } of model.floors)
    for (const id of roomIds) items.push(...(model.rooms.get(id)?.items ?? []));
  return items.concat(model.unassigned);
}

export interface Moment {
  readonly clock: string;
  readonly date: string;
  /** 0 to 23, in the time of Home Assistant. */
  readonly hour: number;
}

/** A time zone comes from Home Assistant and may be anything: one that nobody knows is that of the device. */
function format(language: string, zone: unknown, options: Intl.DateTimeFormatOptions, at: number) {
  try {
    if (typeof zone === "string")
      return new Intl.DateTimeFormat(language, { ...options, timeZone: zone }).format(at);
  } catch {
    // Not a zone.
  }
  return new Intl.DateTimeFormat(language, options).format(at);
}

export function momentOf(language: Language, at: number, zone: unknown): Moment {
  // British English writes 00:05 and 17:30: the clock of 24 hours, in both languages.
  const clock = format("en-GB", zone, { hour: "2-digit", minute: "2-digit" }, at);
  const date = format(
    language === "nl" ? "nl" : "en-GB",
    zone,
    { weekday: "long", day: "numeric", month: "long" },
    at,
  );
  return {
    clock,
    date: date.charAt(0).toUpperCase() + date.slice(1),
    hour: Number.parseInt(clock, 10),
  };
}

/** From 6, 12 and 18 o'clock. */
export const greetingOf = (language: Language, hour: number): string =>
  MODULE_WORDS[language].greetings[Math.floor(hour / 6)] ?? MODULE_WORDS[language].hello;

/** "7 °C, rain", with the unit of Home Assistant, of the first one that reports, or null when none does. */
export function weatherOf(
  model: HomeModel,
  ids: readonly string[],
  language: Language,
): string | null {
  const words = MODULE_WORDS[language].weather;
  for (const id of ids) {
    const item = model.items.get(id);
    if (item?.entity.domain !== "weather" || item.report !== "live") continue;
    const state = item.entity.state?.value ?? "";
    const word = Object.prototype.hasOwnProperty.call(words, state) ? words[state] : undefined;
    const degrees = numberAttr(item, "temperature", { min: -100, max: 150 });
    const unit = cleanName(item.entity.state?.attributes.get("temperature_unit"));
    const parts = [
      degrees === null
        ? ""
        : `${Math.round(degrees) || 0}${unit === null ? "\u00b0" : `\u00a0${clip(unit, UNIT_LIMIT)}`}`,
      word ?? "",
    ];
    const text = parts.filter(Boolean).join(", ");
    if (text !== "") return text.charAt(0).toUpperCase() + text.slice(1);
  }
  return null;
}

export interface Tile {
  readonly name: "climate" | "media" | "security" | "energy";
  /** Null: there is no such page yet, so the tile cannot be pressed. */
  readonly page: FixedPage | null;
  readonly text: string;
  /** Something needs a look. The text says so too. */
  readonly state: "alarm" | "attention" | null;
}

/** The tiles of a home. What the home does not have gets no tile, so none leads to an empty page. */
export function tilesOf(
  model: HomeModel,
  language: Language,
  energy: readonly string[],
): readonly Tile[] {
  const t = MODULE_WORDS[language];
  const first = firstMessagesFor(language);
  const live = isLive(model);
  const items = shownItems(model);
  const ofKind = (...kinds: readonly string[]) => items.filter(({ kind }) => kinds.includes(kind));
  const tiles: Tile[] = [];
  const add = (name: Tile["name"], text: string, state: Tile["state"] = null) =>
    tiles.push({
      name,
      page: name === "climate" || name === "security" ? name : null,
      text,
      state,
    });
  const silent = (all: readonly Item[]) => all.every(({ report }) => report !== "live");

  const thermostats = ofKind("climate");
  if (thermostats.length > 0) {
    const actions = thermostats
      .filter(({ report }) => report === "live")
      .map((item) => item.entity.state?.attributes.get("hvac_action"));
    const count = (...names: readonly string[]) =>
      actions.filter((action) => names.includes(action as string)).length;
    const parts = [
      [count("heating", "preheating"), t.heating] as const,
      [count("cooling"), t.cooling] as const,
      [count("drying"), t.drying] as const,
    ]
      .filter(([number]) => number > 0)
      .map(([number, word]) => word(number));
    // Only when every one of them says what it does.
    const known = actions.length === thermostats.length && actions.every(isText);
    add(
      "climate",
      !live
        ? first.notice.stale
        : silent(thermostats)
          ? t.silent
          : parts.length > 0
            ? parts.join(", ")
            : known
              ? t.noAction
              : t.thermostats(thermostats.length),
    );
  } else if (ofKind("temperature", "humidity", "fan").length > 0)
    add("climate", live ? t.measures : first.notice.stale);

  const players = ofKind("media");
  if (players.length > 0) {
    const playing = players.filter((item) => PLAYS.includes(meaning(item))).length;
    add(
      "media",
      !live
        ? first.notice.stale
        : silent(players)
          ? t.silent
          : playing > 0
            ? t.playing(playing)
            : t.nothingPlays,
    );
  }

  const summary = securitySummary(model);
  // floor-ok: silent is our own list, not a browser API
  const looks = summary.open.length + summary.silent.length;
  if (summary.state === "alarm") add("security", first.tile.alarm, "alarm");
  else if (summary.state === "attention") add("security", t.looks(looks), "attention");
  else if (summary.state === "unsure") add("security", first.tile.notKnown);
  else if (summary.state === "calm") add("security", t.calm);

  if (energy.length > 0) {
    const meter = energy
      .map((id) => model.items.get(id))
      .find((item) => item?.report === "live" && numberOf(item, language) !== null);
    add(
      "energy",
      !live ? first.notice.stale : meter ? (numberOf(meter, language) ?? "") : t.silent,
    );
  }
  return tiles;
}

const PLAYS: readonly string[] = ["playing", "buffering"];
const isText = (value: unknown) => typeof value === "string";

/** "1.2 kW", with the digits that the device reported, or null when it is no number. */
function numberOf(item: Item, language: Language): string | null {
  const number = formatReported(language, item.entity.state?.value ?? "");
  const unit = cleanName(item.entity.state?.attributes.get("unit_of_measurement"));
  return number === null || unit === null ? number : `${number} ${clip(unit, UNIT_LIMIT)}`;
}

/** What a thing says, in our word when there is one, else its own state as a text. */
export function saysOf(item: Item, language: Language, zone: unknown): string {
  const t = MODULE_WORDS[language];
  const raw = item.entity.state?.value;
  if (item.report !== "live" || raw === undefined) return t.silent;
  const going = goingOn(item);
  if (going !== null) return t.going[going];
  const number = numberOf(item, language);
  if (number !== null) return number;
  const at = parseIsoInstant(raw);
  if (at !== null) return formatDateTime(language, at, typeof zone === "string" ? zone : undefined);
  if (raw === "off") return t.off;
  return readable(raw) ?? cleanName(raw, STATE_LIMIT) ?? t.silent;
}

export interface NowLine {
  /** Empty: the row of the lamps. */
  readonly key: string;
  readonly name: string;
  readonly text: string;
  readonly to: Address | null;
  /** The thing whose history a tap opens. */
  readonly details: string | null;
}

/** What goes on, and the names of what does not say whether something does. */
export function nowOf(
  options: NonNullable<ModuleOptions["now"]>,
  model: HomeModel,
  language: Language,
): { readonly going: readonly NowLine[]; readonly unknown: readonly string[] } {
  const t = MODULE_WORDS[language];
  const going: NowLine[] = [];
  const unknown: string[] = [];
  const shown = new Set<string>();
  for (const { roomIds } of model.floors) for (const id of roomIds) shown.add(id);
  // An alarm has its own line above this. Here it would look like any other thing that goes on.
  const alarms = securitySummary(model).alarm;
  for (const row of options.rows) {
    const item = model.items.get(row.entity);
    const name = cleanName(row.title) ?? item?.name ?? cleanName(row.entity) ?? "";
    const shows = item?.report === "live" ? meets(item, row) : null;
    if (item === undefined || shows === null) {
      unknown.push(name);
      continue;
    }
    if (alarms.includes(item) || !shows) continue;
    const from = row.textFrom === undefined ? item : model.items.get(row.textFrom);
    const room = row.room ?? item.roomId;
    const { open } = row;
    going.push({
      key: row.key,
      name,
      text: from === undefined ? t.silent : saysOf(from, language, model.snapshot.timeZone),
      // Nothing leads to a room that is gone or hidden.
      to:
        open === "room"
          ? room !== null && shown.has(room)
            ? roomAddress(room)
            : null
          : open === undefined || open === "details"
            ? null
            : { page: open },
      details: open === "details" && shapeOf(item) !== null ? item.id : null,
    });
  }
  const lamps = options.lamps
    ? countedLights(shownItems(model), model).filter((item) => meaning(item) === "on").length
    : 0;
  if (lamps > 0)
    going.push({
      key: "",
      name: t.lamps(lamps),
      text: t.on,
      to: { page: "lamps" },
      details: null,
    });
  return { going, unknown };
}
