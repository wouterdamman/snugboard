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
};

const nl: TileStrings = {
  on: (count) => `${count} aan`,
  off: "Uit",
  attention: "Open",
  checkSensor: "Controleer sensor",
  alarm: "Alarm",
  unavailable: "Niet beschikbaar",
  loading: "Laden",
  empty: "Leeg",
  stale: "Oude gegevens",
  offline: "Offline",
  unnamed: "Kamer",
  failed: "Schakelen mislukt",
};

export function stringsFor(language: string | undefined): TileStrings {
  return language === "nl" ? nl : en;
}
