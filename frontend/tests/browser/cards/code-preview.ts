// The entry of the page that the tests of the cards with a code mount one card on (not part of the
// product). Like card-preview.ts, but its source says "live" for itself, so the confirmation
// dialog can open, and it can look for a canary code everywhere: in the page with its shadow roots
// and attributes, in every property of the elements, in the events that were dispatched, in the
// storage and in the address. The calls are kept as text on the page, and are the one place where
// the canary may be found.
import "../../words.ts";
import { css, html, LitElement } from "lit";
import type { DeliberateDialog } from "../../../src/cards/base/deliberate-dialog.ts";
import { type CardContext, renderCard } from "../../../src/cards/card-for.ts";
import "./all-parts.ts";
import "../../../src/cards/base/deliberate-dialog.ts";
import { modelOf } from "../../../src/data/cache.ts";
import { baseStyles, focusStyles, themeStyles } from "../../../src/design/styles.ts";
import type { ActionRequest, Entity, HomeSnapshot, HomeSource } from "../../../src/home/types.ts";
import type { EntitySpec, ShowOptions } from "./card-preview.ts";

export type Answer = "done" | "rejected" | "no_answer" | "hang";

export interface CodeApi {
  /** Every call that reached the source, as text, in order. The only place a code may be. */
  calls(): string[];
  history: string[];
  answer: Answer;
  show(spec: EntitySpec, options?: ShowOptions): void;
  release(): void;
  /** The source says "stale" while the snapshot still says "live" (a tablet that slept). */
  late(on: boolean): void;
  /** Every place where `needle` can be found outside the calls. */
  find(needle: string): string[];
  /** The dialog of the page. */
  dialog(): DeliberateDialog | null;
}

