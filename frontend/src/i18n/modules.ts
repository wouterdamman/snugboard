// The shape of the words of the page "Extras". They come with that page, a file per language.
import type { When } from "../edit/modules.ts";
import type { ModuleName, Opens, Sign } from "../modules/options.ts";

export interface ModulesWords {
  readonly intro: string;
  readonly modules: Readonly<Record<ModuleName, { readonly title: string; readonly text: string }>>;
  readonly show: string;
  readonly on: string;
  readonly off: string;
  readonly weather: string;
  readonly noWeather: string;
  readonly allLamps: string;
  readonly controls: string;
  readonly noControls: string;
  /** For a part that is not on Home. */
  readonly use: string;
  readonly media: string;
  readonly noMedia: string;
  readonly radio: string;
  readonly noRadio: string;
  readonly radioFull: string;
  readonly remote: string;
  readonly noRemote: string;
  readonly lamps: string;
  readonly things: string;
  readonly thingsText: string;
  readonly noThings: string;
  readonly rows: string;
  readonly row: {
    readonly when: string;
    readonly whens: Readonly<Record<When, string>>;
    /** Under the states to tick. */
    readonly exact: string;
    readonly other: string;
    readonly add: string;
    /** A state that looks like the one that Home Assistant writes, but is not the same text. */
    readonly writes: (known: string, typed: string) => string;
    readonly useKnown: (known: string) => string;
    readonly useTyped: (typed: string) => string;
    /** A state that the thing does not list and does not have now. `now` is empty when nobody knows. */
    readonly onlyExact: (state: string, now: string) => string;
    readonly number: string;
    readonly wrongNumber: string;
    readonly never: string;
    readonly name: string;
    readonly nameNote: string;
    readonly says: string;
    readonly saysOwn: string;
    readonly saysOther: string;
    readonly tap: string;
    readonly taps: Readonly<Record<Opens | "nothing", string>>;
    readonly sign: string;
    readonly signs: Readonly<Record<Sign | "byItself", string>>;
    readonly always: string;
    readonly alwaysNote: string;
    readonly alwaysHere: string;
    readonly ofHouse: string;
    readonly hide: string;
    readonly hidden: string;
    readonly earlier: string;
    readonly later: string;
    readonly remove: string;
    readonly nowThere: (name: string) => string;
    readonly nowGone: (name: string) => string;
    readonly gone: string;
  };
  readonly search: string;
  readonly more: (count: number) => string;
  readonly nothingFound: string;
  readonly example: string;
  readonly nothingNow: string;
}
