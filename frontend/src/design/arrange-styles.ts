// The sizes of Home (contract 3.2, section 3a and 7): the greeting as its title, the two columns of a wide
// screen, the rooms on a phone, and the room that is kept free for the modules. That room has the sizes of
// what modules/block.ts draws: change the two together. A test in the browser measures how far the rooms move.
import { css } from "lit";

/** The small cards of Now and the tiles, in the block and in the room that is kept for them. */
export const cardGrid = css`
  .pairs {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(calc(150px * var(--sb-scale, 1)), 1fr));
    grid-gap: var(--sb-space-2);
  }
  /* Two columns on a tablet too: a value is easier to find in a wide card than in four narrow ones. */
  .pairs.roomy {
    grid-template-columns: repeat(auto-fill, minmax(calc(300px * var(--sb-scale, 1)), 1fr));
  }
`;

export const arrangeStyles = css`
  ${cardGrid}
  :host {
    display: block;
  }
  snugboard-block {
    display: block;
    font-size: var(--sb-font-size-body);
  }
  .on-top {
    display: flex;
    flex-direction: column;
  }
  /* The date and the clock stand between the title and the line, but never above an alarm. */
  .on-top > snugboard-block {
    order: -1;
    margin-bottom: var(--sb-space-2);
  }
  .on-top[data-alarm] > snugboard-block {
    order: 1;
    margin: var(--sb-space-3) 0 0;
  }
  /* Two columns only while both fit with the size of the text. */
  .columns {
    display: flex;
    flex-wrap: wrap;
    margin-right: calc(var(--sb-space-7) * -1);
  }
  .columns > * {
    min-width: 0;
    margin-right: var(--sb-space-7);
  }
  .columns > .left {
    flex: 1 1 calc(290px * var(--sb-scale, 1));
  }
  .columns > .main {
    flex: 999 1 calc(500px * var(--sb-scale, 1));
  }
  .wait {
    visibility: hidden;
    line-height: 1.35;
  }
  .wait p {
    height: 49px;
    margin: 0;
    break-inside: avoid;
  }
  .wait .lines p {
    height: 52.5px;
    min-height: 1.73em;
  }
  .wait.phone .lines p {
    min-height: 2.8em;
  }
  .wait .lines {
    columns: 2 22em;
    column-gap: 0;
  }
  .wait .line {
    height: 2.7em;
  }
  .wait .cells {
    columns: 4 5.3em;
    column-gap: var(--sb-space-2);
    margin: var(--sb-space-4) 0 -8px;
  }
  .wait .cells p {
    height: calc(4.4em + 8px);
  }
  .wait .said {
    height: calc(1.35em + 8px);
  }
  .wait small {
    display: block;
    font-size: var(--sb-font-size-meta);
  }
  .wait .pairs p {
    height: auto;
    min-height: 4.4em;
    padding: 11px 12px 11px 58px;
  }
`;
