// The Dutch words of the edit mode. Fetched with it, never in the first load.
import type { EditWords } from "./edit.ts";

export const WORDS: EditWords = {
  bar: "Dashboard aanpassen",
  layer: {
    user: "Je past je eigen dashboard aan.",
    house: "Je past het dashboard voor iedereen aan.",
  },
  opening: "Instellingen lezen",
  cancel: "Annuleren",
  done: "Klaar",
  saving: "Opslaan",
  problems: {
    conflict:
      "De instellingen zijn net ergens anders aangepast. Jouw aanpassingen staan daar nu bovenop. Bekijk het resultaat en kies nog een keer Klaar.",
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
};
