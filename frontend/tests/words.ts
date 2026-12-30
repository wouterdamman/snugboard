// Puts the words of both languages in place, for tests of code that reads them. The runner imports
// this first (scripts/run-unit.mjs); by hand: node --import ./frontend/tests/words.ts --test <file>.
import { en } from "../src/i18n/en.ts";
import { WORDS as enEdit } from "../src/i18n/en-edit.ts";
import { nl } from "../src/i18n/nl.ts";
import { WORDS as nlEdit } from "../src/i18n/nl-edit.ts";
import { keepWords } from "../src/i18n/words.ts";

keepWords("pages", "en", en);
keepWords("pages", "nl", nl);
keepWords("edit", "en", enEdit);
keepWords("edit", "nl", nlEdit);
