// The Dutch words of the edit mode. Fetched with it, never in the first load.
import type { EditWords } from "./edit.ts";

export const WORDS: EditWords = {
  bar: "Dashboard aanpassen",
  layer: {
    user: "Je past je eigen dashboard aan.",
    house:
      "Je past het dashboard voor iedereen aan. Wat je voor jezelf hebt aangepast, staat nu niet op het scherm.",
    safety: "Je past de veiligheidsinstellingen aan. Die gelden voor iedereen.",
  },
  safety: "Veiligheid",
  asking: "Er is nog niets opgeslagen. Lees de vraag op de pagina.",
  switchTo: { user: "Alleen voor mij", house: "Voor iedereen" },
  opening: "Instellingen lezen",
  cancel: "Annuleren",
  done: "Klaar",
  saving: "Opslaan",
  problems: {
    conflict:
      "Jouw aanpassingen staan daar nu bovenop. Bekijk het resultaat en kies nog een keer Klaar.",
    unsure:
      "Er kwam geen antwoord. Misschien is het opgeslagen. Kies Klaar om het opnieuw te proberen.",
    offline: "Er is geen verbinding. Er is niets opgeslagen.",
    tooFast: "Dat ging te snel. Wacht een paar tellen en kies nog een keer Klaar.",
    readOnly:
      "De instellingen kunnen nu niet worden aangepast. Een beheerder ziet waarom in Home Assistant, onder Instellingen, Systeem, Reparaties.",
    disk: "Home Assistant kon het niet opslaan. Misschien is de schijf vol.",
    notAllowed: "Je mag dit niet aanpassen. Vraag het een beheerder.",
    outdated: "Snugboard is bijgewerkt. Laad de pagina opnieuw om iets aan te passen.",
    refused: "Home Assistant heeft deze aanpassing niet aangenomen. Er is niets opgeslagen.",
    failed: "Dat is niet gelukt. Er is niets opgeslagen.",
  },
  others: {
    before: "Net aangepast op een ander scherm:",
    after: ".",
    order: "de volgorde van de kamers",
    hidden: (room) => `${room} is verborgen`,
    shown: (room) => `${room} is zichtbaar`,
    look: "hoe het eruitziet",
    other: "andere instellingen",
    mine: "(die van jou geldt)",
    more: (count) => `en nog ${count}`,
  },
  home: {
    hold: "Houd een kamer even vast en sleep hem, of gebruik de pijlen.",
    drag: "Sleep een kamer naar een andere plek, of gebruik de pijlen.",
    earlier: (room) => `Zet ${room} naar voren`,
    later: (room) => `Zet ${room} naar achteren`,
    hideWord: "Verberg",
    showWord: "Toon",
    hideRoom: (room) => `Verberg ${room}`,
    showRoom: (room) => `Toon ${room}`,
    hidden: "Verborgen",
    moved: (room, place, total, floor) =>
      `${room} is nu ${place} van ${total}${floor === "" ? "" : ` op ${floor}`}.`,
    nowHidden: (room) =>
      `${room} is verborgen. Dat ruimt alleen het scherm op: iedereen kan de kamer nog steeds zien en bedienen.`,
    nowShown: (room) => `${room} is weer zichtbaar.`,
    stays: (room, floor) =>
      `${room} blijft ${floor === "" ? "waar hij was" : `op ${floor}`}. De verdieping van een kamer kies je in Home Assistant, onder Instellingen, Gebieden.`,
  },
  look: {
    hint: "Je ziet meteen wat je kiest. Het wordt bewaard als je Klaar kiest.",
    schemes: "Kant-en-klaar",
    scheme: {
      ember: "Gloed",
      harbour: "Haven",
      paper: "Papier",
      meadow: "Weide",
      blossom: "Bloesem",
    },
    theme: "Achtergrond",
    themes: {
      device: "Zoals het apparaat",
      black: "Zwart",
      grey: "Grijs",
      white: "Wit",
      pastel: "Pastel",
    },
    accent: "Kleur van wat aan staat",
    accentOfTheme: "Van de achtergrond",
    accentOwn: "Eigen kleur",
    accentPick: "Kies een kleur",
    accentAlarm: "Rood betekent hier alarm, dus deze kleur wordt niet gebruikt. Kies een andere.",
    text: "Grootte van de tekst",
    smaller: "Kleinere tekst",
    larger: "Grotere tekst",
    percent: (value) => `${value}%`,
    easier: "Makkelijker lezen",
    contrast: "Meer contrast",
    labels: "Woorden bij tekens",
    motion: "Minder beweging",
    screen: "Dit scherm",
    screenNote: "Alleen voor dit apparaat. Het wordt meteen bewaard.",
    screens: { auto: "Automatisch", phone: "Telefoon", tablet: "Tablet", desktop: "Computer" },
    screenKept: "Bewaard voor dit apparaat.",
    reset: "Opnieuw beginnen",
    resetNote: {
      user: "Je eigen aanpassingen gaan weg: het uiterlijk, de volgorde van de kamers en wat je verborgen hebt. Je krijgt het dashboard dat iedereen heeft.",
      house:
        "Alle aanpassingen voor iedereen gaan weg: het uiterlijk, de volgorde van de kamers en wat verborgen is.",
    },
    resetDo: {
      user: "Haal mijn aanpassingen weg",
      house: "Haal de aanpassingen voor iedereen weg",
    },
    resetDone: "De aanpassingen zijn weg als je Klaar kiest.",
  },
};
