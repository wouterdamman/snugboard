// The entry of the page that the tests of the history pop-up mount (not part of the product): the
// theme, a few items, a button that opens the pop-up like a card does, and a source whose `history`
// is in the hands of the test. Every request is recorded with its period and whether it was aborted,
// and an answer is given when the test says so, also after an abort (a source may ignore it).
import "../../words.ts";
import { css, html, LitElement } from "lit";
import "../../../src/cards/history/history-dialog.ts";
import type { HistoryDialog } from "../../../src/cards/history/history-dialog.ts";
import { baseStyles, focusStyles, themeStyles } from "../../../src/design/styles.ts";
import { HomeSourceError } from "../../../src/home/errors.ts";
import type {
  Entity,
  HistoryBucket,
  HistoryRequest,
  HistoryResult,
  HistorySpan,
  HomeSnapshot,
  HomeSource,
} from "../../../src/home/types.ts";

export interface Recorded {
  entityId: string;
  start: number;
  end: number;
  shape: string;
  buckets: number | null;
  aborted: boolean;
}

export type Reply =
  | { kind: "numeric"; buckets: HistoryBucket[]; unit: string | null; entityId?: string }
  | { kind: "spans"; spans: HistorySpan[]; entityId?: string }
  | { kind: "error"; code: string }
  | { kind: "wrong-shape" };

export interface HistoryApi {
  /** Every request, in order. */
  requests: Recorded[];
  /** "now": answer at once with `reply`; "hold": wait for `resolve` or `reject`. */
  mode: "now" | "hold";
  reply: Reply;
  /** The clock of the pop-up. */
  clock: number;
  /** False: the time of Home Assistant is not known, so the pop-up has no clock (`now` says null). */
  clockKnown: boolean;
  /** The time zone that the snapshot says Home Assistant has. Set it, then call `setHome`. */
  timeZone: string | undefined;
  connection: HomeSnapshot["connection"];
  /** Gives the answer to a held request, also when it was aborted. */
  resolve(index: number, reply: Reply): void;
  openFor(entityId: string): void;
  setHome(options?: { connection?: HomeSnapshot["connection"]; without?: string[] }): void;
  /** Removes the trigger button from the page. */
  removeTrigger(): void;
  /** Clears the way of the 'trigger' button to another item. */
  target: string;
}

declare global {
  interface Window {
    __history: HistoryApi;
  }
}

const HOUR = 3_600_000;

function entity(
  id: string,
  state: string,
  name: string,
  attributes: Record<string, unknown>,
): Entity {
  return {
    id,
    domain: id.slice(0, id.indexOf(".")),
    name,
    deviceId: null,
    areaId: null,
    hidden: false,
    category: null,
    registered: true,
    iconName: null,
    state: {
      value: state,
      availability: "available",
      attributes: new Map(Object.entries(attributes)),
      lastChanged: Date.now() - 1000,
    },
  };
}

const ENTITIES: Entity[] = [
  entity("light.kitchen", "on", "Kitchen lamp", {}),
  entity("sensor.hall_temperature", "21.5", "Hall temperature", {
    device_class: "temperature",
    unit_of_measurement: "\u00b0C",
  }),
  entity("sensor.garage_temperature", "9", "<img src=x onerror=document.title=1> Garage \u202e", {
    device_class: "temperature",
    unit_of_measurement: "\u00b0C",
  }),
  entity("lock.front", "locked", "Front lock", {}),
  entity("binary_sensor.hall_motion", "off", "Hall motion", { device_class: "motion" }),
  entity("valve.garden", "open", "Garden valve", {}),
];

const deferred: { resolve: (r: HistoryResult) => void; reject: (e: unknown) => void }[] = [];

function resultOf(request: HistoryRequest, reply: Reply): HistoryResult {
  const entityId =
    (reply.kind === "numeric" || reply.kind === "spans" ? reply.entityId : undefined) ??
    request.entityId;
  if (reply.kind === "numeric") {
    return {
      shape: "numeric",
      entityId,
      start: request.start,
      end: request.end,
      unit: reply.unit,
      buckets: reply.buckets,
    };
  }
  if (reply.kind === "spans") {
    return { shape: "spans", entityId, start: request.start, end: request.end, spans: reply.spans };
  }
  // The other shape than the one that was asked for.
  return request.shape === "spans"
    ? {
        shape: "numeric",
        entityId: request.entityId,
        start: request.start,
        end: request.end,
        unit: null,
        buckets: [],
      }
    : {
        shape: "spans",
        entityId: request.entityId,
        start: request.start,
        end: request.end,
        spans: [],
      };
}

