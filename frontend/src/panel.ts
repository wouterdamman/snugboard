import { html, LitElement } from "lit";
import { systemClock } from "./home/ha/clock.ts";
import { createHaSource, type HaSource } from "./home/ha/source.ts";
import type { Freshness } from "./home/types.ts";
import type { Hass, PanelInfo, Route } from "./types.ts";

/**
 * The Snugboard panel. Home Assistant sets four properties: hass, narrow, route and panel. The
 * panel reads nothing else from the page (contract 0.1, section 2). It creates the real source
 * and hands it every `hass` that Home Assistant sets; nothing else is drawn from it yet. It says
 * how fresh its data is in `data-freshness` on its root, so that a test in a real Home Assistant
 * can see that it reaches `live`.
 */
export class SnugboardPanel extends LitElement {
  static override properties = {
    // `hass` has its own accessor: the source must see every value Home Assistant sets, and a
    // property that Lit batches would only show the last one of a burst.
    hass: { attribute: false, noAccessor: true },
    narrow: { type: Boolean },
    route: { attribute: false },
    panel: { attribute: false },
    freshness: { state: true },
  };

  /** Marks this class, so a second copy of the bundle can tell it is not a stranger. */
  static readonly snugboardPanel = true;

  declare narrow: boolean;
  declare route: Route | undefined;
  declare panel: PanelInfo | undefined;
  declare private freshness: Freshness;

  private currentHass: Hass | undefined;
  private source: HaSource | undefined;
  private unsubscribe: (() => void) | undefined;

  constructor() {
    super();
    this.narrow = false;
    this.freshness = "loading";
  }

  get hass(): Hass | undefined {
    return this.currentHass;
  }

  set hass(value: Hass | undefined) {
    const old = this.currentHass;
    this.currentHass = value;
    this.source?.update(value);
    this.requestUpdate("hass", old);
  }

  override connectedCallback(): void {
    super.connectedCallback();
    const source = createHaSource(systemClock);
    this.source = source;
    // floor-ok: subscribe is our own HomeSource method, not the browser one
    this.unsubscribe = source.subscribe((home) => {
      this.freshness = home.freshness;
    });
    source.update(this.currentHass);
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    // floor-ok: unsubscribe is the function our own subscribe gave, not the browser one
    this.unsubscribe?.();
    // floor-ok: dispose is our own HaSource method, not the browser one
    this.source?.dispose();
    this.unsubscribe = undefined;
    this.source = undefined;
    this.freshness = "loading";
  }

  protected override render() {
    return html`<main data-narrow=${String(this.narrow)} data-freshness=${this.freshness}>
      <h1>Snugboard</h1>
    </main>`;
  }
}
