// The shared pieces that every card draws its controls with: a button, a row of buttons and a
// choice. No card draws its own, so every control is at least 44 by 44 px, has the same focus ring
// and says what it does in our own words. A disabled control stays in the page with
// `aria-disabled`, so it keeps its place and its name, and a press on it does nothing. The look
// is in card-styles.ts.
import { html, nothing, type TemplateResult } from "lit";
import { COVER_FEATURES, hasFeature } from "../../data/features.ts";
import { meaning } from "../../data/meaning.ts";
import type { Item } from "../../data/types.ts";
import { type IconName, icon } from "../../icons/icons.ts";
import { renderName } from "./text.ts";

export interface ButtonSpec {
  /** Our own words, and what a screen reader says. Never text of the house. */
  readonly label: string;
  /** What a screen reader says instead, when the button stands apart from its thing. */
  readonly name?: string;
  readonly icon?: IconName;
  /** Only the icon shows; the label is still the name of the button. */
  readonly iconOnly?: boolean;
  readonly onPress: (event: Event) => void;
  readonly disabled?: boolean;
  /** For a button that stays pressed (a toggle): `aria-pressed`. */
  readonly pressed?: boolean;
  /** A value that waits for its turn (see wanted.ts). */
  readonly wanted?: boolean;
}

export function renderButton(spec: ButtonSpec): TemplateResult {
  const disabled = spec.disabled === true;
  return html`<button
    class="btn"
    type="button"
    aria-label=${spec.name ?? (spec.iconOnly === true ? spec.label : nothing)}
    aria-disabled=${disabled ? "true" : "false"}
    aria-pressed=${spec.pressed === undefined ? nothing : spec.pressed ? "true" : "false"}
    data-wanted=${spec.wanted === true ? "true" : nothing}
    @click=${(event: Event) => {
      if (!disabled) spec.onPress(event);
    }}
  >
    ${spec.icon === undefined ? nothing : icon(spec.icon)}${
      spec.iconOnly === true ? nothing : html`<span class="label">${spec.label}</span>`
    }
  </button>`;
}

/** The one thing to do next with what opens and closes, for a line with one button. */
export function moveOf(item: Item): "open" | "close" | "stop" | null {
  const state = meaning(item);
  const move = state === "closed" ? "open" : state === "open" ? "close" : "stop";
  return hasFeature(item, COVER_FEATURES[move]) ? move : null;
}

/**
 * Buttons side by side as segments as wide as their words, wrapping under each other when the row
 * is full. `icons` is for icon buttons: they share one row and never wrap, each needs only the
 * 44 px of a target. `apart` is for two buttons that must not touch (mute and turn off): one at
 * each end of the row.
 */
export function renderButtonRow(
  specs: readonly ButtonSpec[],
  variant?: "icons" | "apart",
): TemplateResult {
  const name =
    variant === undefined
      ? "buttons"
      : `buttons buttons-${variant === "icons" ? "compact" : "apart"}`;
  return html`<div class=${name}>${specs.map(renderButton)}</div>`;
}

export interface ChoiceOption {
  readonly value: string;
  /** Text of the house is allowed here: it is cleaned and isolated like a name. */
  readonly label: string;
  readonly icon?: IconName;
}

export interface ChoiceSpec {
  /** What is chosen, in our own words ("Mode"). */
  readonly label: string;
  readonly options: readonly ChoiceOption[];
  /** The value that Home Assistant reports, or null. */
  readonly selected: string | null;
  /** A value that waits for its turn, drawn apart from `selected`. */
  readonly wanted?: string | null;
  readonly onPick: (value: string, event: Event) => void;
  readonly disabled?: boolean;
}

/** A group of buttons of which one is selected (a segmented choice, wrapping like a row of buttons). */
export function renderChoice(spec: ChoiceSpec): TemplateResult {
  return html`<div role="group" aria-label=${spec.label}>
    <p class="choice-label" aria-hidden="true">${spec.label}</p>
    <div class="choice-options">
      ${spec.options.map((option) => {
        const disabled = spec.disabled === true;
        const waiting = spec.wanted === option.value;
        return html`<button
          class="btn"
          type="button"
          aria-disabled=${disabled ? "true" : "false"}
          aria-pressed=${spec.selected === option.value ? "true" : "false"}
          data-wanted=${waiting ? "true" : nothing}
          @click=${(event: Event) => {
            if (!disabled) spec.onPick(option.value, event);
          }}
        >
          ${option.icon === undefined ? nothing : icon(option.icon)}${renderName(option.label, option.value)}
        </button>`;
      })}
    </div>
  </div>`;
}
