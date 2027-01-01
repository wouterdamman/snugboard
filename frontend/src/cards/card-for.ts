// From an item to the right card, in one table (contract 1.4 to 1.7, section 1). The table says
// which element shows which kind, with the domain where it matters: a garage door that is a cover
// is operated by the entry card, one that is a binary sensor is only shown by the contact card.
// The cards that nearly every page shows are imported here. The others are in parts
// (card-parts.ts) that are fetched when a page shows such a thing: until then a card waits.
import { css, html, LitElement, nothing, type PropertyValues, type TemplateResult } from "lit";
import { modelOf } from "../data/cache.ts";
import { canDim } from "../data/features.ts";
import { domainKey, type ItemKind } from "../data/kinds.ts";
import type { Item } from "../data/types.ts";
import type { HomeSnapshot, HomeSource } from "../home/types.ts";
import { firstMessagesFor } from "../i18n/first.ts";
import type { DeliberateDialog } from "./base/deliberate-dialog.ts";
import type { CardForm } from "./base/item-card.ts";
import { noticeStyles, renderNotice } from "./base/notice.ts";
import { nameStyles, renderName } from "./base/text.ts";
import { COVER_ENTRIES, needCardParts, onCardParts, partOf } from "./card-parts.ts";
import "./items/battery-card.ts";
import "./items/contact-card.ts";
import "./items/detector-card.ts";
import "./items/motion-card.ts";
import "./items/reading-card.ts";
import "./items/switch-card.ts";

export type CardTag =
  | "snugboard-alarm-card"
  | "snugboard-battery-card"
  | "snugboard-camera-card"
  | "snugboard-climate-card"
  | "snugboard-contact-card"
  | "snugboard-control-card"
  | "snugboard-cover-card"
  | "snugboard-detector-card"
  | "snugboard-entry-card"
  | "snugboard-fallback-card"
  | "snugboard-fan-card"
  | "snugboard-group-card"
  | "snugboard-lamp-card"
  | "snugboard-lock-card"
  | "snugboard-media-card"
  | "snugboard-motion-card"
  | "snugboard-reading-card"
  | "snugboard-speaker-card"
  | "snugboard-switch-card"
  | "snugboard-vacuum-card";

/** One card per kind. A kind that a domain changes is handled below. */
const BY_KIND: Readonly<Record<ItemKind, CardTag>> = {
  light: "snugboard-lamp-card",
  light_group: "snugboard-lamp-card",
  switch: "snugboard-switch-card",
  cover: "snugboard-cover-card",
  garage_door: "snugboard-entry-card",
  gate: "snugboard-entry-card",
  door: "snugboard-contact-card",
  window: "snugboard-contact-card",
  motion: "snugboard-motion-card",
  temperature: "snugboard-reading-card",
  humidity: "snugboard-reading-card",
  climate: "snugboard-climate-card",
  media: "snugboard-media-card",
  camera: "snugboard-camera-card",
  lock: "snugboard-lock-card",
  alarm_panel: "snugboard-alarm-card",
  fan: "snugboard-fan-card",
  vacuum: "snugboard-vacuum-card",
  battery: "snugboard-battery-card",
  smoke: "snugboard-detector-card",
  co: "snugboard-detector-card",
  gas: "snugboard-detector-card",
  heat: "snugboard-detector-card",
  water_leak: "snugboard-detector-card",
  valve: "snugboard-fallback-card",
  siren: "snugboard-fallback-card",
  control: "snugboard-control-card",
  other: "snugboard-fallback-card",
};

/** The element for an item. Pure: it only reads the kind and the domain of the entity. */
export function cardTagFor(item: Pick<Item, "kind" | "entity">): CardTag {
  if (COVER_ENTRIES.includes(item.kind)) {
    return domainKey(item.entity) === "cover" ? "snugboard-entry-card" : "snugboard-contact-card";
  }
  return BY_KIND[item.kind] ?? "snugboard-fallback-card";
}

const ROW_TAGS: ReadonlySet<CardTag> = new Set<CardTag>([
  "snugboard-battery-card",
  "snugboard-contact-card",
  "snugboard-control-card",
  "snugboard-detector-card",
  "snugboard-fallback-card",
  "snugboard-motion-card",
  "snugboard-reading-card",
  "snugboard-switch-card",
]);

/** What only tells something, or only switches, is one line of a list. The rest is a card. */
export function isRow(item: Item): boolean {
  const tag = cardTagFor(item);
  return ROW_TAGS.has(tag) || (tag === "snugboard-lamp-card" && !canDim(item));
}

/** What every card gets from the page. */
export interface CardContext {
  readonly home: HomeSnapshot | undefined;
  readonly source: HomeSource | undefined;
  readonly dialog: Pick<DeliberateDialog, "open"> | null;
  readonly language: string;
  readonly now: () => number | null;
}

