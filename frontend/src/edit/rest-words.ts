// The words of the part "At rest" of the gear menu, in both languages.
import type { Language } from "../i18n/messages.ts";

export interface EditRestWords {
  readonly title: string;
  readonly text: string;
  readonly on: string;
  readonly kept: string;
  readonly notKept: string;
  readonly day: string;
  readonly night: string;
  readonly from: string;
  readonly to: string;
  readonly minutes: (count: number) => string;
  readonly seconds: string;
  readonly inside: string;
  readonly insideNote: string;
  readonly none: string;
  readonly gone: string;
  readonly screen: string;
}

const half = (count: number, comma: string) => String(count).replace(".", comma);

export const EDIT_REST_WORDS: Readonly<Record<Language, EditRestWords>> = {
  en: {
    title: "A tablet on the wall",
    text: "When nobody touches it for a while, this device shows only the time, the weather and what needs attention. An alarm comes on the screen at once.",
    on: "This device goes to rest",
    kept: "Kept for this device.",
    notKept: "This browser keeps nothing, so after opening the page again it is off.",
    day: "By day, after",
    night: "At night, after",
    from: "The night begins at",
    to: "The night ends at",
    minutes: (count) => (count === 1 ? "1 minute" : `${half(count, ".")} minutes`),
    seconds: "30 seconds",
    inside: "Temperature inside",
    insideNote:
      "Beside the weather. This choice is kept with your other settings, when you press Done.",
    none: "Do not show",
    gone: "not there any more",
    screen:
      "This is a page in a browser: it makes no sound and cannot turn a screen on or make it darker. It is not an alarm system.",
  },
  nl: {
    title: "Een tablet aan de muur",
    text: "Raakt niemand hem een tijdje aan, dan toont dit apparaat alleen de tijd, het weer en wat aandacht vraagt. Een alarm komt meteen in beeld.",
    on: "Dit apparaat gaat in rust",
    kept: "Bewaard voor dit apparaat.",
    notKept: "Deze browser bewaart niets. Open je de pagina opnieuw, dan staat het weer uit.",
    day: "Overdag na",
    night: "'s Nachts na",
    from: "De nacht begint om",
    to: "De nacht eindigt om",
    minutes: (count) => (count === 1 ? "1 minuut" : `${half(count, ",")} minuten`),
    seconds: "30 seconden",
    inside: "Temperatuur binnen",
    insideNote:
      "Naast het weer. Deze keuze gaat mee met je andere instellingen, als je op Klaar drukt.",
    none: "Niet tonen",
    gone: "is er niet meer",
    screen:
      "Dit is een pagina in een browser: hij maakt geen geluid, en kan een scherm niet aanzetten of donkerder maken. Het is geen alarmsysteem.",
  },
};
