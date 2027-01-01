// The Dutch words of the page "Extras". Fetched with it.
import type { ModulesWords } from "./modules.ts";

export const WORDS: ModulesWords = {
  intro:
    "Deze onderdelen staan bovenaan Thuis, boven de kamers. Elk onderdeel staat uit tot je het aanzet. Wat aandacht vraagt blijft er altijd boven staan.",
  modules: {
    greeting: { title: "Begroeting", text: "Goedemorgen, met de datum, een klok en het weer." },
    summary: {
      title: "Overzicht",
      text: "Een paar tegels die zeggen hoe het huis ervoor staat: klimaat, media, beveiliging en energie.",
    },
    now: {
      title: "Nu",
      text: "Een lijst met alleen wat er nu gebeurt. Gebeurt er niets, dan is de lijst er niet.",
    },
    controls: {
      title: "Bediening",
      text: "Een paar knoppen en schakelaars die je vaak gebruikt, boven de kamers.",
    },
  },
  show: "Tonen op Thuis",
  on: "Aan",
  off: "Uit",
  weather: "Waar komt het weer vandaan? Zonder keuze is er geen weer.",
  noWeather: "Er is geen weer in dit huis. Je kunt het toevoegen in Home Assistant.",
  energy: "Welke meter toont de tegel energie? Zonder keuze is er geen tegel energie.",
  noEnergy: "Er is geen meter voor vermogen of energie in dit huis.",
  controls:
    "Kies wat je op Thuis wilt gebruiken. Het staat in de volgorde waarin je het kiest. Scripts, scènes, knoppen en automatiseringen vragen eerst. Een beheerder kan dat voor één ding veranderen, bij Beveiliging.",
  noControls: "Er zijn geen helpers, scripts, scènes, knoppen of automatiseringen in dit huis.",
  lamps: "Hoeveel lampen aan zijn",
  things: "Wat doet mee",
  thingsText:
    "Kies wat je wilt zien terwijl het bezig is. Snugboard raadt niets: alleen wat jij kiest staat in de lijst. Rook, water en andere alarmen staan hier niet. Die staan er altijd boven.",
  noThings: "Er is niets in dit huis dat mee kan doen.",
  rows: "Wat je koos",
  row: {
    when: "Wanneer staat het er?",
    whens: {
      auto: "Zolang het aan, open, bezig of aan het spelen is",
      is: "Zolang de stand een van deze is",
      isNot: "Zolang de stand geen van deze is",
      above: "Zolang het hoger is dan",
      below: "Zolang het lager is dan",
      more: "Meer dan een voorwaarde",
    },
    exact: "Dit zijn de standen zoals Home Assistant ze heeft.",
    other: "Een andere stand, precies zoals Home Assistant die heeft",
    add: "Deze stand toevoegen",
    writes: (known, typed) =>
      `Home Assistant schrijft “${known}”. “${typed}” is een andere tekst en telt dus niet.`,
    useKnown: (known) => `“${known}” gebruiken`,
    useTyped: (typed) => `“${typed}” houden`,
    onlyExact: (state, now) =>
      `“${state}” telt alleen als Home Assistant het precies zo schrijft.${now === "" ? "" : ` Nu staat er “${now}”.`}`,
    number: "Getal",
    wrongNumber: "Dit is geen getal.",
    never: "Er is nog niets gekozen, dus het staat er nooit.",
    name: "De naam in de lijst",
    nameNote: "Laat dit leeg voor de eigen naam.",
    says: "Wat staat erbij?",
    saysOwn: "De eigen stand",
    saysOther: "De stand van iets anders",
    tap: "Wat opent een tik?",
    taps: {
      nothing: "Niets",
      room: "De kamer",
      lamps: "Lampen",
      climate: "Klimaat",
      security: "Beveiliging",
      details: "De geschiedenis",
    },
    always: "Altijd tonen, voor iedereen",
    alwaysNote: "Dan kan niemand het voor zichzelf verbergen. Een alarm heeft dit niet nodig.",
    alwaysHere: "Een beheerder koos dat dit er altijd staat.",
    ofHouse: "Dit staat voor iedereen in de lijst. Je kunt het voor jezelf verbergen.",
    hide: "Voor mij verbergen",
    hidden: "Verborgen",
    earlier: "Omhoog",
    later: "Omlaag",
    remove: "Uit de lijst halen",
    nowThere: (name) =>
      `${name} staat in de lijst. Open het daar om te zeggen wanneer het er staat.`,
    nowGone: (name) => `${name} staat niet meer in de lijst.`,
    gone: "Nu niet in Home Assistant",
  },
  search: "Zoek op naam of kamer",
  more: (count) => `En nog ${count}. Typ een deel van de naam om iets te vinden.`,
  nothingFound: "Niets heeft die naam.",
  example: "Zo ziet het er nu uit",
  nothingNow: "Er is nog niets te tonen.",
};
