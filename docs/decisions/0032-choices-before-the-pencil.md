# 0032: Choices before the pencil: whose dashboard, one order, setup in Snugboard, one accent colour

- **Date:** 2026-12-30
- **Status:** accepted
- **Decided by:** Wouter, who answered four questions after sub-phase 2.1. Passed on by the product owner. No vote
- **Replaces:** the proposal in [PROJECT.md](../PROJECT.md) section 3.1 to store the order of rooms per screen type, and the place of the house setup in section 3.4

## Questions and answers

1. **Whose dashboard does the pencil change?** Your own. An administrator can choose "for everybody" before Done.
2. **Another order of rooms on a phone than on a tablet or a desktop?** One order for all screens first. An order per screen can be added later, so the format must keep allowing it.
3. **Where does the first setup of the house happen?** In Snugboard itself, at the first visit of the administrator. The menu of Home Assistant only adds the integration.
4. **How free is the choice of colours?** One accent colour of your own, next to a few ready-made schemes. Snugboard keeps text readable on it.

## Why

1. A person who tries something changes nothing for the others in the house.
2. One order is easier to understand: what you see on one screen is what you get on the next.
3. You see the result while you choose, and it is the same code as the pencil.
4. Free backgrounds break contrast quickly. One accent colour gives a home its own look without that.

## Arguments against

1. An administrator who sets up the home for the family has to choose "for everybody" each time, and can forget it. The bar therefore always says for whom the change is.
2. A long list that works on a desktop can be tiresome on a phone, where the most used room should be on top. A wall tablet can have its own user until then.
3. Home Assistant users expect questions while they add an integration. Until the administrator opens Snugboard, the house has the automatic dashboard.
4. Somebody who wants the exact colours of the home cannot get them.

## Consequences

- The code of 2.3a gets the layer from its caller and has no default. The pencil (2.4) passes the layer of the user.
- `rooms_order` stays one list. An order per screen would be a new key next to it, with a new version of the format and a migration that changes nothing in the old list.
- `config_flow.py` keeps asking nothing. 2.2 is a screen of Snugboard.
- The format has no accent colour yet. 2.3b adds it, with a new version of the format.
