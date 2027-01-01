// The look of the history pop-up. Tokens only. The pictures draw with the same tokens, and a length
// in a picture is an attribute made from a number that we computed, never from text of the house.
import { css } from "lit";
import { baseStyles, focusStyles } from "../../design/styles.ts";
import { iconStyles } from "../../icons/icons.ts";
import { nameStyles } from "../base/text.ts";

export const historyStyles = [
  baseStyles,
  focusStyles,
  iconStyles,
  nameStyles,
  css`
    dialog {
      box-sizing: border-box;
      width: calc(100% - var(--sb-space-5));
      max-width: calc(var(--sb-height-row-large) * 9);
      max-height: calc(100% - var(--sb-space-6));
      margin: auto;
      padding: 0;
      overflow: hidden;
      background: var(--sb-surface-sheet);
      color: var(--sb-text-primary);
      border: var(--sb-line-hairline) solid var(--sb-line);
      border-radius: var(--sb-radius-card);
      font-family: var(--sb-font-family);
      font-size: var(--sb-font-size-body);
    }
    dialog[open] {
      display: flex;
      flex-direction: column;
    }
    dialog::backdrop {
      background: var(--sb-scrim);
    }
    .sheet {
      flex: 1 1 auto;
      min-height: 0;
      padding: var(--sb-space-5);
      overflow-y: auto;
    }
    .top {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
    }
    h2 {
      flex: 1 1 auto;
      min-width: 0;
      margin: 0 var(--sb-space-3) 0 0;
      font-size: var(--sb-font-size-page-title);
      font-weight: var(--sb-font-weight-light);
      letter-spacing: var(--sb-tracking-number);
    }
    h3,
    p {
      margin: 0;
    }
    button {
      min-width: var(--sb-height-tap-min);
      min-height: var(--sb-height-tap-min);
      margin: 0;
      padding: 0 var(--sb-space-3);
      background: var(--sb-surface-control);
      color: var(--sb-text-primary);
      border: var(--sb-line-hairline) solid var(--sb-line);
      border-radius: var(--sb-radius-control);
      font: inherit;
      cursor: pointer;
    }
    .close {
      flex: none;
      padding: 0;
      background: transparent;
      border-color: transparent;
    }
    .close .sb-icon {
      --sb-icon-size: var(--sb-icon-size-medium);
    }
    .periods {
      display: flex;
      flex-wrap: wrap;
      margin-top: var(--sb-space-4);
    }
    .periods button {
      margin: 0 var(--sb-space-2) var(--sb-space-2) 0;
    }
    /* The line shows only with the colours of the system, which take the ground and the ring away. */
    .periods button[aria-pressed="true"] {
      text-decoration: underline transparent;
      background: var(--sb-surface-selected);
      font-weight: var(--sb-font-weight-strong);
      box-shadow: inset 0 0 0 var(--sb-line-strong) var(--sb-text-primary);
    }
    .body {
      margin-top: var(--sb-space-3);
    }
    .state {
      color: var(--sb-text-secondary);
    }
    .state button {
      margin-top: var(--sb-space-3);
    }
    .age {
      margin: var(--sb-space-1) 0 0;
      color: var(--sb-text-secondary);
      font-size: var(--sb-font-size-meta);
      overflow-wrap: break-word;
    }
    .note {
      margin-top: var(--sb-space-3);
      color: var(--sb-text-secondary);
      font-size: var(--sb-font-size-meta);
      overflow-wrap: break-word;
    }
    .summary {
      margin-top: var(--sb-space-3);
      overflow-wrap: break-word;
    }
    .sr-only {
      position: absolute;
      width: var(--sb-line-hairline);
      height: var(--sb-line-hairline);
      overflow: hidden;
      clip: rect(0, 0, 0, 0);
      white-space: nowrap;
    }

    /* The line of the averages. */
    .graph {
      margin-top: var(--sb-space-3);
    }
    .line {
      display: block;
      width: 100%;
      height: auto;
    }
    .stroke {
      fill: none;
      stroke: var(--sb-accent);
      stroke-width: var(--sb-line-strong);
      stroke-linejoin: round;
      stroke-linecap: round;
      vector-effect: non-scaling-stroke;
    }
    .dot {
      fill: var(--sb-accent);
    }
    .guide {
      stroke: var(--sb-line);
      stroke-width: var(--sb-line-hairline);
      vector-effect: non-scaling-stroke;
    }
    .ends {
      display: flex;
      justify-content: space-between;
      color: var(--sb-text-secondary);
      font-size: var(--sb-font-size-meta);
    }
    .ends > * + * {
      margin-left: var(--sb-space-3);
      text-align: right;
    }

    /* The bars of the days. */
    .day {
      display: flex;
      align-items: center;
      margin-top: var(--sb-space-1);
    }
    .day-label {
      flex: 0 0 calc(var(--sb-height-row-large) * 1.5);
      min-width: 0;
      margin-right: var(--sb-space-2);
      color: var(--sb-text-secondary);
      font-size: var(--sb-font-size-meta);
      overflow-wrap: break-word;
    }
    .bar {
      flex: 1 1 0;
      min-width: 0;
      height: var(--sb-icon-size-medium);
    }
    .track {
      fill: var(--sb-track);
    }
    .piece[data-tone="active"] {
      fill: var(--sb-accent);
    }
    .piece[data-tone="idle"] {
      fill: var(--sb-text-muted);
    }
    .piece[data-tone="other"] {
      fill: var(--sb-text-soft);
    }
    .piece[data-tone="gap"] {
      fill: var(--sb-surface-sheet);
      stroke: var(--sb-text-secondary);
      stroke-width: var(--sb-line-strong);
      stroke-dasharray: 4 3;
      vector-effect: non-scaling-stroke;
    }
    .legend {
      display: flex;
      flex-wrap: wrap;
      margin: var(--sb-space-3) 0 0;
      padding: 0;
      list-style: none;
      color: var(--sb-text-secondary);
      font-size: var(--sb-font-size-meta);
    }
    .legend li {
      margin: 0 var(--sb-space-3) var(--sb-space-1) 0;
    }
    .swatch {
      display: inline-block;
      width: var(--sb-icon-size-small);
      height: var(--sb-icon-size-small);
      margin-right: var(--sb-space-1);
      vertical-align: middle;
      border: var(--sb-line-hairline) solid var(--sb-line);
    }
    .swatch[data-tone="active"] {
      background: var(--sb-accent);
    }
    .swatch[data-tone="idle"] {
      background: var(--sb-text-muted);
    }
    .swatch[data-tone="other"] {
      background: var(--sb-text-soft);
    }
    .swatch[data-tone="gap"] {
      border: var(--sb-line-strong) dashed var(--sb-text-secondary);
    }

    /* The tables: the accessible form of the pictures. */
    table {
      width: 100%;
      margin-top: var(--sb-space-3);
      border-collapse: collapse;
    }
    caption {
      padding: 0;
      color: var(--sb-text-secondary);
      font-size: var(--sb-font-size-label);
      letter-spacing: var(--sb-tracking-label);
      text-align: left;
      text-transform: uppercase;
    }
    th,
    td {
      padding: var(--sb-space-2) var(--sb-space-2) var(--sb-space-2) 0;
      border-top: var(--sb-line-hairline) solid var(--sb-line);
      text-align: left;
      vertical-align: top;
      overflow-wrap: break-word;
      word-break: break-word;
    }
    /* A label is one word, and stays whole. */
    th {
      font-weight: var(--sb-font-weight-strong);
      overflow-wrap: normal;
      word-break: normal;
    }
    thead th {
      color: var(--sb-text-secondary);
      font-size: var(--sb-font-size-meta);
      font-weight: var(--sb-font-weight-regular);
    }
    tr[data-gap="true"] td {
      color: var(--sb-text-secondary);
      font-style: italic;
    }
    @media (prefers-reduced-motion: no-preference) {
      .state[aria-busy="true"] {
        animation: sb-history-pulse calc(var(--sb-duration-slow) * 3) var(--sb-easing-standard)
          infinite alternate;
      }
      @keyframes sb-history-pulse {
        from {
          opacity: 0.5;
        }
        to {
          opacity: 1;
        }
      }
    }
  `,
];
