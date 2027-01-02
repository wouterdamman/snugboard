// The look every card shares (contract 1.4 to 1.7, section 2): one surface, a head with a state pill
// and the name, controls under it, one line for messages. Tokens only. A card adds what is its
// own and never restyles these. The look is the one of the room tile: calm, the surface of a card,
// light large numbers, and an accent only for what is on or needs attention.
import { css } from "lit";
import { signStyles, switchStyles } from "../../design/row-styles.ts";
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
  signStyles,
  switchStyles,
  css`
    :host {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
    }
    .card {
      display: flex;
      flex-direction: column;
      padding: var(--sb-space-2) var(--sb-space-4) var(--sb-space-4);
      background: var(--sb-surface-card);
      color: var(--sb-text-primary);
      border: var(--sb-line-hairline) solid var(--sb-line);
      border-radius: var(--sb-radius-card);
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

    /* The head: one line with the name at the left and the value at the right. */
    .line {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      width: 100%;
      min-width: 0;
      min-height: var(--sb-height-tap-min);
    }
    .line > .name,
    .line > .history {
      flex: 0 1 auto;
    }
    /* A name without a history has no target around it, and still keeps clear of the top edge. */
    .line > .name {
      padding: var(--sb-space-2) var(--sb-space-2) var(--sb-space-2) 0;
    }
    /* The name opens the history and the value switches: two targets that never touch. */
    .line > .history {
      margin-right: var(--sb-space-4);
    }
    .pill {
      max-width: 100%;
      padding: var(--sb-space-1) 0;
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
      padding: var(--sb-space-1) var(--sb-space-2);
      background: var(--sb-accent-soft);
      color: var(--sb-accent-text);
    }
    .card[data-tone="attention"] .pill {
      background: var(--sb-attention);
      color: var(--sb-surface-card);
    }
    .card[data-tone="alarm"] .pill {
      color: var(--sb-alarm);
    }
    .history,
    .switch {
      min-height: var(--sb-height-tap-min);
      margin: 0;
      padding: 0;
      background: transparent;
      color: inherit;
      border: 0;
      font: inherit;
      letter-spacing: inherit;
      word-spacing: inherit;
      cursor: pointer;
      -webkit-appearance: none;
      /* floor-ok: the prefixed form on the line above covers the floor */
      appearance: none;
    }
    .history {
      display: inline-flex;
      align-items: center;
      min-width: var(--sb-height-tap-min);
      max-width: 100%;
      border-radius: var(--sb-radius-inner);
      text-align: start;
    }
    .history > .sb-icon {
      --sb-icon-size: var(--sb-icon-size-medium);
      flex: none;
      margin-left: var(--sb-space-1);
      color: var(--sb-text-secondary);
    }
    .history[aria-disabled="true"],
    .switch[aria-disabled="true"] {
      cursor: default;
    }
    .name {
      min-width: 0;
      font-size: var(--sb-font-size-row-title);
      font-weight: var(--sb-font-weight-strong);
    }

    /* The value that is also the switch: a target of 64 by 44 px around a smaller pill. */
    .switch {
      flex: 0 1 auto;
      max-width: 100%;
      display: inline-flex;
      align-items: center;
      justify-content: flex-end;
      min-width: var(--sb-height-row-large);
      margin-left: auto;
      border-radius: var(--sb-radius-control);
    }
    .switch-face {
      max-width: 100%;
      display: inline-flex;
      align-items: center;
      padding: var(--sb-space-1) var(--sb-space-3) var(--sb-space-1) var(--sb-space-2);
      background: var(--sb-surface-control);
      border: var(--sb-line-hairline) solid transparent;
      border-radius: var(--sb-radius-inner);
      font-size: var(--sb-font-size-body);
      font-weight: var(--sb-font-weight-strong);
      line-height: var(--sb-icon-size-medium);
    }
    .switch-face .sb-icon {
      --sb-icon-size: var(--sb-icon-size-medium);
      margin-right: var(--sb-space-1);
    }
    .switch-face > span:last-child {
      min-width: 0;
      overflow-wrap: break-word;
    }
    .switch[aria-checked="true"] .switch-face {
      background: var(--sb-accent-soft);
      color: var(--sb-accent-text);
    }
    .switch[aria-disabled="true"] .switch-face {
      background: transparent;
      border: var(--sb-line-hairline) dashed var(--sb-text-secondary);
      color: var(--sb-text-secondary);
    }

    /* One line of a list card. The list draws the surface and the hairlines. The name keeps its
       longest word whole: when the value does not fit next to it, the value goes under it. */
    .row {
      display: flex;
      flex-direction: column;
      justify-content: center;
      min-height: var(--sb-height-row);
      padding: 0 var(--sb-space-4);
      color: var(--sb-text-primary);
      font-size: var(--sb-font-size-body);
    }
    .row .name {
      color: var(--sb-text-soft);
      font-size: var(--sb-font-size-body);
      font-weight: var(--sb-font-weight-regular);
    }
    .row[data-kind="light"] .name,
    .row[data-kind="light_group"] .name {
      color: var(--sb-text-primary);
      font-size: var(--sb-font-size-row-title);
      font-weight: var(--sb-font-weight-strong);
    }
    .row .line {
      min-height: calc(var(--sb-height-row) - var(--sb-line-hairline));
      position: relative;
    }
    .row > .history.line {
      display: flex;
      padding-right: calc(var(--sb-icon-size-medium) + var(--sb-space-1));
    }
    /* Inside the padding, and in the middle of a line that got higher. */
    .row > .history.line > .sb-icon {
      position: absolute;
      top: calc(50% - var(--sb-icon-size-medium) / 2);
      right: 0;
      margin: 0;
    }
    .name-cell {
      flex: 1 1 0;
      min-width: min-content;
      max-width: 100%;
      margin-right: var(--sb-space-3);
    }
    .row .name {
      word-break: normal;
      overflow-wrap: break-word;
    }
    .value-cell {
      flex: 0 1 auto;
      min-width: 0;
      max-width: 100%;
      margin-left: auto;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: flex-end;
      text-align: end;
    }
    /* A line that operates something: its sign, its name and the control, with air above and below it. */
    .row .tool {
      padding: var(--sb-space-2) 0;
      min-height: calc(var(--sb-height-tap-min) + var(--sb-space-2) * 2);
      box-sizing: border-box;
    }
    .tool .name-cell {
      margin-right: var(--sb-space-2);
    }
    /* A second line under the name takes of the air of the row, so that the row stays as high as the others. */
    .tool .meta {
      margin: 0 0 calc(var(--sb-space-1) * -1);
    }
    .tool .name:not(:last-child) {
      margin-top: calc(var(--sb-space-1) * -1);
    }
    /* The button of the history reaches over the line under the name too: one target of 44 px. */
    .tool .history {
      align-items: flex-start;
      margin-bottom: calc(var(--sb-space-6) * -1);
    }
    .tool .history + .meta {
      position: relative;
      margin: 0;
      pointer-events: none;
    }
    .tool .name {
      color: var(--sb-text-primary);
    }
    .tool > .switch {
      margin-left: auto;
    }
    .tool > .btn {
      flex: none;
      min-width: calc(var(--sb-height-tap-min) * 2);
      margin-left: auto;
      font-weight: var(--sb-font-weight-strong);
    }
    .said {
      margin-right: var(--sb-space-2);
      font-weight: var(--sb-font-weight-strong);
    }
    .switch[aria-disabled="true"] > .flip {
      background: transparent;
      border-style: dashed;
      border-color: var(--sb-text-secondary);
    }
    .switch[aria-disabled="true"] > .flip::after {
      background: var(--sb-text-secondary);
    }
    /* A state can be a sentence of a device: it wraps, and only a word wider than the row is broken. */
    .value {
      min-width: 0;
      max-width: 100%;
      display: inline-flex;
      align-items: center;
      overflow-wrap: break-word;
      word-break: break-word;
      font-weight: var(--sb-font-weight-strong);
    }
    .value .sb-icon {
      --sb-icon-size: var(--sb-icon-size-medium);
      margin-right: var(--sb-space-1);
    }
    .quiet {
      margin-right: var(--sb-space-3);
      color: var(--sb-text-secondary);
      font-size: var(--sb-font-size-meta);
    }
    .row[data-tone="active"] .value {
      color: var(--sb-accent-text);
    }
    .row[data-tone="attention"] .value {
      color: var(--sb-attention);
    }
    .row[data-tone="alarm"] .value {
      color: var(--sb-alarm);
    }
    .row[data-tone="alarm"] {
      box-shadow: inset 0 0 0 var(--sb-line-strong) var(--sb-alarm);
      border-radius: var(--sb-radius-inner);
    }
    .row > .meta {
      margin: 0 0 var(--sb-space-2);
    }
    .row > .message:not(:empty) {
      margin: 0 0 var(--sb-space-2);
    }
    .detail {
      display: block;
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
      color: var(--sb-text-secondary);
      font-size: var(--sb-font-size-meta);
    }
    .meta > * {
      min-width: 0;
      margin-right: var(--sb-space-3);
    }
    .sb-age {
      overflow-wrap: break-word;
    }
    .controls {
      margin-top: var(--sb-space-2);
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
    /* The line shows only with the colours of the system, which take the ground and the ring away. */
    .btn[aria-pressed="true"] {
      text-decoration: underline transparent;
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
    margin-top: var(--sb-space-2);
  }
  :host([data-wide]) .message {
    grid-area: msg;
  }
`;
