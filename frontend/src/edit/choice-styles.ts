// What the gear menu and its colour picker share: a group with its title, and a choice that is a real
// input over its face.
import { css } from "lit";
import { baseStyles, focusStyles } from "../design/styles.ts";

export const choiceStyles = [
  baseStyles,
  focusStyles,
  css`
    fieldset {
      min-width: 0;
      margin: var(--sb-space-6) 0 0;
      padding: 0;
      border: 0;
    }
    legend {
      padding: 0;
      margin: 0 0 var(--sb-space-2);
      font-size: var(--sb-font-size-row-title);
      font-weight: var(--sb-font-weight-strong);
    }
    p {
      margin: 0 0 var(--sb-space-2);
      font-size: var(--sb-font-size-body);
      color: var(--sb-text-secondary);
      overflow-wrap: anywhere;
    }
    /* The margin of the choices makes the space between them: no gap in the browsers we support. */
    .choices {
      display: flex;
      flex-wrap: wrap;
      margin: calc(var(--sb-space-2) * -1) 0 0 calc(var(--sb-space-2) * -1);
      /* The name of a room can be one long word. */
      overflow-wrap: anywhere;
    }
    .choices > * {
      position: relative;
      margin: var(--sb-space-2) 0 0 var(--sb-space-2);
    }
    .face,
    button,
    #code {
      display: flex;
      align-items: center;
      min-height: var(--sb-height-control);
      padding: var(--sb-space-1) var(--sb-space-4);
      background: var(--sb-surface-control);
      color: var(--sb-text-primary);
      border: var(--sb-line-strong) solid transparent;
      border-radius: var(--sb-radius-control);
      font: inherit;
      font-size: var(--sb-font-size-body);
    }
    input {
      width: 100%;
      margin: 0;
      cursor: pointer;
    }
    /* The real input lies over its face, so a finger, a keyboard and a screen reader all find it. */
    label > input {
      position: absolute;
      top: 0;
      left: 0;
      height: 100%;
      opacity: 0;
    }
    /* Chosen: a sign that is there without colour too. */
    input:checked + .face::before {
      content: "";
      flex: none;
      width: var(--sb-space-1);
      height: var(--sb-space-3);
      margin: calc(var(--sb-space-1) * -1) var(--sb-space-3) 0 var(--sb-space-1);
      border: solid var(--sb-accent-text);
      border-width: 0 var(--sb-line-strong) var(--sb-line-strong) 0;
      transform: rotate(45deg);
    }
    input:focus + .face {
      outline: var(--sb-line-ring-width) solid var(--sb-focus);
      outline-offset: var(--sb-line-ring-offset);
    }
    input:focus:not(:focus-visible) + .face {
      outline: none;
    }
  `,
];
