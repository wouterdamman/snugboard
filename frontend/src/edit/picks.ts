// The two forms of a choice in the gear menu and the setup (design guide, "Choices"): a grid of equal
// pictures, and rows with a round mark or a switch. The real input lies over its face (choice-styles.ts).
// What is chosen always has a sign of its own besides its colour.
import { css, html, nothing, type TemplateResult } from "lit";

export interface Option {
  readonly value: string;
  readonly word: string;
  /** What it looks like, above the word. Only in a grid. */
  readonly picture?: TemplateResult;
  /** The word is in this language. */
  readonly lang?: string;
}

/** Equal pictures next to each other. `least`: how wide one is at least, in letters. */
export function renderGrid(
  name: string,
  options: readonly Option[],
  now: string,
  pick: (value: string) => void,
): TemplateResult {
  return html`<div class="grid ${name}">${options.map(
    ({ value, word, picture }) => html`<label data-value=${value}>
      <input type="radio" name=${name} .checked=${value === now} @change=${() => pick(value)}>
      <span class="face">${picture}<span class="word">${word}</span></span>
    </label>`,
  )}</div>`;
}

/** One of several, as rows. */
export function renderRows(
  name: string,
  options: readonly Option[],
  now: string,
  pick: (value: string) => void,
): TemplateResult {
  return html`<div class="rows">${options.map(
    ({ value, word, lang }) => html`<label data-value=${value} lang=${lang ?? nothing}>
      <input type="radio" name=${name} .checked=${value === now} @change=${() => pick(value)}>
      <span class="face"><span class="word">${word}</span><span class="ring"></span></span>
    </label>`,
  )}</div>`;
}

/** Something that is on or off. The explanation is not a part of its name. */
export function renderSwitch(
  id: string,
  word: string,
  note: string,
  on: boolean,
  turn: (on: boolean) => void,
): TemplateResult {
  return html`<label data-value=${id}>
    <input
      type="checkbox"
      role="switch"
      name=${id}
      aria-labelledby=${`${id}-word`}
      aria-describedby=${note === "" ? nothing : `${id}-note`}
      .checked=${on}
      @change=${(event: Event) => turn((event.target as HTMLInputElement).checked)}
    >
    <span class="face"><span class="word" dir="auto"><span id=${`${id}-word`}>${word}</span>${
      note === "" ? nothing : html`<span class="note" id=${`${id}-note`}>${note}</span>`
    }</span><span class="switch"></span></span>
  </label>`;
}

export const pickStyles = css`
  .grid {
    display: grid;
    /* As many as fit, all equally wide. In letters, so that larger text gets fewer next to each other. */
    grid-template-columns: repeat(
      auto-fit,
      minmax(calc(var(--sb-font-size-meta) * 5.1), 1fr)
    );
    grid-gap: var(--sb-space-2);
  }
  .grid.theme,
  .grid.scheme {
    grid-template-columns: repeat(
      auto-fit,
      minmax(calc(var(--sb-font-size-meta) * 7.2), 1fr)
    );
  }
  /* So many as look.ts counted, so that no word breaks and no picture is alone on a line. */
  .grid.font,
  .grid.text_scale {
    grid-template-columns: repeat(var(--columns, 3), minmax(0, 1fr));
  }
  .grid > label {
    position: relative;
    display: grid;
  }
  .grid .face {
    position: relative;
    flex-direction: column;
    /* The pictures of a row stand level, also when one word needs two lines. */
    justify-content: flex-start;
    min-width: 0;
    min-height: var(--sb-height-row-large);
    /* The line at the top is the place of the tick: it never stands beside or over the picture. */
    padding: calc(var(--sb-space-6) + var(--sb-space-1)) var(--sb-space-1) var(--sb-space-2);
    font-size: var(--sb-font-size-meta);
    text-align: center;
  }
  .grid .word {
    max-width: 100%;
    overflow-wrap: anywhere;
  }
  .font .word,
  .text_scale .word {
    overflow-wrap: normal;
  }
  .grid input:checked + .face {
    background: var(--sb-accent-soft);
    border-color: var(--sb-accent);
  }
  /* The sign of what is chosen: a tick in a circle, in the corner. */
  .grid input:checked + .face::after {
    content: "";
    position: absolute;
    top: var(--sb-space-1);
    right: var(--sb-space-1);
    width: var(--sb-space-5);
    height: var(--sb-space-5);
    background: var(--sb-accent);
    border-radius: var(--sb-radius-round);
  }
  .grid input:checked + .face::before {
    position: absolute;
    z-index: 1;
    top: var(--sb-space-2);
    right: calc(var(--sb-space-1) + var(--sb-space-5) / 2 - var(--sb-space-1) * 0.75);
    width: calc(var(--sb-space-1) * 1.5);
    height: calc(var(--sb-space-1) * 2.5);
    margin: 0;
    border-color: var(--sb-on-accent);
  }
  .letters {
    display: flex;
    align-items: center;
    min-height: var(--sb-space-7);
    margin-bottom: var(--sb-space-1);
    font-size: var(--sb-font-size-number-small);
    line-height: 1;
  }
  /* The size of the page is in the token already, so it is taken out again. */
  .text_scale .letters {
    font-size: calc(var(--sb-font-size-row-title) * var(--times, 1) / var(--sb-scale, 1));
  }
  /* A small picture of a background: the page, a tile that is on and one that is off. */
  .mini {
    display: flex;
    width: 100%;
    max-width: calc(var(--sb-height-tap-min) * 1.5);
    height: var(--sb-height-tap-min);
    margin-bottom: var(--sb-space-2);
    overflow: hidden;
    border: var(--sb-line-hairline) solid var(--sb-text-muted);
    border-radius: var(--sb-radius-inner);
  }
  .paper {
    flex: 1 1 0;
    display: flex;
    padding: var(--sb-space-2) var(--sb-space-1);
    background: var(--sb-surface-page);
  }
  .paper > i {
    flex: 1 1 0;
    margin: 0 calc(var(--sb-space-1) / 2);
    background: var(--sb-surface-card);
    border: var(--sb-line-hairline) solid var(--sb-line);
    border-radius: var(--sb-space-1);
  }
  .paper > i:first-child {
    border: var(--sb-line-strong) solid var(--sb-accent);
  }
  .rows {
    background: var(--sb-surface-card);
    border: var(--sb-line-hairline) solid var(--sb-line);
    border-radius: var(--sb-radius-card);
  }
  .rows > label {
    position: relative;
    display: block;
  }
  .rows > label + label {
    border-top: var(--sb-line-hairline) solid var(--sb-line);
  }
  .rows .face {
    padding: var(--sb-space-2) var(--sb-space-4);
    background: none;
    border: 0;
    border-radius: var(--sb-radius-card);
  }
  .rows input:checked + .face::before {
    content: none;
  }
  .rows .word {
    flex: 1 1 0;
    min-width: 0;
    margin-right: var(--sb-space-4);
    overflow-wrap: anywhere;
  }
  .note {
    display: block;
    color: var(--sb-text-secondary);
    font-size: var(--sb-font-size-meta);
  }
  .ring {
    flex: none;
    width: var(--sb-space-6);
    height: var(--sb-space-6);
    border: var(--sb-line-strong) solid var(--sb-text-secondary);
    border-radius: var(--sb-radius-round);
  }
  input:checked + .face > .ring {
    border: calc(var(--sb-space-2) - var(--sb-line-hairline)) solid var(--sb-accent);
  }
  /* The input lies over its face, and some parts of a face have a place of their own. */
  .grid input,
  .rows input {
    z-index: 2;
  }
  input:disabled {
    cursor: default;
  }
`;
