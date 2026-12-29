// The words of the demo page itself (the bar and the headings), in English and Dutch. The words of
// the tiles live with the tile (src/cards/strings.ts).
import type {
  DemoHouseId,
  DemoLanguage,
  DemoNetwork,
  DemoScreen,
  DemoTheme,
  DemoView,
} from "./types.ts";

export interface DemoStrings {
  readonly title: string;
  readonly settings: string;
  readonly house: string;
  readonly network: string;
  readonly theme: string;
  readonly language: string;
  readonly view: string;
  readonly screen: string;
  readonly otherFloor: string;
  readonly roomPlaceholder: string;
  readonly back: string;
  readonly roomNotFound: string;
  readonly roomLoading: string;
  readonly cardsTitle: string;
  readonly cardsLoading: string;
  /** Said when a file of the card code does not arrive, for example while Home Assistant restarts. */
  readonly cardsFailed: string;
  readonly retry: string;
  /** Says what the code of the demo is. The code is invented. */
  readonly demoCode: (code: string) => string;
  readonly moreCards: (count: number) => string;
  readonly houses: Readonly<Record<DemoHouseId, string>>;
  readonly networks: Readonly<Record<DemoNetwork, string>>;
  readonly themes: Readonly<Record<DemoTheme, string>>;
  readonly languages: Readonly<Record<DemoLanguage, string>>;
  readonly views: Readonly<Record<DemoView, string>>;
  readonly screens: Readonly<Record<DemoScreen, string>>;
}

const en: DemoStrings = {
  title: "Snugboard demo",
  settings: "Demo settings",
  house: "House",
  network: "Network",
  theme: "Theme",
  language: "Language",
  view: "View",
  screen: "Screen",
  otherFloor: "Other rooms",
  roomPlaceholder: "The room page comes in phase 1.",
  back: "Back to the rooms",
  roomNotFound: "Room not found",
  roomLoading: "Loading",
  cardsTitle: "Cards",
  cardsLoading: "Loading",
  cardsFailed: "The cards could not be loaded.",
  retry: "Try again",
  demoCode: (code) => `Code for every lock and alarm panel in this demo: ${code}`,
  moreCards: (count) => `${count} more not shown`,
  houses: {
    default: "Default",
    small: "Small",
    empty: "Empty",
    huge: "Huge",
    hostile: "Hostile",
  },
  networks: { normal: "Normal", slow: "Slow", offline: "Offline", dropping: "Dropping" },
  themes: { black: "Black", grey: "Grey", white: "White", pastel: "Pastel" },
  languages: { en: "English", nl: "Nederlands" },
  views: { tiles: "Tiles", list: "List", cards: "Cards" },
  screens: { auto: "Automatic", phone: "Phone", tablet: "Tablet", desktop: "Desktop" },
};

const nl: DemoStrings = {
  title: "Snugboard demo",
  settings: "Demo-instellingen",
  house: "Huis",
  network: "Netwerk",
  theme: "Thema",
  language: "Taal",
  view: "Weergave",
  screen: "Scherm",
  otherFloor: "Overige kamers",
  roomPlaceholder: "De kamerpagina komt in fase 1.",
  back: "Terug naar de kamers",
  roomNotFound: "Kamer niet gevonden",
  roomLoading: "Laden",
  cardsTitle: "Kaarten",
  cardsLoading: "Laden",
  cardsFailed: "De kaarten konden niet worden geladen.",
  retry: "Opnieuw proberen",
  demoCode: (code) => `Code voor elk slot en elk alarmpaneel in deze demo: ${code}`,
  moreCards: (count) => `${count} meer niet getoond`,
  houses: {
    default: "Standaard",
    small: "Klein",
    empty: "Leeg",
    huge: "Enorm",
    hostile: "Vijandig",
  },
  networks: { normal: "Normaal", slow: "Traag", offline: "Offline", dropping: "Wegvallend" },
  themes: { black: "Zwart", grey: "Grijs", white: "Wit", pastel: "Pastel" },
  languages: { en: "English", nl: "Nederlands" },
  views: { tiles: "Tegels", list: "Lijst", cards: "Kaarten" },
  screens: { auto: "Automatisch", phone: "Telefoon", tablet: "Tablet", desktop: "Desktop" },
};

export function demoStrings(language: DemoLanguage): DemoStrings {
  return language === "nl" ? nl : en;
}
