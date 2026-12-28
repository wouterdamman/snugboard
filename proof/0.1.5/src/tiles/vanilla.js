// Candidate (a): vanilla custom element, no library.
import { formatTemperature } from '../format.js';
import { TILE_CSS } from './style.css.js';

const TEMPLATE = `<style>${TILE_CSS}</style>
<button type="button">
  <svg viewBox="0 0 24 24" aria-hidden="true"><path d=""></path></svg>
  <span class="name"></span>
  <span class="temp"></span>
</button>`;

class RoomTileVanilla extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' }).innerHTML = TEMPLATE;
    this.props = { name: '', icon: '', on: false, temperature: null };
    this.button = this.shadowRoot.querySelector('button');
    this.button.addEventListener('click', () => {
      this.props.on = !this.props.on;
      this.render();
    });
  }

  connectedCallback() {
    this.render();
  }

  set name(value) { this.props.name = value; this.render(); }
  get name() { return this.props.name; }
  set icon(value) { this.props.icon = value; this.render(); }
  get icon() { return this.props.icon; }
  set on(value) { this.props.on = Boolean(value); this.render(); }
  get on() { return this.props.on; }
  set temperature(value) { this.props.temperature = value; this.render(); }
  get temperature() { return this.props.temperature; }

  render() {
    const { name, icon, on, temperature } = this.props;
    const root = this.shadowRoot;
    this.button.setAttribute('aria-label', name);
    this.button.setAttribute('aria-pressed', String(on));
    this.button.classList.toggle('on', on);
    root.querySelector('path').setAttribute('d', icon);
    root.querySelector('.name').textContent = name;
    root.querySelector('.temp').textContent = formatTemperature(temperature);
  }
}

customElements.define('room-tile-vanilla', RoomTileVanilla);
