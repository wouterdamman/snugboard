// A stand-in for the history pop-up of sub-phase 1.7: a native dialog with the title and a way to
// close it, and no data yet. It opens only after a tap, has no way to call a service, and 1.7
// replaces this whole file with the real one (same element, same `open`).
import { css, html, LitElement, nothing, type TemplateResult } from "lit";
import { modelOf } from "../../data/cache.ts";
import { baseStyles, focusStyles } from "../../design/styles.ts";
import type { HomeSnapshot, HomeSource } from "../../home/types.ts";
import { messagesFor } from "../../i18n/index.ts";
import { renderName } from "../base/text.ts";

export class HistoryDialog extends LitElement {
  static override properties = {
    home: { attribute: false },
    source: { attribute: false },
    language: {},
    now: { attribute: false },
    entityId: { state: true },
  };

  declare home: HomeSnapshot | undefined;
  declare source: HomeSource | undefined;
  declare language: string;
  declare now: () => number;
  declare entityId: string;
  private trigger: HTMLElement | null = null;

  static override styles = [
    baseStyles,
    focusStyles,
    css`
      dialog {
        max-width: 90%;
        padding: var(--sb-space-5);
        background: var(--sb-surface-sheet);
        color: var(--sb-text-primary);
        border: var(--sb-line-hairline) solid var(--sb-line);
        border-radius: var(--sb-radius-card);
      }
      dialog::backdrop {
        background: var(--sb-scrim);
      }
      button {
        min-height: var(--sb-height-tap-min);
        padding: 0 var(--sb-space-4);
        background: var(--sb-surface-control);
        color: var(--sb-text-primary);
        border: var(--sb-line-hairline) solid var(--sb-line);
        border-radius: var(--sb-radius-control);
        font: inherit;
      }
    `,
  ];

  constructor() {
    super();
    this.language = "en";
    this.now = () => Date.now();
    this.entityId = "";
  }

  /** Opens for one entity. The id is data: an id that is not in the house shows nothing. */
  open(entityId: string, trigger?: HTMLElement | null): void {
    if (this.home === undefined || !modelOf(this.home).items.has(entityId)) return;
    this.entityId = entityId;
    this.trigger = trigger ?? null;
    void this.updateComplete.then(() => {
      const dialog = this.renderRoot.querySelector("dialog");
      if (dialog && !dialog.open && typeof dialog.showModal === "function") dialog.showModal();
    });
  }

  private close(): void {
    this.renderRoot.querySelector("dialog")?.close();
    this.trigger?.focus();
  }

  protected override render(): TemplateResult | typeof nothing {
    // Nothing is drawn until the first open, so a closed page has no extra heading.
    if (this.entityId === "") return nothing;
    const item = this.home === undefined ? undefined : modelOf(this.home).items.get(this.entityId);
    const t = messagesFor(this.language).cards.history;
    return html`<dialog aria-label=${item === undefined ? t.loading : t.title(item.name)}>
      <h2>${item === undefined ? t.loading : renderName(item.name, t.loading)}</h2>
      <p>${t.noData}</p>
      <button type="button" @click=${() => this.close()}>${t.close}</button>
    </dialog>`;
  }
}

if (!customElements.get("snugboard-history-dialog")) {
  customElements.define("snugboard-history-dialog", HistoryDialog);
}
