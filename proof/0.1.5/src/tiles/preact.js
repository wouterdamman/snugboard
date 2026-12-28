// Candidate (c): Preact 11 + htm, rendered into a custom element shadow root.
import { h, render } from 'preact';
import htm from 'htm';
import { formatTemperature } from '../format.js';
import { TILE_CSS } from './style.css.js';

const html = htm.bind(h);

class RoomTilePreact extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    this.props = { name: '', icon: '', on: false, temperature: null };
  }

  connectedCallback() {
    this.paint();
  }

  set name(value) { this.props.name = value; this.paint(); }
  get name() { return this.props.name; }
  set icon(value) { this.props.icon = value; this.paint(); }
  get icon() { return this.props.icon; }
  set on(value) { this.props.on = Boolean(value); this.paint(); }
  get on() { return this.props.on; }
  set temperature(value) { this.props.temperature = value; this.paint(); }
  get temperature() { return this.props.temperature; }

  toggle = () => {
    this.props.on = !this.props.on;
    this.paint();
  };

  paint() {
    const { name, icon, on, temperature } = this.props;
    render(html`
      <style>${TILE_CSS}</style>
      <button type="button" aria-label=${name} aria-pressed=${String(on)}
        class=${on ? 'on' : ''} onClick=${this.toggle}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d=${icon}></path></svg>
        <span class="name">${name}</span>
        <span class="temp">${formatTemperature(temperature)}</span>
      </button>`, this.shadowRoot);
  }
}

customElements.define('room-tile-preact', RoomTilePreact);
