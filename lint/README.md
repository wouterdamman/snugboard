# Lint rules of Snugboard

`biome.json` holds the settings, the `*.grit` files here are our own rules (decision 0005), and
`fixtures/` holds one failing and one passing file per rule. `scripts/lint-selftest.mjs` runs them,
and `scripts/check-html-sinks.mjs` is a second net for what GritQL cannot see. Both are a net for
mistakes, not a wall.

Switched off on purpose:

- `suspicious/noPrototypeBuiltins`: its fix rewrites `Object.prototype.hasOwnProperty.call(x, k)`
  into `Object.hasOwn(x, k)`. `Object.hasOwn` is newer than the browser floor of decision 0008
  (Chrome 67, Safari 15.4), and the floor check (`scripts/check-floor.mjs`) rejects it.
