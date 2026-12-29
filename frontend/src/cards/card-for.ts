// From an item to the right card, in one table (contract 1.4 to 1.7, section 1). The table says
// which element shows which kind, with the domain where it matters: a garage door that is a cover
// is operated by the entry card, one that is a binary sensor is only shown by the contact card.
// Every element is imported here for its side effect, so a card that is replaced by its own
// sub-phase never needs a change in this file or in the table's users.
import { css, html, LitElement, type PropertyValues, type TemplateResult } from "lit";
import type { ItemKind } from "../data/kinds.ts";
import type { Item } from "../data/types.ts";
import type { HomeSnapshot, HomeSource } from "../home/types.ts";
import type { DeliberateDialog } from "./base/deliberate-dialog.ts";
import "./items/alarm-card.ts";
import "./items/battery-card.ts";
import "./items/camera-card.ts";
import "./items/climate-card.ts";
import "./items/contact-card.ts";
import "./items/cover-card.ts";
import "./items/detector-card.ts";
import "./items/entry-card.ts";
import "./items/fallback-card.ts";
import "./items/fan-card.ts";
import "./items/lamp-card.ts";
import "./items/lock-card.ts";
import "./items/media-card.ts";
import "./items/motion-card.ts";
import "./items/reading-card.ts";
import "./items/switch-card.ts";
import "./items/vacuum-card.ts";

export type CardTag =
  | "snugboard-alarm-card"
  | "snugboard-battery-card"
  | "snugboard-camera-card"
  | "snugboard-climate-card"
  | "snugboard-contact-card"
  | "snugboard-cover-card"
  | "snugboard-detector-card"
  | "snugboard-entry-card"
  | "snugboard-fallback-card"
  | "snugboard-fan-card"
  | "snugboard-lamp-card"
  | "snugboard-lock-card"
  | "snugboard-media-card"
  | "snugboard-motion-card"
  | "snugboard-reading-card"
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
  other: "snugboard-fallback-card",
};

/** Kinds that are operated when the entity is a cover, and only shown when it is a binary sensor. */
const COVER_ENTRIES: readonly ItemKind[] = ["garage_door", "gate", "door", "window"];

/** The element for an item. Pure: it only reads the kind and the domain of the entity. */
export function cardTagFor(item: Pick<Item, "kind" | "entity">): CardTag {
  if (COVER_ENTRIES.includes(item.kind)) {
    return item.entity.domain === "cover" ? "snugboard-entry-card" : "snugboard-contact-card";
  }
  return BY_KIND[item.kind] ?? "snugboard-fallback-card";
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
    home: { attribute: false },
    source: { attribute: false },
    dialog: { attribute: false },
    language: {},
    now: { attribute: false },
  };

  declare itemId: string;
  declare tag: CardTag;
  declare home: HomeSnapshot | undefined;
  declare source: HomeSource | undefined;
  declare dialog: Pick<DeliberateDialog, "open"> | null;
  declare language: string;
  declare now: () => number | null;

  static override styles = css`
    :host {
      display: block;
    }
  `;

  constructor() {
    super();
    this.itemId = "";
    this.tag = "snugboard-fallback-card";
    this.dialog = null;
    this.language = "en";
    this.now = () => this.source?.serverNow() ?? null;
  }

  protected override updated(_changed: PropertyValues): void {
    const root = this.renderRoot;
    let card = root.firstElementChild as (HTMLElement & Record<string, unknown>) | null;
    if (card === null || card.localName !== this.tag) {
      card?.remove();
      card = document.createElement(this.tag) as HTMLElement & Record<string, unknown>;
      root.appendChild(card);
    }
    card.setAttribute("item-id", this.itemId);
    card.home = this.home;
    card.source = this.source;
    card.dialog = this.dialog;
    card.language = this.language;
    card.now = this.now;
  }

  protected override render(): TemplateResult {
    return html``;
  }
}

if (!customElements.get("snugboard-card")) {
  customElements.define("snugboard-card", SnugboardCard);
}

/** The card of one item. `item.id` and the tag come from the model and our table. */
export function renderCard(item: Item, context: CardContext): TemplateResult {
  return html`<snugboard-card
    item-id=${item.id}
    tag=${cardTagFor(item)}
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
