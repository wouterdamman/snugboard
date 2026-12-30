import { type Address, parsePath, pathOf } from "./app/address.ts";
import { Shell } from "./app/shell.ts";
import { systemClock } from "./home/ha/clock.ts";
import { createHaSource, type HaSource } from "./home/ha/source.ts";
import type { HomeSource } from "./home/types.ts";
import { languageOf } from "./i18n/first.ts";
import type { Language } from "./i18n/messages.ts";
import { ScreenController } from "./layout/screen-controller.ts";
import type { Hass, PanelInfo, Route } from "./types.ts";

/** Follows the device until the settings of phase 2 have a theme. A browser that does not know says dark. */
const LIGHT = "(prefers-color-scheme: light)";

/**
 * The Snugboard panel. Home Assistant sets four properties: hass, narrow, route and panel. The
 * panel reads nothing else from the page (contract 0.1, section 2). It creates the real source and
 * hands it every `hass` that Home Assistant sets; the shell draws the pages from it. The open page
 * is `route.path`, and going somewhere is what Home Assistant's own `navigate` does (contract 1.9,
 * section 2). The element keeps nothing that the address does not say, so it can be replaced.
 */
export class SnugboardPanel extends Shell {
  static override properties = {
    // `hass` has its own accessor: the source must see every value Home Assistant sets, and a
    // property that Lit batches would only show the last one of a burst.
    hass: { attribute: false, noAccessor: true },
    narrow: { type: Boolean },
    route: { attribute: false, noAccessor: true },
    panel: { attribute: false },
  };

  /** Marks this class, so a second copy of the bundle can tell it is not a stranger. */
  static readonly snugboardPanel = true;

  declare narrow: boolean;
  declare panel: PanelInfo | undefined;

  protected readonly screen = new ScreenController(this);
  private currentHass: Hass | undefined;
  private currentRoute: Route | undefined;
  private source: HaSource | undefined;
  private unsubscribe: (() => void) | undefined;
  private light: MediaQueryList | undefined;
  private readonly followTheme = () => {
    this.theme = this.light?.matches ? "white" : "black";
  };

  constructor() {
    super();
    this.narrow = false;
  }

  get hass(): Hass | undefined {
    return this.currentHass;
  }

  set hass(value: Hass | undefined) {
    const old = this.currentHass;
    this.currentHass = value;
    this.source?.update(value);
    // Home Assistant sets this at every change of every state. The page draws what the source says;
    // only the language comes from here.
    if (old?.language !== value?.language) this.requestUpdate("hass", old);
  }

  get route(): Route | undefined {
    return this.currentRoute;
  }

  set route(value: Route | undefined) {
    const first = this.currentRoute === undefined;
    this.currentRoute = value;
    const address = parsePath(value?.path);
    // The first page after loading takes no focus.
    if (first) this.address = address;
    else this.show(address);
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.light = window.matchMedia(LIGHT);
    // The old name of the method: Safari knows the new one, Chrome 67 too, and both know this one.
    this.light.addListener(this.followTheme);
    this.followTheme();
    const source = createHaSource(
      systemClock,
      undefined,
      this.panel?.config?.first,
      this.currentHass?.user?.id,
    );
    this.source = source;
    // floor-ok: subscribe is our own HomeSource method, not the browser one
    this.unsubscribe = source.subscribe((home) => {
      this.home = home;
    });
    source.update(this.currentHass);
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.light?.removeListener(this.followTheme);
    // floor-ok: unsubscribe is the function our own subscribe gave, not the browser one
    this.unsubscribe?.();
    // floor-ok: dispose is our own HaSource method, not the browser one
    this.source?.dispose();
    this.unsubscribe = undefined;
    this.source = undefined;
    this.home = undefined;
  }

  protected override willUpdate(changed: Map<PropertyKey, unknown>): void {
    super.willUpdate(changed);
    // On a custom panel Home Assistant draws no menu button, and on a phone it has no sidebar.
    this.openMenu = this.narrow ? this.sendMenu : null;
  }

  private readonly sendMenu = () => {
    this.dispatchEvent(new CustomEvent("hass-toggle-menu", { bubbles: true, composed: true }));
  };

  protected override sourceNow(): HomeSource | undefined {
    return this.source;
  }

  protected override languageNow(): Language {
    return languageOf(this.currentHass?.language);
  }

  protected override writeAddress(address: Address): void {
    const prefix = this.currentRoute?.prefix;
    // `prefix` is where Home Assistant put the panel ("/snugboard"). Without it nothing is written.
    if (typeof prefix !== "string" || !/^\/[\w-]+$/.test(prefix)) return;
    // What the address says after the "?" belongs to Home Assistant, such as its kiosk mode.
    history.pushState(null, "", `${prefix}${pathOf(address)}${location.search}`);
    // floor-ok: a plain event, as Home Assistant's own navigate sends it
    window.dispatchEvent(new CustomEvent("location-changed", { detail: { replace: false } }));
  }
}
