// The width of the tiles on top of Home (modules/block.ts). design/wait-styles.ts keeps room for the same.
import { css } from "lit";

export const tileStyles = css`
  /* Room for a long word, in the size of the text: one tile on a line on a phone with large text. */
  .tiles > * {
    flex: 1 1 10em;
  }
`;
