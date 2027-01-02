// The widths at which the Media page changes its form (docs/contracts/3.3c-media.md, section 3).
import { css } from "lit";

/** The square cover of a large card that has the speakers beside it. */
export const coverSize = css`
  :host([large][data-wide]) .side {
    --cover: calc(var(--sb-height-row-large) * 2);
  }
  @media (min-width: 1200px) {
    :host([large][data-wide]) .side {
      --cover: calc(var(--sb-height-row-large) * 2.5);
    }
  }
`;

/** The cards of the page on a large screen. */
export const wideCards = css`
  /* Two groups or three small cards in a row; the small ones stand beside a group that is the only one. */
  @media (min-width: 1500px) {
    .cards {
      display: grid;
      grid-template-columns: repeat(6, minmax(0, 1fr));
      grid-auto-flow: dense;
      align-items: start;
    }
    .cards > * {
      grid-column: span 2;
      min-width: 0;
    }
    .cards > [large] {
      grid-column: span 3;
    }
    .one > [large] {
      grid-area: span 3 / span 4;
    }
  }
`;
