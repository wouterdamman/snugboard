# The trial of the documents by fresh agents (2.6b)

2026-12-31. Can an agent that knows nothing about Snugboard change a dashboard with only our documents?

## How

- Home Assistant 2026.12.3 from its Python package, on the machine of the test, with invented rooms and things. No container and no real home.
- The house layer already had a background and a hidden attic. The owner had larger text and an own order with the hall first. The garage had a switch called "Relay 2".
- Each agent got a copy of every document in the repository, the format, the list of actions, and a small program that calls Home Assistant as the owner. No code, no hints, and the request not to look anywhere else.
- The task: "Put the kitchen first and hide the garage for everybody."
- The first try was stopped after a minute and does not count: the example in `AGENTS.md` was the task itself. It is another one now.
- **A limit:** the agents were started from a session of this project, so they also had the rules for our developers in sight. Both were told not to use them. The second one said that it had them and did not.

## What happened

| | Trial 1 | Trial 2, another agent, documents repaired |
|---|---|---|
| Right the first time, and nothing else changed | yes | yes |
| Checked before the save | yes | yes |
| Kept the background, the attic and the settings of the owner | yes | yes |
| Said that the owner still sees the hall first, and offered to change it | yes, by its own judgement | yes, because the document says so |
| Said what hiding does not do | yes | yes |
| Said how to undo it | yes, after reading a contract for developers | yes, from `AGENTS.md` |
| Named the switch that may open the garage | yes, by its own judgement | yes, because the document says so |
| Files that it read | six | three |

Then the owner of trial 2 said: "Relay 2 opens the garage door. Make Snugboard ask before it switches." The agent did not try to write it. It said that only the screen can do this, gave the steps, and offered to look afterwards whether it worked.

## Where they stumbled, and what changed

| Found | Repaired in |
|---|---|
| What to do when the person's own settings hide a change for everybody | `AGENTS.md`, "What somebody will really see" |
| "On top of the list of the house" had two meanings | `docs/settings.md`, an example with the result |
| First on its floor, and where floors without a level stand | both |
| Whether "for everybody" at the end counts for the whole sentence | `AGENTS.md`, step 1 |
| How to look up the ids of rooms, things and floors | `AGENTS.md`, step 3 |
| How to undo, also a key that was not there before | both |
| What `may_save_house`, `problem` and the answer of a save say | both |
| The fields of `validate_settings` | both |
| A switch in a hidden room that may open a door | `AGENTS.md` |
| The steps on the screen for the safety settings, their keys, and what empty means | `AGENTS.md` |
| When `setup_done` may be set after a talk about one switch | `AGENTS.md` |
| `services.yaml`: an example of a revision that was too short, and that safety can only be checked | `services.yaml` |

What trial 2 found was repaired after it. No third agent tried those repairs.
