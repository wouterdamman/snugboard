// Snugboard panel: a plain custom element with no build step and no outside requests.
// Home Assistant sets four properties: hass, narrow, route and panel.

const PROPERTY_NAMES = ["hass", "narrow", "route", "panel"];

class SnugboardPanel extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._received = new Set();
    this._render();
  }

  set hass(value) {
    this._received.add("hass");
    this._hass = value;
    this._render();
  }

  set narrow(value) {
    this._received.add("narrow");
    this._narrow = value;
    this._render();
  }

  set route(value) {
    this._received.add("route");
    this._route = value;
    this._render();
  }

  set panel(value) {
    this._received.add("panel");
    this._panel = value;
    this._render();
  }

  _render() {
    const root = this.shadowRoot;
    if (!root) {
      return;
    }
    const items = PROPERTY_NAMES.map(
      (name) =>
        `<li>${name}: ${this._received.has(name) ? "received" : "not yet"}</li>`
    ).join("");
    root.innerHTML = `
      <style>
        :host { display: block; padding: 16px; font-family: sans-serif; }
      </style>
      <h1>Snugboard panel ok</h1>
      <ul>${items}</ul>
    `;
  }
}

customElements.define("snugboard-panel", SnugboardPanel);
