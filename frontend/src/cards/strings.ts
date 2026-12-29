// Words of the sample tile, in English and Dutch. Every state has a word (decision 0003 and the
// design guide: alarm and signals never rely on colour alone).
export type Language = "en" | "nl";

export interface TileStrings {
  readonly on: (count: number) => string;
  readonly off: string;
  readonly attention: string;
  readonly checkSensor: string;
  readonly alarm: string;
  readonly unavailable: string;
  readonly loading: string;
  readonly empty: string;
  readonly stale: string;
  readonly offline: string;
  readonly unnamed: string;
  readonly failed: string;
  /** Some lights did not switch: short for the tile, long for a screen reader. */
  readonly failedSome: (failed: number, total: number) => string;
  readonly failedSomeLong: (failed: number, total: number) => string;
  /** Shown from the tap on the lamp until every light answered. */
  readonly switching: string;
  /** Only for a screen reader, which would otherwise read a dash and a bare percentage. */
  readonly noTemperature: string;
  readonly humidity: string;
  /** The label of the lamp button: what it does, with the room name. */
  readonly lightsOff: (room: string) => string;
  readonly lightsOn: (room: string) => string;
}

const en: TileStrings = {
  on: (count) => `${count} on`,
  off: "Off",
  attention: "Open",
  checkSensor: "Check sensor",
  alarm: "Alarm",
  unavailable: "Unavailable",
  loading: "Loading",
  empty: "Empty",
  stale: "Old data",
  offline: "Offline",
  unnamed: "Room",
  failed: "Could not switch",
  failedSome: (failed, total) => `${failed} of ${total} failed`,
  failedSomeLong: (failed, total) => `${failed} of ${total} lights did not switch`,
  switching: "Switching",
  noTemperature: "No temperature",
  humidity: "Humidity",
  lightsOff: (room) => `Turn off the lights in ${room}`,
  lightsOn: (room) => `Turn on the lights in ${room}`,
};

const nl: TileStrings = {
  on: (count) => `${count} aan`,
  off: "Uit",
  attention: "Open",
  checkSensor: "Controleer sensor",
  alarm: "Alarm",
  // Short on purpose: "Niet beschikbaar" is cut off in a tile (placeholder, see the design guide).
  unavailable: "Geen data",
  loading: "Laden",
  empty: "Leeg",
  stale: "Oude gegevens",
  offline: "Offline",
  unnamed: "Kamer",
  failed: "Schakelen mislukt",
  failedSome: (failed, total) => `${failed} van ${total} mislukt`,
  failedSomeLong: (failed, total) => `${failed} van ${total} lampen niet geschakeld`,
  switching: "Schakelt",
  noTemperature: "Geen temperatuur",
  humidity: "Luchtvochtigheid",
  lightsOff: (room) => `Zet de lampen in ${room} uit`,
  lightsOn: (room) => `Zet de lampen in ${room} aan`,
};

export function stringsFor(language: string | undefined): TileStrings {
  return language === "nl" ? nl : en;
}
