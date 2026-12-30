// The words that are not in the first load, one file per language (contract 1.3, section 10). The
// shell asks for the file together with the code that uses it, and draws nothing of that code before
// the words are here. So the rest of the code reads them without waiting. The words of the first
// screen, and the ones for "this did not load", are in the first load in both languages.
import { loadPart, type PartResult } from "../app/load-part.ts";
import type { EditWords } from "./edit.ts";
import { languageOf } from "./first.ts";
import type { Language, Messages } from "./messages.ts";

interface Packs {
  readonly pages: Messages;
  readonly edit: EditWords;
}
type Pack = keyof Packs;

// Constants, because `loadPart` shares one import between two calls with the same function.
const FILES: {
  readonly [P in Pack]: Readonly<Record<Language, () => Promise<{ WORDS: Packs[P] }>>>;
} = {
  pages: { en: () => import("../app/words-en.ts"), nl: () => import("../app/words-nl.ts") },
  edit: { en: () => import("./en-edit.ts"), nl: () => import("./nl-edit.ts") },
};

const here: { [P in Pack]: Partial<Record<Language, Packs[P]>> } = { pages: {}, edit: {} };

/** Puts words in place. Says no to anything that is not an object: the file is not ours. */
export function keepWords<P extends Pack>(pack: P, language: Language, words: Packs[P]): boolean {
  if (typeof words !== "object" || words === null) return false;
  here[pack][language] = words;
  return true;
}

/** Fetches words, once. */
export function loadWords<P extends Pack>(
  pack: P,
  language: Language,
  onLate: () => void = () => undefined,
): Promise<PartResult> {
  const isRight = (file: { WORDS: Packs[P] }) => keepWords(pack, language, file.WORDS);
  return loadPart(FILES[pack][language], isRight, undefined, { onLate });
}

/** One answer for files that are needed together. The words happen to be in the order of the alphabet. */
export function worst(results: PartResult[]): PartResult {
  return results.sort()[0] as PartResult;
}

/** The words. While those of a new language are on their way: the ones of the other language. */
export function wordsOf<P extends Pack>(pack: P, language: unknown): Packs[P] {
  const words = here[pack];
  // A page without words would draw nothing at all, and say nothing either.
  return (words[languageOf(language)] ?? words.en ?? words.nl) as Packs[P];
}
