// The Dutch words of the pencil in a room. Fetched with its page.
import type { RoomWords } from "./room.ts";

export const WORDS: RoomWords = {
  hint: "Verander de volgorde, verberg wat je niet nodig hebt of geef dingen een andere naam. In Home Assistant verandert niets.",
  hintLoose:
    "Verberg wat je niet nodig hebt of geef dingen een andere naam. In Home Assistant verandert niets. Daar kun je een ding ook een kamer geven.",
  nameOfRoom: "Naam van de kamer",
  nameOf: (name) => `Andere naam voor ${name}`,
  nameHelp: (name) => `Laat het leeg voor de naam in Home Assistant: ${name}.`,
  earlier: (name) => `Zet ${name} naar voren`,
  later: (name) => `Zet ${name} naar achteren`,
  hideWord: "Verberg",
  showWord: "Toon",
  nameWord: "Naam",
  awayWord: "Haal weg",
  hideThing: (name) => `Verberg ${name}`,
  showThing: (name) => `Toon ${name}`,
  rename: (name) => `Naam voor ${name}`,
  away: (name) => `Haal weg: ${name}`,
  hidden: "Verborgen",
  from: (room) => `Uit ${room}`,
  moved: (name, place, total) => `${name} is nu ${place} van ${total}.`,
  nowHidden: (name) =>
    `${name} is op elke pagina verborgen en telt niet mee op de tegel. Dat ruimt alleen op: iedereen kan het nog zien of gebruiken, en Beveiliging toont het nog.`,
  nowShown: (name) => `${name} is weer te zien.`,
  nowAway: (name, room) => `${name} staat niet meer op deze pagina. Je vindt het nog in ${room}.`,
  stays: (name) => `${name} blijft bij dingen van dezelfde soort.`,
  extra: {
    title: "Ook tonen uit een andere kamer",
    text: "Kies wat deze pagina ook laat zien. Het blijft ook in zijn eigen kamer, en de lampknop van de tegel schakelt het niet.",
    none: "Er is niets in een andere kamer.",
  },
  controls: {
    title: "Knoppen en bediening",
    text: "Kies welke helpers, scripts, scènes, knoppen en automatiseringen je op deze pagina kunt gebruiken. Scripts, scènes, knoppen en automatiseringen vragen eerst. Een beheerder kan dat voor één ding veranderen, bij Beveiliging.",
    none: "Er zijn geen helpers, scripts, scènes, knoppen of automatiseringen in dit huis. Je maakt ze in Home Assistant.",
  },
  light: {
    title: "Waardoor deze kamer oplicht",
    text: "De tegel krijgt een gekleurde rand als de kamer in gebruik is.",
    auto: "Automatisch: een lamp die aan is, muziek of beeld, of een sensor die iemand ziet",
    autoShort: "Automatisch",
    asHouse: "Zoals voor iedereen",
    choose: "Alleen wat ik kies",
    never: "Niets",
    none: "Er is niets dat dit kan zeggen.",
  },
  chosen: (count) => (count === 0 ? "Niets gekozen" : `${count} gekozen`),
  search: "Zoek op naam of kamer",
  more: (count) => `En nog ${count}. Typ een deel van de naam om er een te vinden.`,
  nothingFound: "Niets heeft die naam.",
  gone: "Nu niet in Home Assistant",
};
