# 0059: Lamps leaves the bar on a phone when there are six places

- **Date:** 2027-01-02
- **Status:** accepted. It answers what [0056](0056-home-on-one-screen.md) left open
- **Decided by:** Wouter. The line on Home (point 3): the phase owner, agreed with the product owner

## Question

With Energy the bar has six places: Home, Lamps, Climate, Media, Security and Energy. That is too narrow on a phone. What goes?

## Result

1. On a phone Lamps goes out of the bar, and only when there are more than five places. With five or fewer nothing changes. On a tablet and a computer all six stay.
2. Lamps then opens from "All lamps" among the controls on Home and from the row Lamps in Now.
3. Both of those can be missing: nobody chose them, no lamp is on, or they are folded. So whenever Lamps is not in the bar, Home has one line of its own straight under the rooms: "Lamps", with how many are on, or "All off". It is always there then, also beside the other two, and it is never folded. A line that comes and goes with the rest would be missing just when somebody looks for it.
4. On the page Lamps itself the bar marks Home as the place where somebody is.

## The argument against

Lamps is what people use most, and now it takes one tap more from every page but Home. The line makes Home 44 px longer on a phone.

## To undo

The number of places stands in one place in the code.
