# 0035: A page fetches the words of one language, the home has both

- **Date:** 2026-12-30
- **Status:** accepted
- **Decided by:** the product owner asked for one language, on conditions. The phase owner chose where to stop

## Context

Everybody downloaded the words of the cards in English and in Dutch. Phase 2 adds many more words. The conditions: no wait before the first tiles, no flash of the wrong language or of empty words, and a clear result when the file does not arrive.

## Decision

- The words of the pages, the cards and the edit mode are a file per language. The page asks for its own language next to the code, at the same time, and draws only when both are here. If one fails, the message and the buttons are the ones for any missing file.
- The words of the first screen stay in the first load, in both languages. That includes the message that something did not load. They are 4.5 kB together.
- When the language changes while a page is open, the page says "Loading" until the new words are here.

## Other options

- **The first screen in one language too.** It would save about 2.3 kB. But then the first tiles wait for one more file, and the page has no words to say that this file failed.

## Arguments against

- One more file per page. Nothing in the code stops somebody from reading a word too early, except that the shell draws nothing before.

## To undo

Import both languages in `i18n/words.ts` directly.
