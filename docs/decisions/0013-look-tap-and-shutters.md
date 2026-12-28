# 0013: The look, a tap on a room tile, and roller shutters

- **Date:** 2026-12-28
- **Status:** accepted
- **Decided by:** Wouter, after he looked at the demo. Passed on by the product owner. No vote

## Questions and answers

1. **Do the room tiles in the demo look like his dashboard?** Judged on colours, shape, text and icons only. "Yes, looks right."
2. **What does a tap on a room tile do?** It opens the room page.
3. **Do roller shutters ask for a confirmation before they move?** No.
4. **Is his GitHub account protected with a passkey or a security key?** Yes. This is his own statement. Nobody checked it.

## Decision

- **The look:** the gate question of phase 0, "Does the demo look like my dashboard?", is answered with yes. Fable's report without open security issues is still needed to pass the gate.
- **The tap:** a tap on a room tile no longer switches the lights. The lamp on the tile may switch them, as a button of its own with its own label, focus and a target that is large enough. It is never nested inside another button. Locks, covers and alarm panels on a room tile are shown and never operated. This replaces D6 of the [design guide](../design-guide.md).
- **Roller shutters** move without a confirmation. Garage doors, gates, doors, windows, locks, and covers without a class or a state keep it.
- **The account:** the first half of the condition of risk Acc-7 in the [threat model](../security/threat-model.md) is met. Tag protection is the other half and is still to do.

## What stays open

- The small choices of taste in the design guide, under "Placeholders, Wouter decides".
- The eight remaining risks, Acc-1 to Acc-8. Wouter has not accepted them.

## Consequences

- Room pages come in phase 1. Until then the demo opens a simple placeholder page.
- The event that opens a page is part of the [contract](../contracts/0.1-interfaces.md).
