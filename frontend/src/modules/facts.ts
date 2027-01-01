// What the greeting and the summary tiles say, worked out from the model (docs/contracts/3.2-modules.md,
// sections 3 and 4). Pure. Every state and attribute is hostile input.
import { type Address, type FixedPage, roomAddress } from "../app/address.ts";
import { signOf } from "../cards/base/signs.ts";
import { clip, readable, STATE_LIMIT, UNIT_LIMIT } from "../cards/base/state-text.ts";
import { shapeOf } from "../cards/history/periods.ts";
import { summariseRoom } from "../cards/room-state.ts";
import { countedLights } from "../data/groups.ts";
import { meaning } from "../data/meaning.ts";
import { numberAttr } from "../data/number-attr.ts";
import { isLive, securitySummary } from "../data/security.ts";
import type { HomeModel, Item } from "../data/types.ts";
import { cleanName, parseDecimal } from "../home/text.ts";
import { firstMessagesFor } from "../i18n/first.ts";
import { formatNumber } from "../i18n/format.ts";
import { formatDateTime } from "../i18n/format-date.ts";
import { parseIsoInstant } from "../i18n/format-moment.ts";
import { formatReported } from "../i18n/format-reported.ts";
import type { Language } from "../i18n/messages.ts";
import type { HOME_ICON_PATHS } from "../icons/home-paths.ts";
import { goingOn, meets } from "./going-on.ts";
import { clockOf, inZone } from "./greeting.ts";
import type { ModuleOptions, Sign } from "./options.ts";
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
}

export const momentOf = (language: Language, at: number, zone: unknown): Moment => {
  const date = inZone(
    language === "nl" ? "nl" : "en-GB",
    zone,
    { weekday: "long", day: "numeric", month: "long" },
    at,
  );
  return { clock: clockOf(at, zone), date: date.charAt(0).toUpperCase() + date.slice(1) };
};

/** The sign for what Home Assistant says about the weather. One that is not here has none. */
const SKIES: Readonly<Record<string, Sky>> = {
  "clear-night": "night",
  cloudy: "cloudy",
  fog: "foggy",
  hail: "snowy",
  lightning: "thunder",
  "lightning-rainy": "thunder",
  partlycloudy: "partly",
  pouring: "rainy",
  rainy: "rainy",
  snowy: "snowy",
  "snowy-rainy": "snowy",
  sunny: "sunny",
  windy: "windy",
  "windy-variant": "windy",
};
type Sky = Extract<
  keyof typeof HOME_ICON_PATHS,
  "night" | "cloudy" | "foggy" | "snowy" | "thunder" | "partly" | "rainy" | "sunny" | "windy"
>;

/** "7° rain" of the first one that reports, or null when none does. */
export function weatherOf(
  model: HomeModel,
  ids: readonly string[],
  language: Language,
): { readonly text: string; readonly sky: Sky | undefined } | null {
  const words = MODULE_WORDS[language].weather;
  for (const id of ids) {
    const item = model.items.get(id);
    if (item?.entity.domain !== "weather" || item.report !== "live") continue;
    const state = item.entity.state?.value ?? "";
    const known = Object.prototype.hasOwnProperty.call(words, state);
    const degrees = numberAttr(item, "temperature", { min: -100, max: 150 });
    const text = [
      degrees === null ? "" : `${Math.round(degrees) || 0}\u00b0`,
      (known && words[state]) || "",
    ]
      .filter(Boolean)
      .join(" ");
    if (text !== "") return { text, sky: known ? SKIES[state] : undefined };
  }
  return null;
}

