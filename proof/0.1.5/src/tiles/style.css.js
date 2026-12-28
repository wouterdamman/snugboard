// Shared tile style, written for this measurement (AGPL-3.0, same as the repo).
export const TILE_CSS = `
:host { display: inline-block; font: 14px system-ui, sans-serif; }
button {
  all: unset; box-sizing: border-box; display: flex; flex-direction: column;
  align-items: center; gap: 6px; width: 120px; padding: 12px;
  border-radius: 16px; background: #e9eef2; color: #1d2730; cursor: pointer;
}
button.on { background: #ffb74d; }
button:focus-visible { outline: 3px solid #1565c0; outline-offset: 2px; }
svg { width: 32px; height: 32px; fill: currentColor; }
.name { font-weight: 600; }
.temp { opacity: 0.8; }
`;
