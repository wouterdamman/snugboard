// What the greeting and the list Now say, worked out from the model (docs/contracts/3.2-modules.md,
// sections 3 and 4). Pure. Every state and attribute is hostile input.
import { type Address, roomAddress } from "../app/address.ts";
import { signOf } from "../cards/base/signs.ts";
import { clip, readable, STATE_LIMIT, UNIT_LIMIT } from "../cards/base/state-text.ts";
import { shapeOf } from "../cards/history/periods.ts";
import { countedLights } from "../data/groups.ts";
import { meaning } from "../data/meaning.ts";
import { numberAttr } from "../data/number-attr.ts";
import { securitySummary } from "../data/security.ts";
import type { HomeModel, Item } from "../data/types.ts";
import { cleanName } from "../home/text.ts";
import { firstMessagesFor } from "../i18n/first.ts";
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

/** "42 minutes" for what the screen shows as "42 min", or null when it is no length of time. */
export function spokenOf(item: Item, language: Language): string | null {
  const { value, attributes } = item.entity.state ?? {};
  const unit = attributes?.get("unit_of_measurement");
  const words = MODULE_WORDS[language].time;
  if (
    item.report !== "live" ||
    attributes?.get("device_class") !== "duration" ||
    typeof unit !== "string" ||
    !Object.prototype.hasOwnProperty.call(words, unit)
  )
    return null;
  const number = formatReported(language, value ?? "");
  return number && `${number} ${words[unit]?.[Number(value) === 1 ? 0 : 1]}`;
}

/** What a thing itself calls wrong. */
const TROUBLE: readonly unknown[] = ["problem", "error"];

export interface NowLine {
  /** Empty: the row of the lamps. */
  readonly key: string;
  readonly name: string;
  readonly text: string;
  /** The same in whole words, for a screen reader, when the text has a short form. */
  readonly spoken: string | null;
  readonly to: Address | null;
  /** The thing whose history a tap opens. */
  readonly details: string | null;
  readonly sign: Sign;
  /** It asks for a look: something that watches over the house stands open, or the thing says that it has a problem. */
  readonly warns: boolean;
}

/** What goes on, the warnings first, and the names of what does not say whether something does. */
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
  const { alarm: alarms, open: looks } = securitySummary(model);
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
    const spoken = from === undefined ? null : spokenOf(from, language);
    const whole = t.noShort.includes(
      String(from?.entity.state?.attributes.get("unit_of_measurement")),
    );
    const { open } = row;
    going.push({
      key: row.key,
      name,
      text:
        from === undefined
          ? t.silent
          : ((whole ? spoken : null) ?? saysOf(from, language, model.snapshot.timeZone)),
      spoken: whole ? null : spoken,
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
      warns: looks.includes(item) || TROUBLE.includes(goingOn(item)),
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
      spoken: null,
      to: { page: "lamps" },
      details: null,
      sign: "light",
      warns: false,
    });
  return {
    going: [...going.filter(({ warns }) => warns), ...going.filter(({ warns }) => !warns)],
    unknown,
  };
}
