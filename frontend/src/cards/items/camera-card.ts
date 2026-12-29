// The camera card (1.5): a still picture, never a live view. The picture address of Home Assistant
// (`/api/camera_proxy/<id>?token=...`) holds a token that changes every five minutes. The card
// keeps the address it loaded and the time it was loaded. A changed token alone does not load
// the picture again; a tap on "New picture" uses the newest address. The picture goes through
// `localUrl` only, only with live data, with `referrerpolicy="no-referrer"`. The address is never
// logged, never shown and never part of an event or a message. When the picture does not load:
// the icon and a word.
import { css, html, nothing, type PropertyValues, type TemplateResult } from "lit";
import { meaning } from "../../data/meaning.ts";
import type { Item } from "../../data/types.ts";
import { languageOf, messagesFor } from "../../i18n/index.ts";
import { icon } from "../../icons/icons.ts";
import { cardStyles } from "../base/card-styles.ts";
import { renderButtonRow } from "../base/controls.ts";
import { type Face, ItemCard } from "../base/item-card.ts";
import { localUrl } from "../base/url.ts";

/** The address of the item's picture, checked, or null. */
export function pictureOf(item: Item): string | null {
  return localUrl(item.entity.state?.attributes.get("entity_picture"));
}

/** The part before the query: the same camera has the same path, whatever the token is. */
export function pathOf(address: string): string {
  const question = address.indexOf("?");
  return question < 0 ? address : address.slice(0, question);
}

/** The time of day in the language of the page. An en dash when it is not a time. */
export function formatClock(language: string, ms: number): string {
  if (!Number.isFinite(ms)) return "\u2013";
  try {
    return new Intl.DateTimeFormat(languageOf(language), {
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(ms));
  } catch {
    return "\u2013";
  }
}

export class CameraCard extends ItemCard {
  static override properties = {
    ...ItemCard.properties,
    shown: { state: true },
    loadedAt: { state: true },
    failed: { state: true },
  };
  /** The address that is on the page now: not the newest one, but the one that was loaded. */
  declare shown: string | null;
  /** The time the picture arrived, from the clock of the source. */
  declare loadedAt: number | null;
  declare failed: boolean;
  private reloads = 0;

  static override styles = [
    ...cardStyles,
    css`
      .picture {
        min-height: var(--sb-height-tile-phone);
        border-radius: var(--sb-radius-inner);
        background: var(--sb-track);
        overflow: hidden;
      }
      .picture img {
        display: block;
        width: 100%;
        height: auto;
      }
      .nopicture {
        display: flex;
        align-items: center;
        justify-content: center;
        min-height: var(--sb-height-tile-phone);
        padding: var(--sb-space-3);
        color: var(--sb-text-secondary);
        font-size: var(--sb-font-size-body);
        text-align: center;
      }
      .nopicture .sb-icon {
        --sb-icon-size: var(--sb-icon-size-large);
        margin-right: var(--sb-space-2);
        flex: none;
      }
      .still {
        margin: var(--sb-space-2) 0 0;
        color: var(--sb-text-secondary);
        font-size: var(--sb-font-size-meta);
        overflow-wrap: break-word;
      }
    `,
  ];

  constructor() {
    super();
    this.shown = null;
    this.loadedAt = null;
    this.failed = false;
  }

  protected override face(item: Item): Face {
    const t = messagesFor(this.language).cards.camera;
    const state = meaning(item) as keyof typeof t.states;
    return {
      icon: "camera",
      word: t.states[state],
      tone: state === "idle" ? "idle" : "active",
    };
  }

  /**
   * The address in use follows the camera, not the token: it is taken when there is none, or the
   * path is another, and dropped when the data is not live. Never because the token changed.
   */
  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    const item = this.currentItem();
    const latest = item === undefined || !this.canAct() ? null : pictureOf(item);
    if (latest === null) {
      this.reset();
    } else if (this.shown === null || pathOf(this.shown) !== pathOf(latest)) {
      this.reset();
      this.shown = latest;
    }
  }

  private reset(): void {
    if (this.shown !== null) this.shown = null;
    if (this.loadedAt !== null) this.loadedAt = null;
    if (this.failed) this.failed = false;
  }

  /** The newest address; with the same one as before, a counter so that the browser asks again. */
  private newest(): string | null {
    const item = this.currentItem();
    const latest = item === undefined ? null : pictureOf(item);
    if (latest === null) return null;
    if (latest !== this.shown) return latest;
    this.reloads += 1;
    const joined = `${latest}${latest.includes("?") ? "&" : "?"}r=${this.reloads}`;
    return localUrl(joined) ?? latest;
  }

  private refresh(): void {
    const next = this.newest();
    if (next === null) return;
    this.failed = false;
    this.loadedAt = null;
    this.shown = next;
  }

  protected override controls(item: Item, usable: boolean): TemplateResult | typeof nothing {
    const t = messagesFor(this.language).cards.camera;
    // Not live: no picture at all, the notice of the card says why.
    if (this.currentNotice() !== null) return nothing;
    if (this.shown === null || pictureOf(item) === null) return this.renderMissing(t.noPicture);
    const shown = this.shown;
    return html`
      ${
        this.failed
          ? this.renderMissing(t.noPicture)
          : html`<div class="picture"><img src=${localUrl(shown) ?? nothing} alt="" referrerpolicy="no-referrer" @load=${() => {
              this.loadedAt = this.now();
            }} @error=${() => {
              this.failed = true;
            }} /></div>`
      }
      <p class="still">
        ${t.stillPicture}${this.loadedAt === null ? nothing : html`<span> \u00b7 ${t.loadedAt(formatClock(this.language, this.loadedAt))}</span>`}
      </p>
      ${renderButtonRow([
        {
          label: t.newPicture,
          icon: "camera",
          disabled: !usable,
          onPress: () => this.refresh(),
        },
      ])}
    `;
  }

  private renderMissing(word: string): TemplateResult {
    return html`<div class="nopicture">${icon("camera-off")}<span>${word}</span></div>`;
  }
}

if (!customElements.get("snugboard-camera-card")) {
  customElements.define("snugboard-camera-card", CameraCard);
}
