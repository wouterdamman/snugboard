// What the panel gets from Home Assistant, and nothing more (contract 0.1, section 2).
// Only the shape that Snugboard reads is typed here. Everything is hostile input.

/** The message of a call to `callWS`. The source only sends the types on its allow list. */
export interface WsMessage {
  readonly type: string;
  readonly [key: string]: unknown;
}

/**
 * The part of Home Assistant's `hass` object that Snugboard reads, and nothing more: `states`,
 * the four registries, `connected`, `callService` and `callWS` (contract 1.2, section 1). The
 * login (`auth`, `connection`) is not typed here and is never read (threat model T10). The data
 * fields are `unknown`: they are hostile input and the source checks them.
 */
export interface Hass {
  readonly language?: string;
  readonly states?: unknown;
  readonly entities?: unknown;
  readonly devices?: unknown;
  readonly areas?: unknown;
  readonly floors?: unknown;
  readonly connected?: unknown;
  /** Only the id: whose look this device remembers (decision 0039). It is sent nowhere. */
  readonly user?: { readonly id?: unknown };
  /** Only the zone that the days of the history start in and the unit of a thermostat are read. */
  readonly config?: {
    readonly time_zone?: unknown;
    readonly unit_system?: { readonly temperature?: unknown };
  };
  readonly callService?: (
    domain: string,
    service: string,
    serviceData: object,
    target: { readonly entity_id: string },
    notifyOnError: boolean,
  ) => Promise<unknown>;
  readonly callWS?: (message: WsMessage) => Promise<unknown>;
  /**
   * Same-origin request with the login of the page. Only used for `GET /api/`, to read the `Date`
   * header of the answer: the time of Home Assistant (contract 1.2, section 4).
   */
  readonly fetchWithAuth?: (path: string, init?: RequestInit) => Promise<Response>;
}

export interface Route {
  readonly path: string;
  readonly prefix: string;
}

export interface PanelInfo {
  readonly url_path?: string;
  /** What the integration gave to the registration: the order of the house for the first draw. */
  readonly config?: { readonly first?: unknown };
}

export interface PanelInput {
  hass: Hass;
  narrow: boolean;
  route: Route;
  panel: PanelInfo;
}
