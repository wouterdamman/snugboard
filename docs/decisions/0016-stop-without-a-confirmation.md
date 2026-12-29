# 0016: Stopping a moving garage door or gate works at once

- **Date:** 2026-12-29
- **Status:** accepted
- **Decided by:** Wouter, after he looked at the cards in the demo. Passed on by the product owner. No vote

## Question

Opening, closing and stopping a garage door or a gate all asked for the confirmation. That costs about a second. For a stop, that second is when it matters.

## Decision

- **Stopping a garage door or a gate that moves works with one tap.** Opening and closing keep the confirmation.
- The exception is one function, `stopsAtOnce` in `frontend/src/home/deliberate.ts`. The cards and both sources use it. A card decides nothing itself.
- It holds only when all of this is true. In every other case the old rule stays.
  - The service is exactly `cover.stop_cover`, without data.
  - The entity is one cover with the class `garage` or `gate`, and it lists no members.
  - The device reports that it can stop.
  - Its state is `opening` or `closing`, and the data is live.
- **A second stop of the same movement asks for the confirmation.** Home Assistant can still say "opening" for a moment after the stop.
- The card shows the stop button only when the device can stop. Without it there is no button and no hint that something is missing.

## Why so narrow

Some openers work with one button: the same signal starts and stops them. A stop on a door that stands still could make it move, and so could an impatient second tap.

## What stays open

- We believe the state. A device that keeps saying "opening" after it stopped would get the first stop without a question.
- A door or a window that is a cover keeps the confirmation for its stop too. The decision names garage doors and gates.

## Consequences

- The [contracts](../contracts/1.3-card-base.md), the [threat model](../security/threat-model.md) (T01) and the [design guide](../design-guide.md) (D10) follow this decision.
