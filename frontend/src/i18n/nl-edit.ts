// The Dutch words of the edit mode. Fetched with it, never in the first load.
import type { EditWords } from "./edit.ts";

export const WORDS: EditWords = {
  bar: "Dashboard aanpassen",
  layer: {
    user: "Je past je eigen dashboard aan.",
    house:
      "Je past het dashboard voor iedereen aan. Wat je voor jezelf hebt aangepast, staat nu niet op het scherm.",
  },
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
};
