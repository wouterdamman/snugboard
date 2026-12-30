// The heading of one question of the setup (contract 2.2), the same in both files that have one.
import { css, html, type LitElement, type TemplateResult } from "lit";
import { editWords } from "../i18n/edit.ts";
import type { Editor } from "./editor.ts";

export function renderStep(editor: Editor, language: unknown, title: string): TemplateResult {
  const [place, total] = editor.place;
  return html`<h2 id="step" tabindex="-1"><span class="place">${editWords(language).step(place, total)}</span> ${title}</h2>`;
}

const told = new WeakMap<LitElement, string>();
/** A new question gets the focus, so that a screen reader says it. Once per question. */
export function focusStep(page: LitElement, step: string): void {
  if (told.get(page) === step) return;
  told.set(page, step);
  page.renderRoot.querySelector<HTMLElement>("#step")?.focus();
}

export const stepStyles = css`
  #step {
    margin: var(--sb-space-2) 0 var(--sb-space-3);
    font-size: var(--sb-font-size-page-title);
    font-weight: var(--sb-font-weight-light);
    overflow-wrap: anywhere;
  }
  .place {
    display: block;
    color: var(--sb-text-secondary);
    font-size: var(--sb-font-size-body);
    font-weight: var(--sb-font-weight-regular);
  }
`;
