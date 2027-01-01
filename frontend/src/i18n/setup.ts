// The shape of the words of the questions of the setup. They come with that page, a file per language.
import type { Question } from "../edit/editor.ts";

interface Asked {
  readonly title: string;
  /** For whom it is, and what it does. */
  readonly text: string;
}
/** The list under the question about doors has the words of the safety settings. */
export type SetupWords = Readonly<Record<Question, Asked>> & {
  /** The language of whoever chose none, in the question about the house. */
  readonly houseLanguage: string;
  readonly ownProfile: string;
  /** Above the small Home next to a question. */
  readonly example: string;
};
