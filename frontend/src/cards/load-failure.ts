// What a part of the page shows when a file of our own code does not arrive. "Try again" helps when
// the connection was away. After an upgrade the old file is gone for good, and some browsers
// remember a failed file until the page is opened again, so there is always "Reload the page" too.
// A file that arrived broken or never answered stays so until then: only the reload is offered (`retry` null).
import { css, html, nothing, type TemplateResult } from "lit";
import { firstMessagesFor } from "../i18n/first.ts";

/** `reload` can be replaced in a test. */
export function renderLoadFailure(
  language: string,
  retry: (() => void) | null,
  reload: () => void = () => location.reload(),
): TemplateResult {
  const t = firstMessagesFor(language).load;
  return html`<div class="load-failure" role="alert">
    <p>${t.failed}</p>
    ${retry === null ? nothing : html`<button type="button" @click=${retry}>${t.retry}</button>`}
    <button type="button" @click=${reload}>${t.reload}</button>
  </div>`;
}

export const loadFailureStyles = css`
  .load-failure p {
    margin: 0 0 var(--sb-space-2);
    color: var(--sb-text-primary);
    font-size: var(--sb-font-size-body);
  }
  .load-failure button {
    min-height: var(--sb-height-control);
    margin: 0 var(--sb-space-2) var(--sb-space-2) 0;
    padding: 0 var(--sb-space-4);
    background: var(--sb-surface-control);
    color: var(--sb-text-primary);
    border: var(--sb-line-hairline) solid var(--sb-line);
    border-radius: var(--sb-radius-control);
    font: inherit;
    font-size: var(--sb-font-size-body);
    cursor: pointer;
  }
`;
