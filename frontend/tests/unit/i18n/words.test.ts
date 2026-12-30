// The words that come in a file per language (decision 0035).
import assert from "node:assert/strict";
import { test } from "node:test";
import { editWords } from "../../../src/i18n/edit.ts";
import { WORDS as enEdit } from "../../../src/i18n/en-edit.ts";
import { WORDS as nlEdit } from "../../../src/i18n/nl-edit.ts";
import { keepWords, loadWords, worst } from "../../../src/i18n/words.ts";

test("one answer for files that are needed together: the worst one", () => {
  assert.equal(worst(["ready", "ready"]), "ready");
  assert.equal(worst(["ready", "failed"]), "failed");
  assert.equal(worst(["failed", "broken"]), "broken");
  assert.equal(worst(["broken", "ready"]), "broken");
});

test("the words of the edit mode are the ones of the language, and arrive as a file of their own", async () => {
  assert.equal(await loadWords("edit", "nl"), "ready");
  assert.equal(await loadWords("edit", "en"), "ready");
  assert.equal(editWords("nl-NL"), nlEdit);
  assert.equal(editWords("de"), enEdit);
});

test("a file without our words is refused, and changes nothing", () => {
  assert.equal(keepWords("edit", "en", undefined as never), false);
  assert.equal(keepWords("edit", "en", 5 as never), false);
  assert.equal(keepWords("edit", "en", null as never), false);
  assert.equal(editWords("en"), enEdit);
});
