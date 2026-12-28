// Candidate (b): Lit 3 (npm `lit`), shadow DOM.
import { LitElement, html, unsafeCSS } from 'lit';
import { formatTemperature } from '../format.js';
import { TILE_CSS } from './style.css.js';

class RoomTileLit extends LitElement {
  static properties = {
    name: { type: String },
    icon: { type: String },
    on: { type: Boolean },
    temperature: { type: Number },
  };

  static styles = unsafeCSS(TILE_CSS);

  constructor() {
    super();
    this.name = '';
    this.icon = '';
    this.on = false;
    this.temperature = null;
  }

  toggle() {
    this.on = !this.on;
  }

  render() {
    return html`
      <button type="button" aria-label=${this.name} aria-pressed=${String(this.on)}
        class=${this.on ? 'on' : ''} @click=${this.toggle}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d=${this.icon}></path></svg>
        <span class="name">${this.name}</span>
        <span class="temp">${formatTemperature(this.temperature)}</span>
      </button>`;
  }
}

customElements.define('room-tile-lit', RoomTileLit);
