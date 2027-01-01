// The heading of a question: of the setup (contract 2.2), and of who leaves with a change.
import { css } from "lit";

export const stepStyles = css`
  #step {
    margin: var(--sb-space-2) 0 var(--sb-space-3);
    font-size: var(--sb-font-size-page-title);
    font-weight: var(--sb-font-weight-light);
    line-height: 1.2;
    overflow-wrap: anywhere;
  }
  [hidden] {
    display: none !important;
  }
`;
