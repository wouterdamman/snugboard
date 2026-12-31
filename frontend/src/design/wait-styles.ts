// The sizes of the room that Home keeps free for the modules on top of it (contract 3.2, section 7), in
// the size of the text: what modules/block.ts measures, with its margins. Change the two together: a test in
// the browser measures how far the rooms move. `.wait` has the kind of screen as a class.
import { css } from "lit";

export const waitStyles = css`
  /* A row of Now, and its heading. Large words take more lines on a phone. */
  .wait p {
    height: 49px;
    min-height: 1.73em;
    margin: 0;
    break-inside: avoid;
  }
  .wait.phone p {
    min-height: 2.8em;
  }
  .wait div {
    columns: 2 22em;
    column-gap: 0;
  }
  .wait .first {
    height: 3.87em;
  }
  .wait .cells {
    columns: 10.5em;
  }
  .wait .cells p {
    height: 5.07em;
  }
`;
