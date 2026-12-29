// The look every card shares (contract 1.4 to 1.7, section 2): one surface, a head with a state pill
// and the name, controls under it, one line for messages. Tokens only. A card adds what is its
// own and never restyles these. The look is the one of the room tile: calm, the surface of a card,
// light large numbers, and an accent only for what is on or needs attention.
import { css } from "lit";
import { baseStyles, focusStyles } from "../../design/styles.ts";
import { iconStyles } from "../../icons/icons.ts";
import { noticeStyles } from "./notice.ts";
import { nameStyles } from "./text.ts";

export const cardStyles = [
  baseStyles,
  focusStyles,
  iconStyles,
  nameStyles,
  noticeStyles,
  css`
    :host {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
    }
    .card {
      display: flex;
      flex-direction: column;
      min-height: var(--sb-height-tile-tablet);
      padding: var(--sb-space-4);
      background: var(--sb-surface-card);
      color: var(--sb-text-primary);
      border: var(--sb-line-hairline) solid var(--sb-line);
      border-radius: var(--sb-radius-card);
    }
    .card[data-tone="active"],
    .card[data-tone="attention"] {
      border-color: var(--sb-accent);
    }
    .card[data-tone="alarm"] {
      border-color: var(--sb-alarm);
      box-shadow: inset 0 0 0 var(--sb-line-hairline) var(--sb-alarm);
    }
    .card[data-notice="stale"],
    .card[data-notice="offline"],
    .card[data-notice="silent"],
    .card[data-notice="empty"] {
      border-style: dashed;
    }

    /* The head: the state pill and the history button on one row, then the name and a detail. */
    .head {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
      align-items: start;
      min-height: var(--sb-height-row-large);
    }
    .pill {
      grid-row: 1;
      grid-column: 1;
      justify-self: start;
      max-width: 100%;
      padding: var(--sb-space-1) var(--sb-space-2);
      border-radius: var(--sb-radius-card);
      color: var(--sb-text-secondary);
      font-size: var(--sb-font-size-meta);
      font-weight: var(--sb-font-weight-strong);
      line-height: var(--sb-icon-size-small);
      overflow-wrap: break-word;
      word-break: break-word;
    }
    .pill .sb-icon {
      --sb-icon-size: var(--sb-icon-size-small);
      display: inline-block;
      vertical-align: middle;
      margin-right: var(--sb-space-1);
    }
    .card[data-tone="active"] .pill,
    .card[data-tone="attention"] .pill {
      background: var(--sb-accent-soft);
      color: var(--sb-accent-text);
    }
    .card[data-tone="alarm"] .pill {
      color: var(--sb-alarm);
    }
    .history {
      grid-row: 1;
      grid-column: 2;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-width: var(--sb-height-tap-min);
      min-height: var(--sb-height-tap-min);
      /* The glyph sits at the corner of the card; the target reaches over the padding. */
      margin: calc((var(--sb-icon-size-medium) - var(--sb-height-tap-min)) / 2);
      padding: 0;
      background: transparent;
      color: var(--sb-text-secondary);
      border: 0;
      border-radius: var(--sb-radius-card);
      font: inherit;
      cursor: pointer;
      -webkit-appearance: none;
      /* floor-ok: the prefixed form on the line above covers the floor */
      appearance: none;
    }
    .history .sb-icon {
      --sb-icon-size: var(--sb-icon-size-medium);
    }
    .history[aria-disabled="true"] {
      cursor: default;
    }
    .head .name {
      grid-row: 2;
      grid-column: 1 / -1;
      margin-top: var(--sb-space-2);
      font-size: var(--sb-font-size-row-title);
      font-weight: var(--sb-font-weight-strong);
    }
    .detail {
      grid-row: 3;
      grid-column: 1 / -1;
      margin-top: var(--sb-space-1);
      font-size: var(--sb-font-size-number-small);
      font-weight: var(--sb-font-weight-light);
      letter-spacing: var(--sb-tracking-number);
      overflow-wrap: break-word;
      word-break: break-word;
    }
    .detail[data-words="true"] {
      font-size: var(--sb-font-size-row-title);
      font-weight: var(--sb-font-weight-regular);
      letter-spacing: normal;
    }
    .card[data-notice="stale"] .detail,
    .card[data-notice="offline"] .detail {
      color: var(--sb-text-secondary);
    }
    .meta {
      display: flex;
      flex-wrap: wrap;
      margin-top: var(--sb-space-1);
      color: var(--sb-text-secondary);
      font-size: var(--sb-font-size-meta);
    }
    .meta > * {
      margin-right: var(--sb-space-3);
    }
    .sb-age {
      overflow-wrap: break-word;
    }
    .controls {
      margin-top: var(--sb-space-3);
    }
    .controls > * + * {
      margin-top: var(--sb-space-3);
    }
    .message {
      margin: var(--sb-space-2) 0 0;
      color: var(--sb-text-secondary);
      font-size: var(--sb-font-size-meta);
      overflow-wrap: break-word;
    }
    .message:empty {
      margin: 0;
    }
    .sr-only {
      position: absolute;
      width: var(--sb-line-hairline);
      height: var(--sb-line-hairline);
      overflow: hidden;
      clip: rect(0, 0, 0, 0);
      white-space: nowrap;
    }

    /* Loading: bars in the places of the pill, the name and the detail. */
    .bar {
      background: var(--sb-track);
      border-radius: var(--sb-radius-inner);
    }
    .bar-pill {
      width: 50%;
      height: var(--sb-icon-size-small);
    }
    .bar-name {
      width: 80%;
      height: var(--sb-font-size-row-title);
      margin-top: var(--sb-space-2);
    }
    @media (prefers-reduced-motion: no-preference) {
      .card[data-notice="loading"] .bar {
        animation: sb-card-pulse calc(var(--sb-duration-slow) * 3) var(--sb-easing-standard)
          infinite alternate;
      }
      @keyframes sb-card-pulse {
        from {
          opacity: 0.4;
        }
        to {
          opacity: 1;
        }
      }
    }

    /*
     * Buttons, rows of buttons and a choice. Every card draws these through controls.ts. A row is
     * segments as wide as their words that fill the row and wrap when it is full: two or more on a
     * row where they fit, one where they do not, a word is never broken unless it is wider than
     * the card. No flex gap (browser floor): the margins of the buttons make the space, and the
     * row reaches one space over the edge to take the last one back.
     */
    .buttons,
    .choice-options {
      display: flex;
      flex-wrap: wrap;
      margin: 0 calc(var(--sb-space-2) * -1) calc(var(--sb-space-2) * -1) 0;
    }
    .buttons > .btn,
    .choice-options > .btn {
      flex: 1 1 auto;
      max-width: calc(100% - var(--sb-space-2));
      margin: 0 var(--sb-space-2) var(--sb-space-2) 0;
      padding-left: var(--sb-space-2);
      padding-right: var(--sb-space-2);
      word-break: normal;
      overflow-wrap: break-word;
    }
    .btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-width: var(--sb-height-tap-min);
      min-height: var(--sb-height-tap-min);
      margin: 0;
      padding: var(--sb-space-2) var(--sb-space-3);
      background: var(--sb-surface-control);
      color: var(--sb-text-primary);
      border: var(--sb-line-hairline) solid var(--sb-line);
      border-radius: var(--sb-radius-control);
      font: inherit;
      font-size: var(--sb-font-size-body);
      letter-spacing: inherit;
      word-spacing: inherit;
      text-align: center;
      overflow-wrap: break-word;
      word-break: break-word;
      cursor: pointer;
      -webkit-appearance: none;
      /* floor-ok: the prefixed form on the line above covers the floor */
      appearance: none;
    }
    .btn .sb-icon {
      --sb-icon-size: var(--sb-icon-size-large);
      flex: none;
    }
    .btn .sb-name,
    .btn .label {
      min-width: 0;
    }
    .btn .sb-icon + .sb-name,
    .btn .sb-icon + .label {
      margin-left: var(--sb-space-2);
    }
    .btn[aria-disabled="true"] {
      color: var(--sb-text-secondary);
      border-style: dashed;
      cursor: default;
    }
    .btn[aria-pressed="true"] {
      background: var(--sb-surface-selected);
      font-weight: var(--sb-font-weight-strong);
      box-shadow: inset 0 0 0 var(--sb-line-strong) var(--sb-text-primary);
    }
    .btn[data-wanted="true"] {
      border-style: dashed;
      border-color: var(--sb-text-primary);
    }
    /* Icon buttons: a target wide each, sharing one row; they wrap only when 3 targets do not fit. */
    .buttons-compact > .btn {
      flex: 1 0 var(--sb-height-tap-min);
      padding-left: var(--sb-space-1);
      padding-right: var(--sb-space-1);
    }
    /* Two buttons that must not touch: one at each end of the row, free space between them. */
    .buttons.buttons-apart {
      justify-content: space-between;
    }
    .buttons-apart > .btn {
      flex: 0 1 auto;
    }
    .choice-label {
      margin: 0 0 var(--sb-space-2);
      color: var(--sb-text-secondary);
      font-size: var(--sb-font-size-meta);
      font-weight: var(--sb-font-weight-strong);
      overflow-wrap: break-word;
    }
    .card[aria-busy="true"] .btn,
    .card[aria-busy="true"] snugboard-slider {
      cursor: progress;
    }

    /* A list of members or entries, each with a button of its own. */
    .rows {
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .rows > li {
      display: flex;
      align-items: center;
      justify-content: space-between;
      min-height: var(--sb-height-row);
      border-top: var(--sb-line-hairline) solid var(--sb-line);
    }
    .rows > li > .sb-name {
      flex: 1 1 auto;
      margin-right: var(--sb-space-2);
    }
    .rows > li > .btn {
      flex: none;
    }
  `,
];

/**
 * The wide form of a card (`data-wide` on the host, set by `WideController` in wide.ts): the head
 * at the left, the controls at the right. A card that uses it puts everything at the right inside
 * `.controls`.
 */
export const wideStyles = css`
  :host([data-wide]) .card {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1.7fr);
    grid-template-areas:
      "head side"
      "meta side"
      "msg side";
    grid-template-rows: auto auto 1fr;
    grid-column-gap: var(--sb-space-4);
    align-content: start;
  }
  :host([data-wide]) .head {
    grid-area: head;
  }
  :host([data-wide]) .meta {
    grid-area: meta;
  }
  :host([data-wide]) .controls {
    grid-area: side;
    margin-top: 0;
  }
  :host([data-wide]) .message {
    grid-area: msg;
  }
`;
