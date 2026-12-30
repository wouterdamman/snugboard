# 0034: A revision is a moment, so it never comes back

- **Date:** 2026-12-30
- **Status:** accepted
- **Decided by:** the phase owner, because the product owner asked for a choice before screens depend on it. No vote: nobody has settings yet and the format does not change

## Context

A revision was 1, 2, 3. After an older settings file is put back, the count went on from the old number. So number 3 could stand for two different contents. An open page then kept old settings, and a save on the old number replaced newer ones. Fable found this in the check of 2.1.

## Decision

The revision of a save is the time in milliseconds since 1970, or one more than the last revision when the clock is behind. A layer that nobody ever saved has revision 0. Nobody may read a time in it: it is a number that differs after every change and goes up.

A file with a revision that a browser cannot hold (2 to the power 53 or more) counts as damaged.

## Other options

- **A random name for every history next to the count.** Clearer in theory. But the answers, the actions, the file and every screen would carry two values, and an agent has to send both.
- **A hash of the content.** Needs no clock. But the same content would have the same revision, so a page cannot see that somebody changed it and changed it back, and it does not go up.

## Arguments against

- It depends on the clock. If the clock is behind the last save, and an older file is put back as well, a number can still come back. Both must happen at the same time.
- The numbers are long, and look like they mean something.

## To undo

One line in `store.py`. The files stay valid.
