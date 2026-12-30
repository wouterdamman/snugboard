// The page that the tests of the shared controls mount (not part of the product): one slider, one
// segmented choice and one row of buttons, with their settings written from outside through
// `window.__controls`, and every event they send recorded. It stands in for a card: it never
// sets `busy` by itself, so a test plays the card.
import "../../words.ts";
import { css, html, LitElement } from "lit";
import { cardStyles } from "../../../src/cards/base/card-styles.ts";
import { renderButtonRow, renderChoice } from "../../../src/cards/base/controls.ts";
import "../../../src/cards/base/slider.ts";
import { themeStyles } from "../../../src/design/styles.ts";

export interface ControlsConfig {
  value: number | null;
  busy: boolean;
  disabled: boolean;
  selected: string | null;
  wanted: string | null;
  options: { value: string; label: string }[];
  label: string;
  min: number;
  max: number;
  step: number;
}

export interface ControlsApi {
  events: { type: string; value?: unknown }[];
  set(patch: Partial<ControlsConfig>): void;
}

declare global {
  interface Window {
    __controls: ControlsApi;
  }
}

const events: ControlsApi["events"] = [];

class ControlsPreview extends LitElement {
  static override properties = {
    config: { attribute: false },
    theme: { attribute: "data-theme", reflect: true },
  };
  declare config: ControlsConfig;
  declare theme: string;

  static override styles = [
    themeStyles,
    cardStyles,
    css`
      :host {
        display: block;
        background: var(--sb-surface-page);
        padding: var(--sb-space-4);
        min-height: 100vh;
      }
      .slot {
        max-width: 360px;
        padding: var(--sb-space-4);
        background: var(--sb-surface-card);
      }
    `,
  ];

  constructor() {
    super();
    this.theme = "black";
    this.config = {
      value: 40,
      busy: false,
      disabled: false,
      selected: "a",
      wanted: null,
      options: [
        { value: "a", label: "Auto" },
        { value: "b", label: "Boost" },
      ],
      label: "Brightness",
      min: 0,
      max: 100,
      step: 1,
    };
  }

  protected override render() {
    const c = this.config;
    return html`<div class="slot">
      <snugboard-slider
        .label=${c.label}
        .min=${c.min}
        .max=${c.max}
        .step=${c.step}
        .value=${c.value}
        .format=${(value: number) => `${value}%`}
        ?disabled=${c.disabled}
        ?busy=${c.busy}
        @slider-commit=${(event: CustomEvent<{ value: number }>) =>
          events.push({ type: "commit", value: event.detail.value })}
      ></snugboard-slider>
      ${renderChoice({
        label: "Mode",
        options: c.options,
        selected: c.selected,
        wanted: c.wanted,
        disabled: c.disabled,
        onPick: (value) => events.push({ type: "pick", value }),
      })}
      ${renderButtonRow([
        {
          label: "Plus",
          onPress: () => events.push({ type: "press", value: "plus" }),
          disabled: c.disabled,
        },
        {
          label: "Minus",
          onPress: () => events.push({ type: "press", value: "minus" }),
          disabled: c.disabled,
        },
      ])}
    </div>`;
  }
}
customElements.define("snugboard-controls-preview", ControlsPreview);

window.__controls = {
  events,
  set(patch) {
    const host = document.querySelector("snugboard-controls-preview") as ControlsPreview;
    host.config = { ...host.config, ...patch };
  },
};
