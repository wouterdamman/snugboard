# 0021: The order on a page that stays open

- **Date:** 2026-12-29
- **Status:** accepted
- **Decided by:** a vote, 3-0

## Question

A page puts its things in order when it opens, and nothing jumps after that. A tablet on a wall never closes its page. A door that was shut days ago then still stands under "Needs attention", and one that opened since then does not.

## Options

1. **B1:** put the things in order again when nobody has touched the page for five minutes.
2. **B2:** only when the page becomes visible again or the connection returns.
3. **B3:** leave it as it is, and look at it again in phase 2.

## Votes

| Voter | Angle | Choice | Reason | Strongest argument against |
|---|---|---|---|---|
| 1 | Consistency with the guide | B1 | A heading must be true, and nothing jumps under a finger | Someone who only looks can see a card move |
| 2 | Use and readability | B1 | It helps the tablet that always shows the page | The same |
| 3 | Technique and upkeep | B1 | Only this repairs a tablet that never hides its page, and one timer exists already | A page that depends on time is harder to test |

## Result

B1 on the room and the Security page, in one helper: `QuietOrder` in `frontend/src/pages/quiet-order.ts`.

- A pointer, a touch, a key, the wheel and scrolling start the five minutes again.
- Never while a dialog is open, on old data, or while somebody uses the keyboard inside the page. The focus that a tap leaves behind does not count.
- No call of ours lasts five minutes, so no action can be waiting.
- An alarm still moves to the top at once.

## Reason

The tablet on the wall is a main target. The best argument against stays: the page cannot see a person who only looks, and a card can move just before the finger lands. Everything that opens a house or stops an alarm asks for a confirmation, which names the thing.
