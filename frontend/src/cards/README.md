# Cards

One card per kind of thing in the house, all built on `ItemCard`. This page is for the person
who writes one. The contract is `docs/contracts/1.4-1.7-cards.md`; the look is in the design guide.

## Making a card

Every card has a file in `items/`, and `card-for.ts` says which kind gets which card. A kind without
a card of its own gets the fallback card. The switch card (`items/switch-card.ts`) is the example.

```ts
export class SwitchCard extends ItemCard {
  protected face(item: Item): Face {
    /* icon, word, tone, optional detail */
  }
  protected override controls(item: Item, usable: boolean): TemplateResult {
    /* buttons */
  }
}
customElements.define("snugboard-switch-card", SwitchCard);
```

What the base does for you: loading, empty, silent ("Not reporting"), old data and no connection;
the head with the state pill, the name as text, the history button and the hold; "Last changed";
busy; the status line. A silent item gets no controls. You never draw a state Home Assistant did
not report.

What you write:

- `face(item)`: the state as icon, word and tone (`active`, `idle`, `attention`). Read attributes
  only through `data/features.ts` (`numberAttr`, `textAttr`, `flagAttr`, `listAttr`, `hasFeature`).
- `controls(item, usable)`: `usable` is false with old data, no connection or a silent item; it stays true while busy, and `act()` then refuses a second press by itself. Build with
  `renderButton`, `renderButtonRow` and `renderChoice` from `base/controls.ts` and
  `<snugboard-slider>` from `base/slider.ts`. Pass `disabled: !usable`.
- Every action: `this.act(event, service, data?, entityId?)`. It goes through `startAction`, so a
  deliberate item gets the confirmation dialog, and it shows busy and the answer. Allowed service
  data is in `home/deliberate.ts`. Never call the source yourself.
- Plus and minus: `this.wantedValue(send, fits)` adds up taps and sends once after 600 ms. `fits` says whether the value can still be sent when the item reports something else; if not, the base drops it and says so.
- Words and icons: `messagesFor` from `i18n/index.ts` and `icon` from `icons/icons.ts`. Code that the first
  screen uses takes `i18n/first.ts` and `icons/first.ts`; `pnpm check:bundle` fails when card code gets in there.
- Words: add them under your group in `i18n/en-cards.ts` and `nl-cards.ts`; no word may claim safe
  or secure, and a silent device never gets a reassuring word.
- Override `isSilent(item)` only when a state outside the usual list is still readable.

Rules: tokens only (`--sb-*`), no `style`, `href` or `src` from data, browser floor Chrome 67 and
Safari 15.4 (`pnpm check:floor`). Extra styles go in your own `static styles` after `cardStyles`.

Tests: unit, `faceOf(MyCard, entity("switch.a", "on"))` from `tests/unit/cards/support/card.ts`
gives a face per state. Browser, `openCard(page, baseURL, { id, state, attributes })` from
`tests/browser/cards/card-page.ts` mounts the card, records calls, and has `axe()`,
`fitsNarrow()` and `doubleText()`. Copy `switch-card.spec.ts`. See it in the demo at
`demo.html?view=cards`.
