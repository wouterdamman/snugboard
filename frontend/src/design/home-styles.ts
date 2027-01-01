// The sizes of Home that are no step of a scale: the rooms on a phone. In the first load. What only a home with
// modules needs is in design/home-form-styles.ts.
import { css } from "lit";

/** The sides of every page (layout/frame.ts): on the smallest phones the words need the room. */
export const smallPhoneSides = css`
  @media (max-width: 374px) {
    .header,
    .page {
      padding-left: var(--sb-space-4);
      padding-right: var(--sb-space-4);
    }
  }
`;

export const phoneStyles = css`
  /* Rooms on a phone: two beside each other, each floor on rows of its own. */
  .floors.phone {
    --sb-grid-min: 100%;
    --sb-grid-gap: var(--sb-space-2);
  }
  .phone .two {
    --sb-grid-min: calc(150px * var(--sb-scale, 1));
  }
`;
