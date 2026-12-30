// The entry of the page that the security page tests mount (not part of the product): the theme, one
// confirmation dialog, a source that records every call, an h1 above the page (the shell draws it
// in the product, so axe sees a complete page), and a house that a test sets from outside
// (`window.__security`). Invented ids and names only.
import "../../words.ts";
import { css, html, LitElement } from "lit";
import "../../../src/cards/base/deliberate-dialog.ts";
import type { DeliberateDialog } from "../../../src/cards/base/deliberate-dialog.ts";
import "../cards/all-parts.ts";
import { baseStyles, focusStyles, themeStyles } from "../../../src/design/styles.ts";
import type { ActionRequest, Entity, HomeSnapshot, HomeSource } from "../../../src/home/types.ts";
import "../../../src/pages/security-page.ts";

export interface ThingSpec {
  readonly id: string;
  /** Null: the registry has the entity and Home Assistant has no state. */
  readonly state: string | null;
  readonly attributes?: Readonly<Record<string, unknown>>;
  readonly name?: string;
  readonly hidden?: boolean;
  readonly category?: "config" | "diagnostic";
  /** Milliseconds before now. */
  readonly changedAgo?: number;
}

export interface HouseOptions {
  readonly freshness?: HomeSnapshot["freshness"];
  readonly connection?: HomeSnapshot["connection"];
  readonly language?: string;
}

export interface SecurityApi {
  calls: ActionRequest[];
  /** Replaces the house. */
  show(things: readonly ThingSpec[], options?: HouseOptions): void;
  /** Changes one thing in the house that is shown (same page, same cards). */
  change(thing: ThingSpec): void;
  /** Sets the whole house to nothing (no snapshot at all). */
  nothing(): void;
}

declare global {
  interface Window {
    __security: SecurityApi;
  }
}

function entityOf(spec: ThingSpec): Entity {
  const value = spec.state;
  return {
    id: spec.id,
    domain: spec.id.slice(0, spec.id.indexOf(".")),
    name: spec.name ?? spec.id,
    deviceId: null,
    areaId: null,
    hidden: spec.hidden ?? false,
    category: spec.category ?? null,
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

const calls: ActionRequest[] = [];
let current: HomeSnapshot | undefined;

const source: HomeSource = {
  subscribe: () => () => undefined,
  serverNow: () => Date.now(),
  call: (action) => {
    calls.push(action);
    return Promise.resolve();
  },
  connection: () => current?.connection ?? "connected",
  freshness: () => current?.freshness ?? "live",
  history: () => Promise.reject(new Error("not used")),
};

class SecurityPreview extends LitElement {
  static override properties = {
    theme: { attribute: "data-theme", reflect: true },
    home: { attribute: false },
    language: {},
  };
  declare theme: string;
  declare home: HomeSnapshot | undefined;
  declare language: string;
  private things = new Map<string, ThingSpec>();
  private options: HouseOptions = {};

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
      h1 {
        margin: 0 0 var(--sb-space-4);
        font-size: var(--sb-font-size-page-title);
        font-weight: var(--sb-font-weight-light);
        color: var(--sb-text-primary);
      }
    `,
  ];

  constructor() {
    super();
    this.theme = "black";
    this.language = "en";
  }

  show(things: readonly ThingSpec[], options: HouseOptions = {}): void {
    this.things = new Map(things.map((thing) => [thing.id, thing]));
    this.options = options;
    this.language = options.language ?? "en";
    this.publish();
  }

  change(thing: ThingSpec): void {
    this.things = new Map(this.things).set(thing.id, thing);
    this.publish();
  }

  nothing(): void {
    current = this.home = undefined;
  }

  private publish(): void {
    const freshness = this.options.freshness ?? "live";
    this.home = current = {
      revision: (current?.revision ?? 0) + 1,
      connection: this.options.connection ?? "connected",
      freshness,
      staleSince: freshness === "stale" ? Date.now() : null,
      floors: new Map(),
      areas: new Map(),
      devices: new Map(),
      entities: new Map([...this.things.values()].map((spec) => [spec.id, entityOf(spec)])),
    };
  }

  protected override render() {
    const dialog = this.renderRoot.querySelector<DeliberateDialog>("snugboard-deliberate-dialog");
    return html`<h1>Security</h1>
      <snugboard-security-page
        .home=${this.home}
        .source=${source}
        .dialog=${dialog}
        language=${this.language}
      ></snugboard-security-page>
      <snugboard-deliberate-dialog
        .home=${this.home}
        .source=${source}
        language=${this.language}
      ></snugboard-deliberate-dialog>`;
  }

  protected override firstUpdated(): void {
    this.requestUpdate();
  }
}
customElements.define("snugboard-security-preview", SecurityPreview);

window.__security = {
  calls,
  show: (things, options) => preview().show(things, options),
  change: (thing) => preview().change(thing),
  nothing: () => preview().nothing(),
};

function preview(): SecurityPreview {
  return document.querySelector("snugboard-security-preview") as SecurityPreview;
}
