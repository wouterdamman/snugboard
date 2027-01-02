# 0022: The memory of a stop belongs to the open panel

- **Date:** 2026-12-29
- **Status:** accepted
- **Decided by:** the phase owner, after Fable's finding F5. No vote: it writes down how [0016](0016-stop-without-a-confirmation.md) works and changes nothing

## Question

Decision 0016 says that a second stop of the same movement asks for the confirmation. Where is the first stop remembered?

## Decision

In the open panel, in memory (`stopped` in `frontend/src/cards/base/start-action.ts`). So the second stop goes at once, without a question, when it comes from:

- another tablet, phone or browser tab;
- the same tablet after a reload, or after Home Assistant replaced the panel.

## Reason

- A better memory would have to be shared by all devices, through Home Assistant. That needs a service and a store of its own, and an answer from it before a stop: exactly the second that 0016 saves.
- The browser's own storage helps only after a reload on the same device.
- The case is small: two stops of one movement, from two places, on an opener with one button, before Home Assistant reports that the door stands still.

The argument against: on such an opener that second stop can start the door again.
