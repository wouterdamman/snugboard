// The shape of the words of the page with the files. They come with that page, a file per language.
import type { FileProblem } from "../edit/file.ts";
import type { SettingsLayer } from "../home/types.ts";

type PerLayer = Readonly<Record<SettingsLayer, string>>;

export interface FileWords {
  readonly save: {
    readonly title: string;
    readonly text: PerLayer;
    /** Nothing was changed yet, so there is nothing to save. */
    readonly empty: PerLayer;
    readonly names: (count: number) => string;
    readonly namesNote: string;
    readonly easier: string;
    readonly easierNote: string;
    readonly ids: string;
    readonly act: string;
    readonly done: string;
    /** The label of the same as text. */
    readonly same: string;
  };
  readonly take: {
    readonly title: string;
    readonly text: PerLayer;
    readonly trust: string;
    readonly choose: string;
    readonly paste: string;
    readonly look: string;
    readonly reading: string;
    readonly nothing: string;
  };
  readonly wrong: Readonly<Record<FileProblem, string>>;
  /** Before the places in a file that are not right. */
  readonly places: string;
  readonly result: {
    readonly title: string;
    readonly text: PerLayer;
    readonly look: string;
    readonly order: string;
    readonly modules: string;
    readonly hidden: { readonly rooms: string; readonly items: string };
    readonly shown: { readonly rooms: string; readonly items: string };
    readonly renamed: string;
    readonly name: (was: string, name: string) => string;
    readonly ownName: (was: string) => string;
    readonly pages: string;
    readonly all: (count: number) => string;
    readonly missing: (count: number) => string;
    readonly missingNote: string;
    readonly example: string;
    readonly drop: string;
    readonly dropped: string;
  };
}
