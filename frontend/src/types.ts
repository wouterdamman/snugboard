// What the panel gets from Home Assistant, and nothing more (contract 0.1, section 2).
// Only the shape that Snugboard reads is typed here. Everything is hostile input.

export interface Hass {
  readonly language?: string;
}

export interface Route {
  readonly path: string;
  readonly prefix: string;
}

export interface PanelInfo {
  readonly url_path?: string;
}

export interface PanelInput {
  hass: Hass;
  narrow: boolean;
  route: Route;
  panel: PanelInfo;
}
