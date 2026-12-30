// The shape of the words of the edit mode. The words themselves are a file per language.
import type { EditProblem } from "../edit/editor.ts";
import type { SettingsLayer } from "../home/types.ts";
import { wordsOf } from "./words.ts";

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

export function editWords(language: unknown): EditWords {
  return wordsOf("edit", language);
}
