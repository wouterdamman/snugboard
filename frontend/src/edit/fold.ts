// A part of a screen that opens and closes: its title and what was chosen always show.
import { css, html, nothing, type TemplateResult } from "lit";

export interface Fold {
  readonly key: string;
  readonly title: string;
  readonly count: string;
  readonly body: () => TemplateResult;
  /** The keys of the parts that are open. */
  readonly open: ReadonlySet<string>;
  readonly turn: (open: ReadonlySet<string>) => void;
}

export function renderFold({ key, title, count, body, open, turn }: Fold): TemplateResult {
  const isOpen = open.has(key);
  const press = () => {
    const next = new Set(open);
    if (!next.delete(key)) next.add(key);
    turn(next);
  };
  return html`<section class="fold" data-part=${key}>
    <h2><button
      type="button"
      class="part"
      aria-expanded=${isOpen ? "true" : "false"}
      @click=${press}
    ><span>${title}</span><span class="count">${count}</span></button></h2>
    ${isOpen ? html`<div class="inside">${body()}</div>` : nothing}
  </section>`;
}

export const foldStyles = css`
  .fold h2 {
    margin: 0;
    font-size: inherit;
    font-weight: inherit;
  }
  .fold {
    margin: 0 0 var(--sb-space-3);
    background: var(--sb-surface-card);
    border: var(--sb-line-hairline) solid var(--sb-line);
    border-radius: var(--sb-radius-card);
  }
  .part {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    width: 100%;
    min-height: var(--sb-height-row);
    padding: var(--sb-space-3) var(--sb-space-4);
    background: none;
    color: var(--sb-text-primary);
    border: 0;
    border-radius: var(--sb-radius-card);
    font: inherit;
    font-size: var(--sb-font-size-row-title);
    font-weight: var(--sb-font-weight-strong);
    text-align: start;
    cursor: pointer;
  }
  .part > span {
    min-width: 0;
    overflow-wrap: anywhere;
  }
  /* An arrow that turns: the word next to it says what is chosen, also when the part is closed. */
  .part::after {
    content: "";
    flex: none;
    width: var(--sb-space-2);
    height: var(--sb-space-2);
    margin: 0 var(--sb-space-1);
    border: solid var(--sb-text-secondary);
    border-width: 0 var(--sb-line-strong) var(--sb-line-strong) 0;
    transform: rotate(45deg);
  }
  .part[aria-expanded="true"]::after {
    transform: rotate(-135deg);
  }
  .count {
    flex: 1 1 auto;
    margin: 0 var(--sb-space-3);
    color: var(--sb-text-secondary);
    font-size: var(--sb-font-size-body);
    font-weight: var(--sb-font-weight-regular);
    text-align: end;
  }
  .inside {
    padding: 0 var(--sb-space-4) var(--sb-space-4);
  }
`;
