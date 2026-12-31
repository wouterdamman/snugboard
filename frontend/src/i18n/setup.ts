// The shape of the words of the questions of the setup. They come with that page, a file per language.
import type { Question } from "../edit/editor.ts";

interface Asked {
  readonly title: string;
  readonly text: string;
}
/** What opens a door is asked on the page of the safety settings, with its words. */
export type SetupWords = Readonly<Record<Exclude<Question, "safety">, Asked>> & {
  /** The language of whoever chose none, in the question about the house. */
  readonly houseLanguage: string;
  readonly ownProfile: string;
  readonly rooms: string;
  readonly roomsNote: string;
};