/**
 * `<snugboard-card>` makes the element of the table for one item and gives it what the page has.
 * The tag comes from our own table, never from data. Without it a page would need one template
 * per card.
 */
export class SnugboardCard extends LitElement {
  static override properties = {
    itemId: { attribute: "item-id" },
    tag: {},
    form: { reflect: true },
    home: { attribute: false },
    source: { attribute: false },
    dialog: { attribute: false },
    language: {},
    now: { attribute: false },
  };

  declare itemId: string;
  declare tag: CardTag;
  declare form: CardForm;
  declare home: HomeSnapshot | undefined;
  declare source: HomeSource | undefined;
  declare dialog: Pick<DeliberateDialog, "open"> | null;
  declare language: string;
  declare now: () => number | null;

  static override styles = [
    noticeStyles,
    nameStyles,
    css`
      /* Cards in one row are equally high, whatever stands in them. */
      :host {
        display: grid;
        grid-template-columns: minmax(0, 1fr);
      }
      :host([form="row"]) .wait {
        min-height: var(--sb-height-row);
        padding: var(--sb-space-3) var(--sb-space-4);
        background: none;
        border: 0;
      }
      .wait {
        min-height: var(--sb-height-tile-tablet);
        padding: var(--sb-space-4);
        background: var(--sb-surface-card);
        border: var(--sb-line-hairline) solid var(--sb-line);
        border-radius: var(--sb-radius-card);
        color: var(--sb-text-secondary);
        font-size: var(--sb-font-size-body);
      }
    `,
  ];

  /** The card itself, once its file is here. */
  private card: (HTMLElement & Record<string, unknown>) | null = null;
  private stop: (() => void) | null = null;

  constructor() {
    super();
    this.itemId = "";
    this.tag = "snugboard-fallback-card";
    this.dialog = null;
    this.form = "card";
    this.language = "en";
    this.now = () => this.source?.serverNow() ?? null;
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.stop?.();
    this.stop = null;
  }

  private get here(): boolean {
    return customElements.get(this.tag) !== undefined;
  }

  private item(): Item | undefined {
    return this.home === undefined ? undefined : modelOf(this.home).items.get(this.itemId);
  }

  /** Asks for the file of the card, once: "Try again" of the page asks again. */
  private askForFile(): void {
    if (this.stop !== null || !this.isConnected) return;
    this.stop = onCardParts(() => {
      if (this.here) this.requestUpdate();
    });
    const item = this.item();
    const part = item === undefined ? null : partOf(item);
    if (part !== null) needCardParts([part]);
  }

  protected override updated(_changed: PropertyValues): void {
    let card = this.card;
    if (card !== null && card.localName !== this.tag) {
      card.remove();
      card = this.card = null;
    }
    if (!this.here) {
      this.askForFile();
      return;
    }
    this.stop?.();
    this.stop = null;
    if (card === null) {
      card = document.createElement(this.tag) as HTMLElement & Record<string, unknown>;
      this.card = card;
      this.renderRoot.appendChild(card);
    }
    card.setAttribute("item-id", this.itemId);
    card.form = this.form;
    card.home = this.home;
    card.source = this.source;
    card.dialog = this.dialog;
    card.language = this.language;
    card.now = this.now;
  }

  /** Nothing of ours next to the card. Without its file: the name, and that it is not here yet. */
  protected override render(): TemplateResult | typeof nothing {
    if (this.here) return nothing;
    return html`<div class="wait" aria-busy="true">
      ${renderName(this.item()?.name ?? "", firstMessagesFor(this.language).tile.unnamed, "name")}
      ${renderNotice("loading", this.language)}
    </div>`;
  }
}

if (!customElements.get("snugboard-card")) {
  customElements.define("snugboard-card", SnugboardCard);
}

/** The card of one item. `item.id` and the tag come from the model and our table. */
export function renderCard(
  item: Item,
  context: CardContext,
  form: CardForm = "card",
  tag: CardTag = cardTagFor(item),
): TemplateResult {
  return html`<snugboard-card
    item-id=${item.id}
    form=${form}
    tag=${tag}
    .home=${context.home}
    .source=${context.source}
    .dialog=${context.dialog}
    language=${context.language}
    .now=${context.now}
  ></snugboard-card>`;
}

/** Kinds whose card has so many controls that it takes two grid columns where the grid has room. */
const WIDE_KINDS: ReadonlySet<ItemKind> = new Set<ItemKind>(["climate", "media"]);

/** The number of grid columns the card of this item wants: the owner of the grid sets `data-span`. */
export function spanOf(item: Pick<Item, "kind">): 1 | 2 {
  return WIDE_KINDS.has(item.kind) ? 2 : 1;
}
