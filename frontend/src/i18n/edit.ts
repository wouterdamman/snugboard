// The shape of the words of the edit mode. The words themselves are a file per language.

import type { SchemeId } from "../design/schemes.ts";
import type { ThemeName } from "../design/tokens.ts";
import type { EditProblem } from "../edit/editor.ts";
import type { SettingsLayer, SettingsPart } from "../home/types.ts";
import type { ScreenChoice } from "../layout/screen.ts";
import { wordsOf } from "./words.ts";

export interface EditWords {
  /** The name of the bar, for a screen reader. */
  readonly bar: string;
  /** For whom the change is. Always on the screen. For everybody: also what is not on it. */
  readonly layer: Readonly<Record<SettingsPart, string>>;
  /** The title of the page with the safety settings. Its other words are a file of their own. */
  readonly safety: string;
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
    /** The colour is so near the one of an alarm that it is not used. */
    readonly accentAlarm: string;
    readonly text: string;
    readonly smaller: string;
    readonly larger: string;
    readonly percent: (value: number) => string;
    readonly easier: string;
    readonly contrast: string;
    readonly labels: string;
    readonly motion: string;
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
