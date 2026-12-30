# 0030: An order is a list of what comes first

- **Date:** 2026-12-30
- **Status:** accepted
- **Decided by:** a vote of three independent agents, 3-0

## Question

How is the order of rooms, and later of things, stored as a difference? And what happens when the house and a user both have one?

## Options

1. **"These first".** Inside a floor the rooms in the list come first, in that order. The rest follows as the layer below has it. The list of the user is applied on the result of the house.
2. **Moves.** Only what was moved: "kitchen after hall". A true difference, but moves can form circles and depend on which one is applied first.
3. **The whole order.** Always every room. The list of the user replaces that of the house. A new room is put behind its automatic neighbour.

## Votes

| Voter | Angle | Choice | Reason | Strongest argument against |
|---|---|---|---|---|
| 1 | Consistency and upkeep | 1 | One small function, applied twice. It fits things too, and an order per screen type later | After dragging, the list names most rooms and acts as a full order |
| 2 | Security and failure | 1 | Every list has one result: no circles, unknown ids are ignored, no room gets lost | A new room lands behind the listed ones, where nobody notices it |
| 3 | Use | 1 | `["kitchen", "hall"]` means what it says, and a short list is valid | Moving one room can store six, and later changes of the house no longer reach those |

## Result

Option 1, 3-0. A double id is refused. The pencil (2.4) stores only the floors where something was moved.

Not taken over yet: a warning for an id that Home Assistant does not know. It helps an agent with a typing error and belongs to the check command of 2.6.

## Reason

It is the easiest to say, to write by hand and to combine. The price is that a new room comes last on its floor once somebody listed the others.
