// The looks of a tablet at rest (docs/contracts/3.3e-rest.md). Always black, whatever background a person chose: it
// is a dark screen with a clock. A unit test measures the contrast of these colours.
import { css } from "lit";

const scale = css`var(--sb-scale, 1)`;

/**
 * Another place every minute, along a fixed row, at most 12 px from the middle. At night also a little smaller, by
 * turns. Written out: a template may not put numbers in a style.
 */
export const PLACES = 8;

export const restStyles = css`
  :host {
    display: contents;
  }
  dialog {
    --ground: #000000;
    --text: #f5f5f5;
    --soft: #a3a3a3;
    --attention: #ff8a1f;
    --line: #333333;
    /* At night, and only for letters of at least 24 px. */
    --night: #a33939;
    /* An alarm fills the whole screen. */
    --alarm: #c62828;
    --on-alarm: #ffffff;
    position: fixed;
    top: 0;
    left: 0;
    box-sizing: border-box;
    width: 100%;
    max-width: none;
    height: 100%;
    max-height: none;
    margin: 0;
    padding: 0;
    overflow: auto;
    background: var(--ground);
    color: var(--text);
    border: 0;
  }
  dialog::backdrop {
    background: transparent;
  }
  /* It was tapped. For a moment it still catches what comes after that tap. */
  dialog[data-leaves] {
    opacity: 0;
  }
  /* What is seen, and over it one button without words of its own: every place is the same tap. */
  .all {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    box-sizing: border-box;
    width: 100%;
    min-height: 100%;
    padding: 24px;
    font-size: calc(18px * ${scale});
    text-align: center;
  }
  button {
    position: absolute;
    top: 0;
    left: 0;
    width: 100%;
    height: 100%;
    margin: 0;
    padding: 0;
    background: none;
    border: 0;
    color: inherit;
    /* No ring: the whole screen is this one button, and every key uses it. A ring would burn in on a wall. */
    outline: 0;
    cursor: default;
    touch-action: manipulation;
    -webkit-tap-highlight-color: transparent; /* floor-ok: only takes a flash away */
    -webkit-user-select: none;
    user-select: none; /* floor-ok: the line before is for Safari */
  }
  .block {
    display: block;
    max-width: 100%;
    transform: translate(var(--x, 0), var(--y, 0)) scale(var(--less, 1));
  }
  [data-place="1"] {
    --x: 8px;
    --y: -4px;
  }
  [data-place="2"] {
    --x: 12px;
    --y: 6px;
  }
  [data-place="3"] {
    --x: 4px;
    --y: 12px;
  }
  [data-place="4"] {
    --x: -6px;
    --y: 8px;
  }
  [data-place="5"] {
    --x: -12px;
    --y: 0px;
  }
  [data-place="6"] {
    --x: -8px;
    --y: -10px;
  }
  [data-place="7"] {
    --x: 2px;
    --y: -12px;
  }
  [data-face="night"] [data-place]:not([data-place="0"]):not([data-place="2"]):not([data-place="4"]):not([data-place="6"]) {
    --less: 0.96;
  }
  .clock {
    font-size: 96px;
    font-weight: 200;
    letter-spacing: -0.05em;
    line-height: 1;
    font-variant-numeric: tabular-nums;
  }
  .date {
    margin-top: 14px;
    font-size: calc(22px * ${scale});
    font-weight: 300;
  }
  .date,
  .soft {
    color: var(--soft);
  }
  .soft {
    margin-top: 12px;
  }
  .soft .sb-icon {
    --sb-icon-size: 1.2em;
    margin-right: 6px;
    vertical-align: -0.25em;
  }
  .rows {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    margin: 32px -6px 0;
  }
  .row {
    display: flex;
    align-items: center;
    box-sizing: border-box;
    max-width: calc(100% - 12px);
    margin: 12px 6px 0;
    padding: 12px 18px;
    border: 1px solid var(--line);
    border-radius: 16px;
    font-size: calc(17px * ${scale});
    text-align: start;
    overflow-wrap: anywhere;
  }
  .row > .sb-icon {
    --sb-icon-size: 24px;
    margin-right: 10px;
  }
  .row > span {
    min-width: 0;
  }
  .warns {
    border-color: var(--attention);
    color: var(--attention);
    font-weight: 600;
  }
  [data-face="night"] {
    color: var(--night);
  }
  [data-face="night"] .clock {
    font-weight: 400;
  }
  [data-face="night"] .row {
    border-color: transparent;
    color: inherit;
    font-size: calc(24px * ${scale});
    font-weight: 400;
  }
  [data-face="alarm"] {
    background: var(--alarm);
    color: var(--on-alarm);
  }
  [data-face="alarm"] .big {
    --sb-icon-size: 96px;
  }
  .alarm {
    margin-top: 20px;
    font-size: calc(20px * ${scale});
    overflow-wrap: anywhere;
  }
  .alarm strong {
    display: block;
    font-size: calc(34px * ${scale});
    font-weight: 600;
    line-height: 1.15;
  }
  .old {
    margin-top: 28px;
  }
  @media (min-width: 480px) {
    .clock {
      font-size: 20vw;
    }
  }
  @media (min-width: 1150px) {
    .clock {
      font-size: 230px;
    }
    .date {
      font-size: calc(30px * ${scale});
    }
    .all {
      font-size: calc(21px * ${scale});
    }
    .alarm {
      font-size: calc(26px * ${scale});
    }
    .alarm strong {
      font-size: calc(52px * ${scale});
    }
    [data-face="alarm"] .big {
      --sb-icon-size: 140px;
    }
  }
  /* A low screen, such as a phone on its side. */
  @media (max-height: 560px) {
    .clock {
      font-size: 96px;
    }
    .rows {
      margin-top: 8px;
    }
    [data-face="alarm"] .big {
      --sb-icon-size: 56px;
    }
  }
`;