declare global {
  interface Window {
    __code: CodeApi;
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

// Every event that is dispatched by a script is kept as text, so that a search can look in it.
const events: string[] = [];
const dispatch = EventTarget.prototype.dispatchEvent;
EventTarget.prototype.dispatchEvent = function (event: Event): boolean {
  try {
    const own: Record<string, unknown> = {};
    for (const key of Object.keys(event))
      own[key] = (event as unknown as Record<string, unknown>)[key];
    events.push(
      JSON.stringify({ type: event.type, own, detail: (event as CustomEvent).detail ?? null }),
    );
  } catch {
    events.push(`unreadable ${event.type}`);
  }
  return dispatch.call(this, event);
};

const calls: string[] = [];
const waiting: (() => void)[] = [];
let late = false;
const api: CodeApi = {
  calls: () => calls.slice(),
  history: [],
  answer: "done",
  show: (spec, options) => preview().show(spec, options),
  release: () => {
    for (const release of waiting.splice(0)) release();
  },
  late: (on) => {
    late = on;
  },
  find: (needle) => find(needle),
  dialog: () => preview().renderRoot.querySelector("snugboard-deliberate-dialog"),
};

const source: HomeSource = {
  subscribe: () => () => undefined,
  serverNow: () => Date.now(),
  call: (action: ActionRequest) => {
    calls.push(JSON.stringify(action));
    if (api.answer === "rejected") return Promise.reject({ code: "rejected" });
    if (api.answer === "no_answer") return Promise.reject({ code: "no_answer" });
    if (api.answer === "hang") return new Promise<void>((resolve) => waiting.push(resolve));
    return Promise.resolve();
  },
  connection: () => "connected",
  freshness: () => (late ? "stale" : "live"),
  history: () => Promise.reject(new Error("not used")),
};

/** Where `needle` is in the page, its elements and their properties, the events and the storage. */
function find(needle: string): string[] {
  const found: string[] = [];
  const seen = new WeakSet<object>();
  const check = (where: string, value: unknown) => {
    if (typeof value === "string" && value.includes(needle)) found.push(where);
  };
  const walkValue = (where: string, value: unknown, depth: number) => {
    if (typeof value === "string") return check(where, value);
    if (typeof value === "number" || typeof value === "bigint") return check(where, String(value));
    if (value === null || typeof value !== "object" || depth > 6) return;
    if (value instanceof Node || value instanceof Window) return; // elements are walked below
    if (seen.has(value)) return;
    seen.add(value);
    if (value instanceof Map) {
      for (const [key, item] of value) {
        walkValue(`${where}.map(key)`, key, depth + 1);
        walkValue(`${where}.map(${String(key)})`, item, depth + 1);
      }
      return;
    }
    if (value instanceof Set) {
      for (const item of value) walkValue(`${where}.set`, item, depth + 1);
      return;
    }
    for (const key of Reflect.ownKeys(value)) {
      let item: unknown;
      try {
        item = (value as Record<PropertyKey, unknown>)[key];
      } catch {
        continue;
      }
      walkValue(`${where}.${String(key)}`, item, depth + 1);
    }
  };
  const walkNode = (node: Node, path: string) => {
    if (node.nodeType === Node.TEXT_NODE) check(`${path} text`, node.nodeValue);
    if (node.nodeType === Node.ELEMENT_NODE) {
      const element = node as HTMLElement;
      const here = `${path}>${element.localName}`;
      for (const attribute of Array.from(element.attributes)) {
        check(`${here}[${attribute.name}] name`, attribute.name);
        check(`${here}[${attribute.name}]`, attribute.value);
      }
      if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) {
        check(`${here}.value`, element.value);
      }
      if (element.localName.startsWith("snugboard-")) {
        // Own properties of our elements, deep: reactive state, private fields, the session.
        for (const key of Reflect.ownKeys(element)) {
          if (key === "renderRoot" || key === "shadowRoot") continue;
          let item: unknown;
          try {
            item = (element as unknown as Record<PropertyKey, unknown>)[key];
          } catch {
            continue;
          }
          walkValue(`${here}.${String(key)}`, item, 0);
        }
      }
      if (element.shadowRoot) {
        for (const child of Array.from(element.shadowRoot.childNodes)) walkNode(child, `${here}#`);
      }
    }
    for (const child of Array.from(node.childNodes)) walkNode(child, path);
  };
  walkNode(document, "document");
  check("title", document.title);
  check("address", location.href);
  check("cookie", document.cookie);
  for (const [name, store] of [
    ["localStorage", localStorage],
    ["sessionStorage", sessionStorage],
  ] as const) {
    for (let index = 0; index < store.length; index += 1) {
      const key = store.key(index) ?? "";
      check(`${name} key`, key);
      check(`${name}[${key}]`, store.getItem(key));
    }
  }
  for (const [index, text] of events.entries()) check(`event ${index}`, text);
  return found;
}

class CodePreview extends LitElement {
  static override properties = {
    theme: { attribute: "data-theme", reflect: true },
    home: { attribute: false },
    language: {},
    itemId: { state: true },
  };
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
    this.addEventListener("snugboard-history", (event) => {
      api.history.push((event as CustomEvent<{ entityId: string }>).detail.entityId);
    });
  }

  show(spec: EntitySpec, options: ShowOptions = {}): void {
    const entities = new Map<string, Entity>();
    for (const one of [spec, ...(spec.others ?? [])]) entities.set(one.id, entityOf(one));
    this.language = options.language ?? "en";
    this.itemId = spec.id;
    this.home = {
      revision: (this.home?.revision ?? 0) + 1,
      connection: options.connection ?? "connected",
      freshness: options.freshness ?? "live",
      staleSince: options.freshness === "stale" ? Date.now() : null,
      floors: new Map(),
      areas: new Map(),
      devices: new Map(),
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
    return html`<div class="slot">${item === undefined ? "" : renderCard(item, context)}</div>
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
customElements.define("snugboard-code-preview", CodePreview);

window.__code = api;

function preview(): CodePreview {
  return document.querySelector("snugboard-code-preview") as CodePreview;
}
