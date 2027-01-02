// The Dutch words of the page with the files. Fetched with it.
import type { FileWords } from "./file.ts";

export const WORDS: FileWords = {
  save: {
    title: "Bewaren in een bestand",
    text: {
      user: "Wat je voor jezelf hebt veranderd. De veiligheidsinstellingen staan er nooit in.",
      house: "Wat voor iedereen is veranderd. De veiligheidsinstellingen staan er nooit in.",
    },
    empty: {
      user: "Je hebt nog niets voor jezelf veranderd, dus er is niets om te bewaren.",
      house: "Er is nog niets voor iedereen veranderd, dus er is niets om te bewaren.",
    },
    names: (count) =>
      count === 1
        ? "Met de 1 naam van een kamer of ding"
        : `Met de ${count} namen van kamers en dingen`,
    namesNote:
      "Dit zijn namen die iemand intypte. Ze kunnen zeggen wie hier woont en wie waar slaapt. Neem namen alleen mee in een kopie die bij jou blijft.",
    easier: "Met grotere tekst, contrast en dat soort keuzes",
    easierNote: "Dat kan iets over een persoon zeggen.",
    ids: "Bekijk het bestand voor je het deelt. De id's van Home Assistant staan er altijd in, en in een id zoals light.anna zit ook een naam.",
    act: "Bestand bewaren",
    done: "Het bestand is klaar. Kijk bij de downloads van dit apparaat.",
    same: "Geen bestand? Dit is hetzelfde als tekst, om te kopiëren en te bewaren.",
  },
  take: {
    title: "Een bestand gebruiken",
    text: {
      user: "Het komt in de plaats van je eigen aanpassingen. Je ziet eerst wat het doet, en er wordt niets bewaard tot je Klaar kiest. Wat het bestand wegliet, blijft zoals het is.",
      house:
        "Het komt in de plaats van de aanpassingen voor iedereen. Je ziet eerst wat het doet, en er wordt niets bewaard tot je Klaar kiest. Wat het bestand wegliet, blijft zoals het is.",
    },
    trust:
      "Gebruik alleen een bestand van iemand die je vertrouwt. Het kan niets openen of schakelen, maar wel kamers verbergen en namen veranderen.",
    choose: "Kies een bestand",
    paste: "Of plak de tekst van een bestand",
    look: "Bekijk de tekst",
    reading: "Het bestand wordt bekeken",
    nothing: "Dit bestand verandert niets. Alles is al zo.",
  },
  wrong: {
    notAFile: "Dit is geen bestand van Snugboard. Er is niets veranderd.",
    newer:
      "Dit bestand komt van een nieuwere versie van Snugboard. Werk Snugboard hier eerst bij. Er is niets veranderd.",
    tooLarge: "Dit bestand is te groot. Er is niets veranderd.",
    safety:
      "Dit bestand probeert de veiligheidsinstellingen te veranderen. Dat kan een bestand nooit, dus er wordt niets van gebruikt.",
    settings: "Er klopt iets niet in dit bestand, dus er wordt niets van gebruikt.",
  },
  places: "De plek in het bestand:",
  result: {
    title: "Wat het bestand verandert",
    text: {
      user: "Voor jou. Kies Klaar om het te bewaren, of Annuleren om alles te laten zoals het was.",
      house:
        "Voor iedereen. Kies Klaar om het te bewaren, of Annuleren om alles te laten zoals het was.",
    },
    look: "Hoe het eruitziet. Dat zie je al op deze pagina.",
    order: "De volgorde van de kamers.",
    modules: "Wat er naast de kamers op Thuis staat: de klok, Nu en de bediening.",
    hidden: { rooms: "Kamers die weggaan:", items: "Dingen die weggaan:" },
    shown: { rooms: "Kamers die terugkomen:", items: "Dingen die terugkomen:" },
    renamed: "Andere namen:",
    name: (was, name) => `${was} wordt ${name}`,
    ownName: (was) => `${was} krijgt weer de naam uit Home Assistant`,
    pages: "Kamers met andere dingen op hun pagina:",
    all: (count) => `Toon alle ${count}`,
    missing: (count) =>
      count === 1
        ? "1 ding erin is niet in dit huis:"
        : `${count} dingen erin zijn niet in dit huis:`,
    missingNote: "Die doen hier niets. De rest van het bestand werkt.",
    example: "De eerste kamers op Thuis",
    drop: "Dit bestand niet gebruiken",
    dropped: "Het bestand wordt niet gebruikt. Alles is zoals het was.",
  },
};
