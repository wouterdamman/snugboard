# 0040: How we know that the setup was done

- **Date:** 2026-12-30
- **Status:** accepted. When the house counts as set up is more exact in [0042](0042-order-of-the-setup-and-words-next-to-signs.md)
- **Decided by:** a vote of three, 3 to 0
- **Adds to:** [0032](0032-choices-before-the-pencil.md)

## Question

The setup asks a few questions, once for the house and once for each person. Where does Snugboard keep that somebody answered or skipped them? It must not ask again on every screen, and it must not stop asking what opens a door because of something else.

## Options

1. **Option A: a key in the settings**, `setup_done: true`, in the layer of the house and in the layer of each person. Version 4 of the format, with a migration that changes nothing.
2. **Option B: in the browser** of each device, next to the choice of the screen.
3. **Option C: no key.** A layer that nobody saved yet (revision 0) counts as not set up.

## Votes

| Voter | Angle | Choice | Reason | Strongest argument against |
|---|---|---|---|---|
| 1 | Simplicity and upkeep | A | One boolean in a store that exists, with its check, its backup and its history | It is bookkeeping in a layer that should only hold what is different |
| 2 | Security and failure | A | With B and C the question about doors comes back too often or is gone without anybody seeing it. A is read on purpose and fails towards asking again | Whoever replaces a layer and leaves the key out brings the questions back |
| 3 | The person and what we do already | A | A person who answered on a phone is not asked again on the tablet | An older version of Snugboard sees the file as newer and does not touch it |

## Result

Option A, 3 to 0.

## Reason

B asks again on every device, and a shared tablet cannot know who answered. The house has no browser. C gives the revision a second meaning: the first save with the pencil, or by an agent, would silently cancel the question about doors.

What comes with it:

- `setup_done` is read per layer (`setupOf` in `data/settings.ts`) and never from the merged settings. A person who is done says nothing about the house.
- It is never in a file ([2.7a](../contracts/2.7a-files.md)). An import keeps the value that is there.
- Nobody is asked anything before the integration answered, nor when the settings cannot be saved.
- "Start again" in the gear menu keeps it.
- Skipped is not "there are no such switches". The safety settings keep saying "None chosen".
- An agent sets it never for the house. Since 2026-12-31 the action refuses it (`only_on_screen`): asking an agent to be careful was not enough ([AGENTS.md](../../AGENTS.md)).

## To undo

Another version of the format without the key, and `setupOf`. The answers themselves stay: they are ordinary settings.
