# Frontend tests

- `unit/`: tests that run in Node, without a browser (`pnpm test:unit`).
- `browser/`: tests in Chromium at phone, tablet and desktop size, with the accessibility scan, the guard against outside requests, and the speed budget in a slowed-down browser (`pnpm build`, then `pnpm test:browser`).
