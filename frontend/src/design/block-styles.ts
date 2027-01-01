// The sizes of the modules on top of Home (modules/block.ts) that are no step of a scale. In the size of the
// text, so that they grow with it. design/arrange-styles.ts keeps room for the same.
import { css } from "lit";
import { cardGrid } from "./arrange-styles.ts";

export const blockStyles = css`
  ${cardGrid}
  :host {
    line-height: 1.35;
  }
  .line {
    min-height: 2.7em;
  }
  .line > .moment {
    flex: 1 1 10em;
  }
  .line > .clock {
    font-size: 2em;
    line-height: 1.1;
  }
  .left {
    margin-top: 22px;
  }
  .left > .clock {
    font-size: 5.6em;
    letter-spacing: -0.05em;
    line-height: 0.95;
    margin: 0 0 var(--sb-space-3) -0.04em;
  }
  .tile {
    min-height: 4.4em;
    padding: 11px 15px;
  }
  .phone .tile {
    padding: 11px var(--sb-space-2);
  }
  .card {
    min-height: 4.4em;
    padding: 11px 12px;
  }
  .sign {
    width: 36px;
    height: 36px;
    margin-right: 10px;
  }
  .row {
    min-height: 54px;
    padding: 8px 14px;
  }
  .rows {
    padding: 4px 0;
  }
  .rows > * + *::before {
    margin: 0 14px;
  }
`;
