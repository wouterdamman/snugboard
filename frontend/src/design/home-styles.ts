// The sizes of Home that are no step of a scale: the greeting as its title, and the rooms on a phone. In the
// first load. What only a home with modules needs is in design/arrange-styles.ts.
import { css } from "lit";

export const helloStyles = css`
  .hello > .page-title {
    font-size: calc(30px * var(--sb-scale, 1));
    font-weight: var(--sb-font-weight-strong);
  }
  .hello > .round + * {
    margin-left: var(--sb-space-2);
  }
  /* A phone with the button of the menu too, or with large text: no word may break. */
  .hello.tight > .page-title {
    font-size: var(--sb-font-size-number-small);
  }
  .hello.stack {
    flex-wrap: wrap;
  }
  .hello.stack > .page-title {
    order: 1;
    flex-basis: 100%;
    margin: var(--sb-space-2) 0 0;
    font-size: calc(11px + 15.5px * var(--sb-scale, 1));
  }
  @media (max-width: 359px) {
    .hello > .page-title {
      font-size: var(--sb-font-size-number-small);
    }
    .hello.tight > .page-title {
      font-size: calc(18px * var(--sb-scale, 1));
    }
    .hello.stack > .page-title {
      font-size: calc(9px + 12.5px * var(--sb-scale, 1));
    }
  }
  .hello.stack > .pencil {
    margin-left: auto;
  }
`;

/** The sides of every page (layout/frame.ts): on the smallest phones the words need the room. */
export const smallPhoneSides = css`
  @media (max-width: 359px) {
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
