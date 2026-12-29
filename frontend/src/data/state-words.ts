// Which of our words a state stands for, for the entities that no other card draws (the fallback
// card, contract 1.4 to 1.7, section 5). The states are the ones that Home Assistant defines per
// domain, and per device class for a binary sensor; every table says in a comment where the fact
// comes from (core 2026.11.0 and 2026.12.3, `homeassistant/components/<domain>/strings.json`, the
// `entity_component` section, and `homeassistant/strings.json` for the shared words; the two tags
// agree). Only the states are taken from there. The words are ours, in `cards.states`. Maps, never
// plain objects: a state such as `__proto__` must not find anything. No guess from a name.
export const STATE_WORDS = [
  "on",
  "off",
  "open",
  "closed",
  "opening",
  "closing",
  "stopped",
  "home",
  "away",
  "active",
  "idle",
  "paused",
  "error",
  "docked",
  "mowing",
  "returning",
  "aboveHorizon",
  "belowHorizon",
  "upToDate",
  "updateAvailable",
  "eco",
  "electric",
  "gas",
  "heatPump",
  "highDemand",
  "performance",
  "clearNight",
  "cloudy",
  "exceptional",
  "fog",
  "hail",
  "lightning",
  "lightningRainy",
  "partlyCloudy",
  "pouring",
  "rainy",
  "snowy",
  "snowyRainy",
  "sunny",
  "windy",
  "windyVariant",
  "low",
  "normal",
  "charging",
  "notCharging",
  "cold",
  "hot",
  "connected",
  "disconnected",
  "detected",
  "clear",
  "glassBreak",
  "noLight",
  "lightDetected",
  "locked",
  "unlocked",
  "dry",
  "wet",
  "moving",
  "notMoving",
  "unplugged",
  "pluggedIn",
  "problem",
  "noProblem",
  "running",
  "notRunning",
  "hazard",
  "noHazard",
  "tampering",
] as const;

export type StateWord = (typeof STATE_WORDS)[number];

type Table = ReadonlyMap<string, StateWord>;

function table(...entries: [string, StateWord][]): Table {
  return new Map(entries);
}

const ON_OFF = table(["on", "on"], ["off", "off"]);
/** valve and cover: strings.json `entity_component._.state`. */
const COVERING = table(
  ["open", "open"],
  ["closed", "closed"],
  ["opening", "opening"],
  ["closing", "closing"],
  ["stopped", "stopped"],
);
/** person and device_tracker: a zone name is any other text. */
const HOME_AWAY = table(["home", "home"], ["not_home", "away"]);

/** The states of a domain. A domain that is not here has no states that Home Assistant defines. */
const BY_DOMAIN: ReadonlyMap<string, Table> = new Map([
  // Both on and off: automation, calendar, humidifier, input_boolean, remote, schedule, script, siren.
  ["automation", ON_OFF],
  ["calendar", ON_OFF],
  ["humidifier", ON_OFF],
  ["input_boolean", ON_OFF],
  ["remote", ON_OFF],
  ["schedule", ON_OFF],
  ["script", ON_OFF],
  ["siren", ON_OFF],
  ["valve", COVERING],
  ["cover", COVERING],
  ["person", HOME_AWAY],
  ["device_tracker", HOME_AWAY],
  [
    "group",
    table(
      ["closed", "closed"],
      ["open", "open"],
      ["locked", "locked"],
      ["unlocked", "unlocked"],
      ["home", "home"],
      ["not_home", "away"],
      ["on", "on"],
      ["off", "off"],
      ["ok", "noProblem"],
      ["problem", "problem"],
    ),
  ],
  ["sun", table(["above_horizon", "aboveHorizon"], ["below_horizon", "belowHorizon"])],
  ["timer", table(["active", "active"], ["idle", "idle"], ["paused", "paused"])],
  ["update", table(["on", "updateAvailable"], ["off", "upToDate"])],
  [
    "water_heater",
    table(
      ["eco", "eco"],
      ["electric", "electric"],
      ["gas", "gas"],
      ["heat_pump", "heatPump"],
      ["high_demand", "highDemand"],
      ["off", "off"],
      ["performance", "performance"],
    ),
  ],
  [
    "lawn_mower",
    table(
      ["docked", "docked"],
      ["error", "error"],
      ["idle", "idle"],
      ["mowing", "mowing"],
      ["paused", "paused"],
      ["returning", "returning"],
    ),
  ],
  [
    "weather",
    table(
      ["clear-night", "clearNight"],
      ["cloudy", "cloudy"],
      ["exceptional", "exceptional"],
      ["fog", "fog"],
      ["hail", "hail"],
      ["lightning", "lightning"],
      ["lightning-rainy", "lightningRainy"],
      ["partlycloudy", "partlyCloudy"],
      ["pouring", "pouring"],
      ["rainy", "rainy"],
      ["snowy", "snowy"],
      ["snowy-rainy", "snowyRainy"],
      ["sunny", "sunny"],
      ["windy", "windy"],
      ["windy-variant", "windyVariant"],
    ),
  ],
]);

const pair = (off: StateWord, on: StateWord): Table => table(["off", off], ["on", on]);

/**
 * Binary sensors by device class: `binary_sensor/strings.json`, `entity_component.<class>.state`.
 * Our words never say safe: `safety` is "no hazard", and `problem` off is "no problem".
 */
const BY_CLASS: ReadonlyMap<string, Table> = new Map([
  ["battery", pair("normal", "low")],
  ["battery_charging", pair("notCharging", "charging")],
  ["carbon_monoxide", pair("clear", "detected")],
  ["cold", pair("normal", "cold")],
  ["connectivity", pair("disconnected", "connected")],
  ["door", pair("closed", "open")],
  ["garage_door", pair("closed", "open")],
  ["gas", pair("clear", "detected")],
  ["glass_break", pair("clear", "glassBreak")],
  ["heat", pair("normal", "hot")],
  ["light", pair("noLight", "lightDetected")],
  ["lock", pair("locked", "unlocked")],
  ["moisture", pair("dry", "wet")],
  ["motion", pair("clear", "detected")],
  ["moving", pair("notMoving", "moving")],
  ["occupancy", pair("clear", "detected")],
  ["opening", pair("closed", "open")],
  ["plug", pair("unplugged", "pluggedIn")],
  ["power", pair("off", "on")],
  ["presence", pair("away", "home")],
  ["problem", pair("noProblem", "problem")],
  ["running", pair("notRunning", "running")],
  ["safety", pair("noHazard", "hazard")],
  ["smoke", pair("clear", "detected")],
  ["sound", pair("clear", "detected")],
  ["tamper", pair("clear", "tampering")],
  ["update", pair("upToDate", "updateAvailable")],
  ["vibration", pair("clear", "detected")],
  ["window", pair("closed", "open")],
]);

/**
 * The word for a state, or null when Home Assistant does not define this state for the domain (and
 * class). `domain` and `deviceClass` are the plain, lower case forms; a binary sensor of a class
 * that we do not know has on and off, and no more.
 */
export function stateWordOf(
  domain: string,
  deviceClass: string | null,
  state: string,
): StateWord | null {
  if (domain === "binary_sensor") {
    const byClass = deviceClass === null ? undefined : BY_CLASS.get(deviceClass);
    return (byClass ?? ON_OFF).get(state) ?? null;
  }
  return BY_DOMAIN.get(domain)?.get(state) ?? null;
}
