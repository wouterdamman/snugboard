// The shape of the words of the page "Extras". They come with that page, a file per language.
import type { When } from "../edit/modules.ts";
import type { ModuleName, Opens } from "../modules/options.ts";

export interface ModulesWords {
  readonly intro: string;
  readonly modules: Readonly<Record<ModuleName, { readonly title: string; readonly text: string }>>;
  readonly show: string;
  readonly on: string;
  readonly off: string;
  readonly weather: string;
  readonly noWeather: string;
  readonly energy: string;
  readonly noEnergy: string;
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
