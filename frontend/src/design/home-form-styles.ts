// The sizes of Home with modules (docs/contracts/3.2-modules.md) that are no step of a scale: its columns, the small
// tile of a room, the clock, and the lines of Now and of the controls. They grow with the text.
import { css } from "lit";
import { nameStyles } from "../cards/base/text.ts";

const scale = css`var(--sb-scale, 1)`;
/** On a screen with room to spare the tiles grow, and the type in them (modules/arrange.ts). */
const type = css`var(--sb-scale, 1) * var(--type, 1)`;

export const smallTileStyles = css`
  :host([compact]) .small {
    min-height: var(--tile, calc(86px * ${scale}));
    padding: 9px 10px;
    border-radius: var(--sb-radius-control);
    justify-content: space-between;
    --sb-icon-size: calc(var(--sb-icon-size-small) * var(--type, 1));
  }
  .small > span {
    position: relative;
    display: block;
    pointer-events: none;
  }
  .small > .sr-only {
    position: absolute;
  }
  .small > .first,
  .small > .last {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .small > .first {
    min-height: 22px;
  }
  .small .temp {
    flex: 0 1 auto;
    margin: 0;
    font-size: calc(18px * ${type});
  }
  .small > .who {
    flex: none;
    margin: 3px 0;
    font-size: calc(14px * ${type});
    line-height: 1.25;
  }
  :host([compact]) .small .name {
    margin: 0;
  }
  .small > .last {
    min-height: calc(18px * ${type});
    font-size: calc(12px * ${type});
    line-height: 1.3;
  }
  .small .meta {
    font-size: inherit;
    min-width: 0;
  }
  .small .stands {
    color: inherit;
    font-weight: var(--sb-font-weight-strong);
  }
  .small[data-state="attention"] .stands {
    color: var(--sb-attention);
  }
  .small[data-state="alarm"] .stands {
    color: var(--sb-alarm);
  }
  /* The lamp is a target of 44 px in the corner. Only its sign and its number take room. */
  .small .corner {
    justify-content: flex-end;
    margin: -11px -10px -11px auto;
    padding: 0 10px;
    border-radius: var(--sb-radius-control);
    color: var(--sb-text-secondary);
    font-size: calc(13px * ${type});
    font-weight: var(--sb-font-weight-strong);
    --sb-icon-size: calc(18px * ${type});
  }
  .small .corner[data-lit] {
    color: var(--sb-accent-text);
  }
  .small .corner > span {
    margin-left: 2px;
  }
`;

