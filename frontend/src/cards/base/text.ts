// Text from the house (contract 1.3, section 9). A name is hostile input (threats T07 and T08):
// it is cleaned, shown as a text binding only, and in an element of its own with an isolated
// direction, so it cannot reorder the words around it. A state is never part of a name: a lamp
// called "All doors locked" must not read as a status.
import { css, html, type TemplateResult } from "lit";
import { cleanName } from "../../home/text.ts";

/**
 * The name element. `name` is anything: a text is cleaned (`cleanName`), and what is not a text,
 * or has nothing left, becomes `fallback`, which is a word of ours.
 */
export function renderName(name: unknown, fallback: string): TemplateResult {
  return html`<span class="sb-name" dir="auto">${cleanName(name) ?? fallback}</span>`;
}

/** The look of the name element. Long words wrap and never push the layout open. */
export const nameStyles = css`
  .sb-name {
    unicode-bidi: isolate;
    min-width: 0;
    overflow-wrap: break-word;
    word-break: break-word;
  }
`;