const api: HistoryApi = {
  requests: [],
  mode: "now",
  reply: { kind: "spans", spans: [] },
  clock: Date.now(),
  clockKnown: true,
  timeZone: undefined,
  connection: "connected",
  target: "light.kitchen",
  resolve(index, reply) {
    const request = api.requests[index];
    const wait = deferred[index];
    if (request === undefined || wait === undefined) return;
    if (reply.kind === "error") {
      wait.reject(new HomeSourceError(reply.code as "failed", "test"));
      return;
    }
    wait.resolve(
      resultOf(
        {
          entityId: request.entityId,
          start: request.start,
          end: request.end,
          shape: request.shape as "spans",
        },
        reply,
      ),
    );
  },
  openFor: (entityId) => preview().dialog().open(entityId, preview().trigger()),
  setHome: (options) => preview().setHome(options),
  removeTrigger: () => preview().trigger()?.remove(),
};

const source: HomeSource = {
  subscribe: () => () => undefined,
  serverNow: () => Date.now(),
  call: () => Promise.reject(new Error("the history pop-up must never call a service")),
  connection: () => api.connection,
  freshness: () => "live",
  history(request) {
    const index = api.requests.length;
    const record: Recorded = {
      entityId: request.entityId,
      start: request.start,
      end: request.end,
      shape: request.shape,
      buckets: request.buckets ?? null,
      aborted: false,
    };
    api.requests.push(record);
    request.signal?.addEventListener("abort", () => {
      record.aborted = true;
    });
    return new Promise<HistoryResult>((resolve, reject) => {
      deferred[index] = { resolve, reject };
      if (api.mode === "now") api.resolve(index, api.reply);
    });
  },
};

class HistoryPreview extends LitElement {
  static override properties = {
    theme: { attribute: "data-theme", reflect: true },
    home: { attribute: false },
    language: {},
  };
  declare theme: string;
  declare home: HomeSnapshot | undefined;
  declare language: string;

  static override styles = [
    themeStyles,
    baseStyles,
    focusStyles,
    css`
      :host {
        display: block;
        min-height: 100vh;
        padding: var(--sb-space-4);
        background: var(--sb-surface-page);
        color: var(--sb-text-primary);
      }
      .card {
        display: block;
        max-width: 360px;
        padding: var(--sb-space-4);
        background: var(--sb-surface-card);
      }
      button.open {
        min-width: var(--sb-height-tap-min);
        min-height: var(--sb-height-tap-min);
      }
    `,
  ];

  constructor() {
    super();
    this.theme = "black";
    this.language = "en";
    this.setHome();
  }

  setHome(options: { connection?: HomeSnapshot["connection"]; without?: string[] } = {}): void {
    const entities = new Map<string, Entity>();
    for (const one of ENTITIES) {
      if (!options.without?.includes(one.id)) entities.set(one.id, one);
    }
    this.home = {
      revision: (this.home?.revision ?? 0) + 1,
      connection: options.connection ?? "connected",
      freshness: "live",
      staleSince: null,
      timeZone: api.timeZone,
      floors: new Map(),
      areas: new Map(),
      devices: new Map(),
      entities,
    };
    api.connection = options.connection ?? "connected";
  }

  dialog(): HistoryDialog {
    return this.renderRoot.querySelector("snugboard-history-dialog") as HistoryDialog;
  }

  trigger(): HTMLButtonElement | null {
    return this.renderRoot.querySelector<HTMLButtonElement>("button.open");
  }

  protected override render() {
    return html`<div class="card" id="card">
        <button class="open" type="button" @click=${(event: Event) => this.dialog().open(api.target, event.currentTarget as HTMLElement)}>Open history</button>
      </div>
      <button class="other" type="button">Another control</button>
      <snugboard-history-dialog
        .home=${this.home}
        .source=${source}
        .now=${() => (api.clockKnown ? api.clock : null)}
        language=${this.language}
      ></snugboard-history-dialog>`;
  }
}
customElements.define("snugboard-history-preview", HistoryPreview);

function preview(): HistoryPreview {
  return document.querySelector("snugboard-history-preview") as HistoryPreview;
}

window.__history = api;
void HOUR;