export const homeFormStyles = [
  nameStyles,
  css`
    :host {
      display: block;
      font-size: var(--sb-font-size-body);
      line-height: 1.35;
    }
    [hidden] {
      display: none !important;
    }
    p {
      margin: 0;
    }
    h2 {
      display: flex;
      align-items: center;
      min-height: var(--sb-height-tap-min);
      margin: 0;
      font-size: var(--sb-font-size-label);
      font-weight: var(--sb-font-weight-strong);
      letter-spacing: var(--sb-tracking-label);
      text-transform: uppercase;
      color: var(--sb-text-secondary);
      overflow-wrap: anywhere;
    }
    button {
      margin: 0;
      color: inherit;
      font: inherit;
      cursor: pointer;
    }
    .soft {
      color: var(--sb-text-secondary);
      overflow-wrap: anywhere;
    }

    /* One column: everything under each other. Wider: Now beside the rooms, and the controls under or beside them. */
    .form {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      grid-template-areas: "hello" "above" "left" "rooms" "side";
      align-items: start;
    }
    .form > * {
      min-width: 0;
    }
    .above {
      grid-area: above;
    }
    .alarm {
      padding-bottom: var(--sb-space-3);
    }
    .left {
      grid-area: left;
    }
    .rooms {
      grid-area: rooms;
      margin-top: var(--sb-space-3);
    }
    .side {
      grid-area: side;
      margin-top: var(--sb-space-3);
    }
    .form:not([data-columns="1"]) {
      grid-column-gap: var(--sb-space-7);
      padding-top: var(--sb-space-3);
    }
    .form:not([data-columns="1"]) > .rooms {
      margin-top: 0;
    }
    [data-aside] {
      grid-template-columns: calc(260px * ${scale}) minmax(0, 1fr);
      grid-template-rows: auto auto 1fr;
      grid-template-areas: "above above" "left rooms" "left side";
    }
    [data-columns="3"][data-side] {
      grid-template-columns: minmax(0, 1fr) calc(290px * ${scale});
      grid-template-areas: "above above" "left left" "rooms side";
    }
    [data-columns="3"][data-aside][data-side] {
      grid-template-columns: calc(260px * ${scale}) minmax(0, 1fr) calc(290px * ${scale});
      grid-template-areas: "above above above" "left rooms side";
    }
    [data-columns="3"] > .side {
      margin-top: 0;
    }
    .things {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      grid-gap: var(--sb-space-2);
    }
    [data-columns="2"] .side .things {
      grid-template-columns: repeat(auto-fill, minmax(calc(270px * ${scale}), 1fr));
    }

    /* The date, the weather and the clock. */
    /* The buttons go under the greeting when its longest word needs the room. */
    .hello {
      grid-area: hello;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      padding: var(--sb-space-3) 0 var(--sb-space-2);
    }
    .title {
      flex: 1 1 0;
      min-width: min-content;
      margin-right: var(--sb-space-2);
      font-size: calc(14px + 16px * ${scale});
      font-weight: var(--sb-font-weight-strong);
      letter-spacing: var(--sb-tracking-number);
      line-height: 1.2;
    }
    ::slotted([slot="tools"]) {
      display: flex;
    }
    @media (max-width: 374px) {
      .title {
        font-size: calc(12px + 12px * ${scale});
      }
    }
    .line {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      min-height: 2.7em;
      margin-bottom: var(--sb-space-2);
    }
    .moment {
      display: flex;
      align-items: center;
      flex: 1 1 10em;
      margin-right: var(--sb-space-3);
    }
    .moment > .sb-icon {
      margin-right: var(--sb-space-2);
    }
    .clock {
      font-size: 2em;
      font-weight: var(--sb-font-weight-light);
      font-variant-numeric: tabular-nums;
      letter-spacing: var(--sb-tracking-number);
      line-height: 1.1;
    }
    .large {
      display: block;
    }
    .large > .clock {
      margin: 0 0 var(--sb-space-2) -0.04em;
      font-size: 5.6em;
      letter-spacing: -0.05em;
      line-height: 0.95;
    }

    /* The heading of a list: the whole of it is the button. */
    .fold {
      display: flex;
      align-items: center;
      justify-content: space-between;
      width: 100%;
      min-height: var(--sb-height-tap-min);
      padding: 0;
      background: none;
      border: 0;
      border-radius: var(--sb-radius-inner);
      letter-spacing: inherit;
      text-align: start;
      text-transform: inherit;
    }
    .more {
      display: flex;
      align-items: center;
      margin-left: var(--sb-space-3);
      letter-spacing: normal;
      text-transform: none;
      font-size: var(--sb-font-size-meta);
      color: var(--sb-text-primary);
    }
    .more > .sb-icon {
      margin-left: var(--sb-space-1);
      transform: rotate(90deg);
    }
    [aria-expanded="true"] .more > .sb-icon {
      transform: rotate(-90deg);
    }

    /* What goes on, and one line to operate something. */
    .thing {
      display: flex;
      align-items: center;
      box-sizing: border-box;
      width: 100%;
      height: 100%;
      min-height: 62px;
      padding: 8px 15px;
      color: var(--sb-text-primary);
      text-align: start;
    }
    .thing,
    .surface {
      background: var(--sb-surface-card);
      border: var(--sb-line-hairline) solid var(--sb-line);
      border-radius: var(--sb-radius-card);
    }
    .left .thing {
      min-height: 54px;
      padding: 7px 11px;
      border-radius: var(--sb-radius-control);
    }
    .left .sign {
      width: 34px;
      height: 34px;
    }
    /* As high as the card that is on its way, or the lists would change when it comes. */
    .wait.climate {
      min-height: calc(128px * ${scale});
    }
    .wait.media {
      min-height: calc(223px * ${scale});
    }
    [data-columns="2"] .wait.climate {
      min-height: calc(89px * ${scale});
    }
    [data-columns="2"] .wait.media {
      min-height: calc(179px * ${scale});
    }
    .both {
      flex: 1 1 0;
      min-width: 0;
    }
    .both > * {
      display: block;
    }
    .left .sb-name,
    .both > .soft {
      font-size: var(--sb-font-size-meta);
      color: var(--sb-text-secondary);
    }
    .says {
      color: var(--sb-accent-text);
      font-weight: var(--sb-font-weight-strong);
      overflow-wrap: anywhere;
    }
    .says[data-warns] {
      color: var(--sb-attention);
    }
    .says > .sb-icon {
      --sb-icon-size: var(--sb-icon-size-small);
      margin-right: var(--sb-space-1);
      vertical-align: -0.15em;
    }
    .unknown {
      margin-top: var(--sb-space-2);
    }
    .press {
      flex: none;
      min-width: calc(var(--sb-height-tap-min) * 2);
      min-height: var(--sb-height-tap-min);
      margin-left: var(--sb-space-2);
      padding: 0 var(--sb-space-3);
      background: var(--sb-surface-control);
      border: var(--sb-line-hairline) solid var(--sb-line);
      border-radius: var(--sb-radius-control);
      font-weight: var(--sb-font-weight-strong);
    }
    .press[aria-disabled="true"] {
      background: none;
      border: var(--sb-line-hairline) dashed var(--sb-text-secondary);
      color: var(--sb-text-secondary);
      cursor: default;
    }
    /* On a phone two beside each other, while the words have room. */
    [data-columns="1"] .left .things {
      grid-template-columns: repeat(auto-fill, minmax(calc(150px * ${scale}), 1fr));
    }

    .tabs {
      display: flex;
      flex-wrap: wrap;
      margin-bottom: var(--sb-space-2);
      padding: var(--sb-space-1);
      background: var(--sb-surface-card);
      border: var(--sb-line-hairline) solid var(--sb-line);
      border-radius: var(--sb-radius-control);
    }
    .tabs > button {
      display: flex;
      flex: 1 1 auto;
      align-items: center;
      justify-content: center;
      min-width: var(--sb-height-tap-min);
      max-width: 100%;
      min-height: var(--sb-height-tap-min);
      padding: 0 var(--sb-space-3);
      background: none;
      border: 0;
      border-radius: var(--sb-radius-inner);
      color: var(--sb-text-secondary);
      font-weight: var(--sb-font-weight-strong);
      overflow-wrap: anywhere;
    }
    .tabs > [aria-selected="true"] {
      background: var(--sb-surface-selected);
      color: var(--sb-text-primary);
    }
    .tabs .sb-icon {
      --sb-icon-size: var(--sb-icon-size-small);
      margin-left: var(--sb-space-1);
      color: var(--sb-attention);
    }
    .tiles {
      display: grid;
      grid-template-columns: repeat(var(--tiles, 3), minmax(0, 1fr));
      grid-gap: var(--sb-space-2);
    }
    .tiles > * {
      display: grid;
    }
    section:not(:first-child) > h2 {
      margin-top: var(--sb-space-1);
    }
  `,
];
