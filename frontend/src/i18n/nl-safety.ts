// The Dutch words of the safety settings. Fetched with their page.
import type { SafetyWords } from "./safety.ts";

const days = (hours: number): string =>
  hours % 24 !== 0 ? `${hours} uur` : hours === 24 ? "1 dag" : `${hours / 24} dagen`;

export const WORDS: SafetyWords = {
  intro:
    "Deze instellingen beschermen het huis. Ze veranderen niets in Home Assistant. Er wordt niets bewaard tot je Klaar kiest.",
  lost: {
    text: "De veiligheidsinstellingen waren beschadigd en zijn weg. Tot je ze opnieuw bewaart, wordt alles eerst gevraagd. Kies ze opnieuw en kies Klaar, ook als er niets te kiezen is.",
    less: "Snugboard vraagt het alleen nog bij wat je hier koos, en bij wat het altijd vraagt, zoals een slot",
  },
  copy: (when) =>
    `Deze instellingen waren beschadigd en komen uit een kopie van ${when}. Wat daarna is gekozen, zit er niet in. Bekijk elk onderdeel en kies Klaar, ook als er niets hoeft te veranderen.`,
  fresh: {
    title: "Deze instellingen voortaan gebruiken?",
    text: "Tot nu toe werd alles eerst gevraagd. Hierna:",
    yes: "Gebruik deze instellingen",
    no: "Terug, nog niets veranderen",
  },
  kinds: {
    switch: "Schakelaar",
    button: "Knop",
    input_button: "Knop",
    input_boolean: "Schakelaar in Home Assistant",
    script: "Script",
    automation: "Automatisering",
    scene: "Scène",
    cover: "Zonwering",
    light: "Lamp",
    fan: "Ventilator",
  },
  setup: {
    title: "Opent een schakelaar een deur?",
    text: "Een schakelaar kan een deur, poort of garage openen. Home Assistant vertelt dat er niet bij. Vink aan welke dat doen, dan vraagt Snugboard eerst of je het zeker weet. Knoppen, scripts, scènes en automatiseringen vragen het altijd. Heb je die niet, of twijfel je? Ga dan verder. Je kunt ze later nog kiezen bij Beveiliging.",
    empty: "Er zijn geen schakelaars in dit huis.",
    others: "Zonwering, lampen en ventilatoren",
    othersText:
      "Opent een hiervan een deur, poort of garage? Vink die dan aan. Een garagedeur of poort die Home Assistant als zodanig kent, staat er niet bij: daarbij vraagt Snugboard het al.",
  },
  lists: {
    deliberate: {
      title: "Eerst vragen",
      text: "Is er een schakelaar of rolgordijn dat een deur, poort of garage opent? Kies het hier, dan vraagt Snugboard het eerst voor er iets gebeurt. Knoppen, scripts, scènes, automatiseringen, sloten, alarmpanelen, garagedeuren, poorten en kleppen vragen het altijd.",
      none: "Er zijn geen schakelaars, lampen of rolgordijnen in dit huis.",
      less: (name) => `${name}: één tik is genoeg, er wordt niets gevraagd`,
    },
    not_asked: {
      title: "Hoeft niet te vragen",
      text: "Scripts, scènes, knoppen en automatiseringen vragen altijd eerst, omdat ze een deur kunnen openen en niets in Home Assistant dat zegt. Kies de dingen die alleen iets onschuldigs doen, dan is één tik genoeg. Wat je bij Eerst vragen koos blijft vragen, en een scène met een slot erin ook.",
      none: "Er zijn geen scripts, scènes, knoppen of automatiseringen in dit huis die het zonder vragen kunnen.",
      less: (name) => `${name}: één tik is genoeg, er wordt niets gevraagd`,
    },
    inside: {
      title: "Deuren en ramen binnen",
      text: "Kies welke binnen in huis zijn. Beveiliging en de kamer op Thuis zeggen dan niet meer dat ze open zijn.",
      none: "Er zijn geen deuren of ramen in dit huis.",
      less: (name) => `${name}: er staat niet meer dat deze open is`,
    },
    not_watched: {
      title: "Niet op de pagina Beveiliging",
      text: "Kies wat daar niet hoort, zoals een sensor op een wasmachine. Je ziet daar dan niet meer dat iets open is of niets meer meldt. Een alarm, zoals rook, gas, water of koolmonoxide, staat er altijd.",
      none: "De pagina Beveiliging is leeg.",
      less: (name) => `${name}: alleen een alarm ervan staat er nog`,
    },
    expected: {
      title: "Moet er zijn",
      text: "Kies de sensoren die dit huis moet hebben. Is er een weg uit Home Assistant of meldt die niets, dan zegt Snugboard dat.",
      none: "Er zijn geen melders, deuren, ramen of sloten in dit huis.",
      less: (name) => `${name}: als deze weg is, zegt niets dat`,
    },
  },
  old: {
    title: "Wanneer is een stand oud?",
    text: "Een melder of thermometer die zo lang niets nieuws meldde, laat zien hoe oud zijn stand is. Het is geen waarschuwing: veel melders zeggen alleen iets als er iets verandert, dus een oude stand kan goed zijn. Wil je weten dat een sensor weg is, kies hem dan bij Moet er zijn.",
    option: days,
    less: (hours) => `Een melder zegt pas na ${days(hours)} hoe oud zijn stand is`,
  },
  chosen: (count) => (count === 0 ? "Niets gekozen" : `${count} gekozen`),
  search: "Zoek op naam of kamer",
  more: (count) => `En nog ${count}. Typ een deel van de naam om er een te vinden.`,
  nothingFound: "Niets heeft die naam.",
  gone: "Nu niet in Home Assistant",
  allDetectors: (count) =>
    count === 1 ? "Kies de ene melder van dit huis" : `Kies alle ${count} melders`,
  allChosen: "Alle melders zijn gekozen.",
  question: {
    title: "Dit maakt het huis minder veilig",
    text: "Dit verandert er:",
    yes: "Maak het minder veilig",
    no: "Terug, nog niets veranderen",
  },
};