export interface Tile {
  readonly name: "climate" | "media" | "security" | "energy";
  /** Null: there is no such page yet, so the tile cannot be pressed. */
  readonly page: FixedPage | null;
  readonly text: string;
  /** Something is on or needs a look. The text says so too. */
  readonly state: "alarm" | "attention" | "on" | null;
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
    add(
      "climate",
      !live
        ? first.notice.stale
        : silent(thermostats)
          ? t.silent
          : (degreesOf(model, thermostats, language) ?? t.thermostats(thermostats.length)),
    );
  } else if (ofKind("temperature", "humidity", "fan").length > 0)
    add("climate", live ? (degreesOf(model, [], language) ?? t.measures) : first.notice.stale);

  const players = ofKind("media");
  if (players.length > 0) {
    const plays = players.some((item) => PLAYS.includes(meaning(item)));
    add(
      "media",
      !live
        ? first.notice.stale
        : silent(players)
          ? t.silent
          : plays
            ? t.going.playing
            : t.nothingPlays,
      live && plays ? "on" : null,
    );
  }

  const summary = securitySummary(model);
  // floor-ok: silent is our own list, not a browser API
  const looks = summary.open.length + summary.silent.length;
  if (summary.state === "alarm") add("security", first.tile.alarm, "alarm");
  else if (summary.state === "attention")
    add(
      "security",
      // Only when all of it stands open. A lock or a sensor that is silent needs another word.
      summary.open.length === looks && summary.open.every(({ kind }) => OPENS_UP.includes(kind))
        ? t.open(looks)
        : t.looks(looks),
      "attention",
    );
  else if (summary.state === "unsure") add("security", first.tile.notKnown);
  // What is known, and no judgement: never that the house is safe.
  else if (summary.state === "calm")
    add("security", ofKind(...OPENS_UP).length > 0 ? t.open(0) : t.noAlarm);

  if (energy.length > 0) {
    const meter = energy
      .map((id) => model.items.get(id))
      .find((item) => item?.report === "live" && numberOf(item, language) !== null);
    add("energy", !live ? first.notice.stale : meter ? shortNumber(meter, language) : t.silent);
  }
  return tiles;
}

const PLAYS: readonly string[] = ["playing", "buffering"];
/** What stands open when it is open. */
const OPENS_UP: readonly string[] = ["door", "window", "garage_door", "gate"];

/**
 * "20.8°", or "18–22°" for the coldest and the warmest: of the thermostats, or else of the rooms as their
 * tiles say it. An average would be a number that nothing in the house measured.
 */
function degreesOf(
  model: HomeModel,
  thermostats: readonly Item[],
  language: Language,
): string | null {
  const known = (all: readonly (number | null)[]) =>
    all.filter((value): value is number => value !== null);
  let all = known(
    thermostats.map((item) =>
      item.report === "live"
        ? numberAttr(item, "current_temperature", { min: -100, max: 400 })
        : null,
    ),
  );
  if (all.length === 0)
    all = known(
      ([] as string[])
        .concat(...model.floors.map(({ roomIds }) => roomIds))
        .map((id) => summariseRoom(model.snapshot, id).temperature),
    );
  if (all.length === 0) return null;
  const [low, high] = [Math.min(...all), Math.max(...all)];
  const [from, to] = [Math.round(low) || 0, Math.round(high) || 0];
  return `${from === to ? formatNumber(language, all.length === 1 ? low : to, 1) : `${from}\u2013${to}`}\u00b0`;
}

/** A tile is small: one digit after the comma, and none from a hundred on. The sensor itself says it all. */
function shortNumber(item: Item, language: Language): string {
  const value = parseDecimal(item.entity.state?.value ?? "");
  const unit = cleanName(item.entity.state?.attributes.get("unit_of_measurement"));
  if (value === null) return numberOf(item, language) ?? "";
  const text = formatNumber(language, value, Math.abs(value) < 100 ? 1 : 0);
  return unit === null ? text : `${text}\u00a0${clip(unit, UNIT_LIMIT)}`;
}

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
  readonly sign: Sign;
}

/** What goes on, and the names of what does not say whether something does. */
export function nowOf(
  options: NonNullable<ModuleOptions["now"]>,
  model: HomeModel,
  language: Language,
): { readonly going: readonly NowLine[]; readonly unknown: readonly string[] } {
  const t = MODULE_WORDS[language];
  const first = firstMessagesFor(language);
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
      sign: row.icon ?? signOf(item),
    });
  }
  const lamps = options.lamps
    ? countedLights(shownItems(model), model).filter((item) => meaning(item) === "on").length
    : 0;
  if (lamps > 0)
    going.push({
      key: "",
      name: first.shell.lamps,
      text: t.lampsOn(lamps),
      to: { page: "lamps" },
      details: null,
      sign: "light",
    });
  return { going, unknown };
}
