// The words of the edit mode. They come with its file, never in the first load.
import type { EditProblem } from "../edit/editor.ts";
import type { SettingsLayer } from "../home/types.ts";
import { languageOf } from "./first.ts";

export interface EditWords {
  /** The name of the bar, for a screen reader. */
  readonly bar: string;
  /** For whom the change is. Always on the screen. */
  readonly layer: Readonly<Record<SettingsLayer, string>>;
  readonly opening: string;
  readonly cancel: string;
  readonly done: string;
  readonly saving: string;
  readonly problems: Readonly<Record<EditProblem, string>>;
}

const en: EditWords = {
  bar: "Change the dashboard",
  layer: {
    user: "You are changing your own dashboard.",
    house: "You are changing the dashboard for everybody.",
  },
  opening: "Reading the settings",
  cancel: "Cancel",
  done: "Done",
  saving: "Saving",
  problems: {
    conflict:
      "The settings were just changed somewhere else. Your changes are on top of that now. Look at the result and choose Done again.",
    unsure: "There was no answer. It may have been saved. Choose Done to try again.",
    offline: "There is no connection. Nothing was saved.",
    tooFast: "That was too fast. Wait a few seconds and choose Done again.",
    readOnly:
      "The settings cannot be changed now. An administrator can see why in Home Assistant, under Settings, System, Repairs.",
    disk: "Home Assistant could not save it. The disk may be full.",
    notAllowed: "You may not change this. Ask an administrator.",
    outdated: "Snugboard was updated. Reload the page to make changes.",
    refused: "Home Assistant did not accept this change. Nothing was saved.",
    failed: "That did not work. Nothing was saved.",
  },
};

const nl: EditWords = {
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

export function editWords(language: unknown): EditWords {
  return languageOf(language) === "nl" ? nl : en;
}
