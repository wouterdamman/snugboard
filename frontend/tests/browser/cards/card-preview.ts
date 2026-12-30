// The entry of the page that card tests mount one card on (not part of the product). It has the
// theme, one confirmation dialog, a source that records every call, and a snapshot that a test sets
// from outside (`window.__card`). Used through card-page.ts by the tests of every card.
import "../../words.ts";
import { css, html, LitElement } from "lit";
import { createDefaultHouse } from "../../../demo/houses/default.ts";
import type { DeliberateDialog } from "../../../src/cards/base/deliberate-dialog.ts";
import { type CardContext, renderCard } from "../../../src/cards/card-for.ts";
import "./all-parts.ts";
import "../../../src/cards/base/deliberate-dialog.ts";
import { renderButtonRow } from "../../../src/cards/base/controls.ts";
import { type Face, ItemCard } from "../../../src/cards/base/item-card.ts";
import { modelOf } from "../../../src/data/cache.ts";
import { baseStyles, focusStyles, themeStyles } from "../../../src/design/styles.ts";
import type { ActionRequest, Entity, HomeSnapshot, HomeSource } from "../../../src/home/types.ts";

export interface EntitySpec {
  readonly id: string;
  /** Null: the registry has the entity and Home Assistant has no state. */
  readonly state: string | null;
  readonly attributes?: Readonly<Record<string, unknown>>;
  readonly name?: string;
  /** Milliseconds before now. */
  readonly changedAgo?: number;
  /** `test-lock`: a card whose only button unlocks, for the paths that need a confirmation. */
  readonly as?: "test-lock";
  /** Other entities of the house (members of a group). */
  readonly others?: readonly EntitySpec[];
}

export interface ShowOptions {
  readonly freshness?: HomeSnapshot["freshness"];
  readonly connection?: HomeSnapshot["connection"];
  readonly language?: string;
}

/** How the source answers the next calls. */
export type Answer = "done" | "rejected" | "no_answer" | "hang";

export interface CardApi {
  calls: ActionRequest[];
  history: string[];
  answer: Answer;
  show(spec: EntitySpec, options?: ShowOptions): void;
  /** Releases the calls that hang. */
  release(): void;
}

declare global {
  interface Window {
    __card: CardApi;
  }
}

function entityOf(spec: EntitySpec): Entity {
  const domain = spec.id.slice(0, spec.id.indexOf("."));
  const value = spec.state;
  return {
    id: spec.id,
    domain,
    name: spec.name ?? spec.id,
    deviceId: null,
    areaId: null,
    hidden: false,
    category: null,
    registered: true,
    iconName: null,
    state:
      value === null
        ? null
        : {
            value,
            availability:
              value === "unavailable"
                ? "unavailable"
                : value === "unknown"
                  ? "unknown"
                  : "available",
            attributes: new Map(Object.entries(spec.attributes ?? {})),
            lastChanged: Date.now() - (spec.changedAgo ?? 1000),
          },
  };
}

let currentHome: HomeSnapshot | undefined;
const calls: ActionRequest[] = [];
const waiting: (() => void)[] = [];
const api: CardApi = {
  calls,
  history: [],
  answer: "done",
  show: (spec, options) => preview().show(spec, options),
  release: () => {
    for (const release of waiting.splice(0)) release();
  },
};

const source: HomeSource = {
  subscribe: () => () => undefined,
  serverNow: () => Date.now(),
  call: (action) => {
    calls.push(action);
    if (api.answer === "rejected") return Promise.reject({ code: "rejected" });
    if (api.answer === "no_answer") return Promise.reject({ code: "no_answer" });
    if (api.answer === "hang") return new Promise<void>((resolve) => waiting.push(resolve));
    return Promise.resolve();
  },
  connection: () => "connected",
  // Follows the snapshot that the test shows, like the real source.
  freshness: () => currentHome?.freshness ?? "live",
  history: () => Promise.reject(new Error("not used")),
};

/** A lock card for the tests of the base: its button needs the confirmation dialog. */
class TestLockCard extends ItemCard {
  protected face(): Face {
    return { icon: "lock", word: "Locked", tone: "idle" };
  }
  protected override controls(_item: unknown, usable: boolean) {
    return renderButtonRow([
      { label: "Unlock", disabled: !usable, onPress: (event) => this.act(event, "unlock") },
    ]);
  }
}
customElements.define("snugboard-test-lock-card", TestLockCard);

class CardPreview extends LitElement {
  static override properties = {
    theme: { attribute: "data-theme", reflect: true },
    home: { attribute: false },
    language: {},
    itemId: { state: true },
    testLock: { state: true },
  };
  declare testLock: boolean;
  declare theme: string;
  declare home: HomeSnapshot | undefined;
  declare language: string;
  declare itemId: string;

  static override styles = [
    themeStyles,
    baseStyles,
    focusStyles,
    css`
      :host {
        display: block;
        background: var(--sb-surface-page);
        padding: var(--sb-space-4);
        min-height: 100vh;
      }
      .slot {
        max-width: 360px;
      }
    `,
  ];

  constructor() {
    super();
    this.theme = "black";
    this.language = "en";
    this.itemId = "";
    this.testLock = false;
    this.addEventListener("snugboard-history", (event) => {
      api.history.push((event as CustomEvent<{ entityId: string }>).detail.entityId);
    });
  }

  show(spec: EntitySpec, options: ShowOptions = {}): void {
    const base = createDefaultHouse();
    const entities = new Map<string, Entity>();
    for (const one of [spec, ...(spec.others ?? [])]) entities.set(one.id, entityOf(one));
    this.language = options.language ?? "en";
    this.itemId = spec.id;
    this.testLock = spec.as === "test-lock";
    this.home = currentHome = {
      revision: (this.home?.revision ?? 0) + 1,
      connection: options.connection ?? "connected",
      freshness: options.freshness ?? "live",
      staleSince: options.freshness === "stale" ? Date.now() : null,
      floors: new Map(),
      areas: new Map(),
      devices: new Map(base.devices.slice(0, 0).map((d) => [d.id, d])),
      entities,
    };
  }

  protected override render() {
    const home = this.home;
    const item = home === undefined ? undefined : modelOf(home).items.get(this.itemId);
    const dialog = this.renderRoot.querySelector<DeliberateDialog>("snugboard-deliberate-dialog");
    const context: CardContext = {
      home,
      source,
      dialog,
      language: this.language,
      now: () => Date.now(),
    };
    const card =
      item === undefined
        ? ""
        : this.testLock
          ? html`<snugboard-test-lock-card
              .home=${home}
              .source=${source}
              .dialog=${dialog}
              .now=${context.now}
              language=${this.language}
              item-id=${this.itemId}
            ></snugboard-test-lock-card>`
          : renderCard(item, context);
    return html`<div class="slot">${card}</div>
      <snugboard-deliberate-dialog
        .home=${home}
        .source=${source}
        language=${this.language}
      ></snugboard-deliberate-dialog>`;
  }

  protected override firstUpdated(): void {
    this.requestUpdate();
  }
}
customElements.define("snugboard-card-preview", CardPreview);

window.__card = api;

function preview(): CardPreview {
  return document.querySelector("snugboard-card-preview") as CardPreview;
}
