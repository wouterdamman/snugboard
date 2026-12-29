# Frontend source

TypeScript source of the Snugboard panel, cards and design tokens.

- `index.ts` registers the `snugboard-panel` element. `panel.ts` is the panel, a Lit element
  that reads only `hass`, `narrow`, `route` and `panel` (contract 0.1, section 2).
- Build: `pnpm build` writes `custom_components/snugboard/frontend/`. The output is not committed.
- Rules from decision 0005: use `static properties`, no decorators, and never `unsafeHTML`,
  `unsafeSVG`, `unsafeStatic`, `innerHTML`, `outerHTML`, `insertAdjacentHTML` or `eval`.
  `pnpm lint` enforces this. Source files use `erasableSyntaxOnly`, so `node --test` runs them directly.
- `home/` is the source of the home (contract 0.1, section 3): the demo source lives in `frontend/demo/`,
  the real one in `home/ha/` (`createHaSource`), on top of Home Assistant's `hass`.
  `data/` is the pure model that sorts a snapshot into rooms and typed items (contract 1.2).
