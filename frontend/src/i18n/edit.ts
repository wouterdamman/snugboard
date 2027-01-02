// The shape of the words of the edit mode. The words themselves are a file per language.

import type { FontName } from "../design/look.ts";
import type { SchemeId } from "../design/schemes.ts";
import type { ThemeName } from "../design/tokens.ts";
import type { EditProblem } from "../edit/editor.ts";
import type { SettingsLayer, SettingsPart } from "../home/types.ts";
import type { ScreenChoice } from "../layout/screen.ts";
import type { Language } from "./messages.ts";
import { wordsOf } from "./words.ts";

/** Around the colour circle, and grey (`namesOf` in edit/tint.ts). */
export type ColorNames = readonly [
  red: string,
  orange: string,
  amber: string,
  yellow: string,
  lime: string,
  green: string,
  teal: string,
  lightBlue: string,
  blue: string,
  purple: string,
  pink: string,
  grey: string,
];

/** The colour picker of the gear menu. */
export interface PickerWords {
  readonly names: ColorNames;
  readonly strengths: readonly [soft: string, medium: string, strong: string];
  /** The names of the two sliders. */
  readonly color: string;
  readonly strength: string;
  /** What the stripes on the slider are. */
  readonly striped: string;
  /** What we did to the colour, so that it can be read. */
  readonly adjusted: string;
  readonly code: string;
  readonly codeWrong: string;
}

type Wish = "high_contrast" | "extra_labels" | "reduce_motion";

export interface EditWords {
  /** The name of the bar, for a screen reader. */
  readonly bar: string;
  /** For whom the change is. Always on the screen, in the bar, so it is short. */
  readonly layer: Readonly<Record<SettingsPart, string>>;
  /** On top of the page while the change is for everybody: what of this person is not on the screen. */
  readonly houseNote: string;
  /** In its place while somebody chooses the look for everybody: their own look is away for a moment. */
  readonly everybodysLook: string;
  /** The title of the page with the safety settings. Its other words are a file of their own. */
  readonly safety: string;
  /** The title of the page with the questions of the setup (contract 2.2). */
  readonly setup: string;
  /** The title of the page with the files. */
  readonly file: string;
  readonly modules: string;
  /** In the setup: this question without an answer, and the way to the next one. */
  readonly skip: string;
  readonly further: string;
  /** Above a question. */
  readonly step: (place: number, total: number) => string;
  /** Leaving while something is not kept yet: a question on the page. */
  readonly leave: {
    readonly title: string;
    readonly text: string;
    readonly keep: string;
    readonly discard: string;
    readonly stay: string;
  };
  /** The question before, in the setup. */
  readonly before: string;
  /** The arrow at the top of the setup: out of all the questions. It has no visible word. */
  readonly leaveSetup: string;
  /** The question about a change that makes the house less safe is on the page. */
  readonly asking: string;
  /** The button that makes the change for the other: the key is for whom it will be. */
  readonly switchTo: Readonly<Record<SettingsLayer, string>>;
  readonly opening: string;
  readonly cancel: string;
  readonly done: string;
  readonly saving: string;
  readonly problems: Readonly<Record<EditProblem, string>>;
  /** What somebody else saved in between, as parts of a sentence. */
  readonly others: {
    readonly before: string;
    readonly after: string;
    readonly order: string;
    readonly hidden: (room: string) => string;
    readonly shown: (room: string) => string;
    readonly look: string;
    readonly other: string;
    /** Behind a part: the person here changed the same, and that is what stays. */
    readonly mine: string;
    readonly more: (count: number) => string;
  };
  /** The rooms on the home. */
  readonly home: {
    /** How it works, for a finger and for a mouse. */
    readonly hold: string;
    readonly drag: string;
    readonly earlier: (room: string) => string;
    readonly later: (room: string) => string;
    /** The visible word stands first in the name of the button. */
    readonly hideWord: string;
    readonly showWord: string;
    readonly hideRoom: (room: string) => string;
    readonly showRoom: (room: string) => string;
    readonly hidden: string;
    readonly moved: (room: string, place: number, total: number, floor: string) => string;
    readonly nowHidden: (room: string) => string;
    readonly nowShown: (room: string) => string;
    readonly stays: (room: string, floor: string) => string;
  };
  /** The gear menu. */
  readonly look: {
    readonly hint: string;
    readonly schemes: string;
    readonly scheme: Readonly<Record<SchemeId, string>>;
    readonly theme: string;
    readonly themes: Readonly<Record<"device" | ThemeName, string>>;
    readonly accent: string;
    readonly accentOfTheme: string;
    readonly accentOwn: string;
    readonly accentPick: string;
    readonly picker: PickerWords;
    /** The colour is so near the one of an alarm that it is not used. */
    readonly accentAlarm: string;
    readonly language: string;
    /** The languages have their own name in every language. */
    readonly languages: Readonly<Record<"home_assistant" | Language, string>>;
    /** The questions of the setup, once more. */
    readonly modules: string;
    readonly modulesNote: string;
    readonly modulesDo: string;
    readonly questions: string;
    readonly questionsNote: string;
    readonly questionsDo: string;
    /** The way to the page with the files (contract 2.7b). */
    readonly files: string;
    readonly filesNote: string;
    readonly filesDo: string;
    readonly text: string;
    readonly smaller: string;
    readonly larger: string;
    readonly percent: (value: number) => string;
    /** From small to the largest: the sizes that are a choice of their own. */
    readonly sizes: readonly string[];
    readonly font: string;
    /** Each is drawn in its own font. The letters are in `scripts/make_fonts.py`. */
    readonly fonts: Readonly<Record<"standard" | FontName, string>>;
    readonly easier: string;
    /** What makes it easier to read, and in a few words what it does. */
    readonly wishes: Readonly<Record<Wish, string>>;
    readonly wishNotes: Readonly<Record<Wish, string>>;
    readonly screen: string;
    /** Not a part of the draft. */
    readonly screenNote: string;
    readonly screens: Readonly<Record<ScreenChoice, string>>;
    readonly screenKept: string;
    readonly reset: string;
    readonly resetNote: Readonly<Record<SettingsLayer, string>>;
    readonly resetDo: Readonly<Record<SettingsLayer, string>>;
    readonly resetDone: string;
  };
}

export function editWords(language: unknown): EditWords {
  return wordsOf("edit", language);
}
