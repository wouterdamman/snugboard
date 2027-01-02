// The sizes of the Energy page (docs/contracts/3.3d-energy.md, section 3) that are no step of a scale: the large numbers,
// the bar of the sun and the graph. They grow with the text.
import { css } from "lit";

const scale = css`var(--sb-scale, 1)`;

/** Two columns where both fit, also with large text, and otherwise everything under each other. */
export const energyStyles = css`
  .page {
    --big: calc(28px * ${scale});
    --bar: 12px;
    --side: 0px;
    display: flex;
    flex-wrap: wrap;
    /* The space beside a column and above its first heading is there once too often. */
    margin: calc(var(--sb-space-1) - var(--sb-space-5)) calc(var(--side) * -1) 0 0;
  }
  .page > .left {
    flex: 1.35 1 calc(380px * ${scale});
  }
  .page > .right {
    flex: 1 1 calc(300px * ${scale});
  }
  .page.few > div {
    flex: 1 1 calc(300px * ${scale});
  }
  .three {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(calc(86px * ${scale}), 1fr));
    grid-gap: 8px 12px;
  }
  .key i {
    width: 10px;
    height: 10px;
    border-radius: 3px;
  }
  @media (min-width: 700px) {
    .page {
      --side: var(--sb-space-7);
    }
  }
  @media (min-width: 1200px) {
    .page {
      --big: calc(42px * ${scale});
    }
  }
  /* As many devices as fit without scrolling beside a battery and a charger. The rest shows on a higher screen. */
  @media (min-width: 1200px) and (max-height: 860px) {
    .rows > li:nth-child(n + 5) {
      display: none;
    }
  }
  @media (min-width: 1200px) and (max-height: 780px) {
    .rows > li:nth-child(n + 4) {
      display: none;
    }
  }
`;

export const chartStyles = css`
  .times {
    height: 1.4em;
  }
  .plot {
    height: calc(140px * ${scale});
  }
  .plot path {
    stroke-width: 2px;
  }
  .plot .guide {
    stroke-width: 1px;
  }
  /* An Android tablet keeps 48 px of its screen for itself. */
  @media (min-width: 1200px) and (max-height: 780px) {
    .plot {
      height: calc(110px * ${scale});
    }
  }
  /* On a high screen the graph takes the room that is left, up to where it would be no better to read. */
  @media (min-width: 700px) and (min-height: 900px) {
    .plot {
      height: calc(300px * ${scale});
    }
  }
  @media (min-width: 1200px) and (min-height: 900px) {
    .plot {
      height: calc(200px * ${scale} + 100vh - 900px);
    }
  }
  @media (min-width: 1200px) and (min-height: 1160px) {
    .plot {
      height: calc(200px * ${scale} + 260px);
    }
  }
`;
