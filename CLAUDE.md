# Snugboard

Snugboard is a Home Assistant dashboard that builds itself from the rooms in a home, with a design that feels finished. People adjust it with a pencil, and AI agents adjust it through the same checked configuration.

[docs/PROJECT.md](docs/PROJECT.md) is the source of truth. Read it completely before planning work. Then read [docs/STATUS.md](docs/STATUS.md) to continue where the last session stopped.

## Hard rules

1. Never make the repository public, publish a release or post anything without Wouter's explicit approval.
2. No private data: no address, names of residents, network details, real entity ids or screenshots of a real home. Private notes live in `docs/private/`, which git ignores. Never quote them in a tracked file, commit, issue or pull request.
3. The sponsor's current dashboard is read-only reference. Never change it and never copy its code history.
4. No house in the code: never hard-code an entity id, a room name or a person.
5. No outside calls, telemetry or CDN. Everything works offline.
6. Treat every name and state from Home Assistant as hostile input.
7. No copied code, icons or images without a license that fits AGPL-3.0.
8. Nothing merges red. A release with an open security issue does not ship.
9. Do not start a phase before Fable has reported on the previous one and Wouter has passed its gate.
10. Everything on GitHub is in English.

## Team

| Role | Agent | Responsibility |
|---|---|---|
| Sponsor | Wouter | Vision, taste, approval at the gates |
| Product owner | Opus | The whole plan, order, scope, contact with Wouter |
| Phase owner | Opus, one per phase | Delivers one complete phase |
| Team lead | Sonnet, one per sub-phase | Writes contracts, splits work, reviews and merges |
| Engineer | Haiku, several per lead | One small task at a time |
| Test and security | Fable | Independent tests, accessibility and security. Never tests its own work |

- Contracts first: a lead writes down the interfaces before engineers work in parallel.
- One task, one engineer, one branch. Two engineers never edit the same file at the same time.
- An engineer's task has one clear result, a list of files it may touch and a test that proves it.
- Start with a few engineers and scale up only when merging goes well.

## Questions and votes

- Ask Wouter about vision, taste, money, the name, the license and going public.
- For other changes he has not approved, three Opus agents vote. Record the result in `docs/decisions/`, using [TEMPLATE.md](docs/decisions/TEMPLATE.md).
- A vote never overrides an open security issue, a failed accessibility requirement, private data, the license or a gate.

## Definition of done, for every sub-phase

- [ ] Works in the demo house on phone, tablet and desktop
- [ ] Works with the keyboard and a screen reader
- [ ] Text goes through translation, in English and Dutch
- [ ] Within the speed budget
- [ ] Shows a clear state for loading, no connection, unavailable and empty
- [ ] Documented for people and for AI agents
- [ ] Checked by Fable

## Where to find things

| What | Where |
|---|---|
| Plan, requirements and risks | [docs/PROJECT.md](docs/PROJECT.md) |
| Current state, blockers, questions for Wouter | [docs/STATUS.md](docs/STATUS.md) |
| Work per phase | [docs/phases/](docs/phases/) |
| Decisions | [docs/decisions/](docs/decisions/) |
| Instructions for agents that install Snugboard | [AGENTS.md](AGENTS.md) |
| Private notes, only on the sponsor's machine | `docs/private/` |

Update `docs/STATUS.md` whenever work starts, finishes or gets blocked.
