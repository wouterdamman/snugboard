// The climate card (1.5). The current temperature is the detail of the head. The target sits in a
// stepper of its own; a number that waits (taps are added up and sent once) is shown apart from the
// reported target and never replaces it. Step and limits come from the device and are each
// checked; a device that does not give valid limits gets no stepper. Modes are only the ones that
// are in our own list. What the device is doing now (`hvac_action`) shows only when it reports it.
// Everything read from the house goes through data/features.ts or is checked here.
import { css, html, nothing, type TemplateResult } from "lit";
import {
  CLIMATE_FEATURES,
  hasFeature,
  listAttr,
  MAX_LIST_ITEMS,
  numberAttr,
  textAttr,
} from "../../data/features.ts";
import { meaning } from "../../data/meaning.ts";
import type { Item } from "../../data/types.ts";
import { cleanName } from "../../home/text.ts";
import { formatNumber } from "../../i18n/format.ts";
import { messagesFor } from "../../i18n/index.ts";
import { cardStyles, wideStyles } from "../base/card-styles.ts";
import { renderButton, renderChoice } from "../base/controls.ts";
import type { DeliberateOrigin } from "../base/deliberate-dialog.ts";
import { type Face, ItemCard, originOf } from "../base/item-card.ts";
import type { WantedValue } from "../base/wanted.ts";
import { WideController } from "../base/wide.ts";

/** What a thermostat reports in degrees is between these: the same limits as the service data. */
const DEGREES = { min: -100, max: 400 } as const;
/** A step smaller than this, or larger than the second number, is not one. */
const STEP_LIMITS = { min: 0.1, max: 10 } as const;
/** When a device gives no valid step: one degree (placeholder, see the report). */
export const DEFAULT_STEP = 1;
/** The modes of our own list, in the order a device gives them. */
export const HVAC_MODES = ["off", "heat", "cool", "heat_cool", "auto", "dry", "fan_only"] as const;
type HvacMode = (typeof HVAC_MODES)[number];
const ACTIONS = [
  "off",
  "idle",
  "heating",
  "preheating",
  "cooling",
  "drying",
  "fan",
  "defrosting",
] as const;
type HvacAction = (typeof ACTIONS)[number];
/** The presets that Home Assistant defines. Any other name is of the device and stays as it is. */
const PRESETS = ["none", "eco", "home", "away", "activity", "boost", "comfort", "sleep"] as const;
const LABEL_MAX = 64;
export interface Limits {
  readonly min: number;
  readonly max: number;
  readonly step: number;
}

/** The limits and the step of the device, or null when the limits are missing or strange. */
export function limitsOf(item: Item): Limits | null {
  const min = numberAttr(item, "min_temp", DEGREES);
  const max = numberAttr(item, "max_temp", DEGREES);
  if (min === null || max === null || min >= max) return null;
  const step = numberAttr(item, "target_temp_step", STEP_LIMITS) ?? DEFAULT_STEP;
  return { min, max, step };
}

/** The reported target, when the device sets one target and reports it. */
export function targetOf(item: Item): number | null {
  if (!hasFeature(item, CLIMATE_FEATURES.targetTemperature)) return null;
  return numberAttr(item, "temperature", DEGREES);
}

/** The reported range, when the device supports it and reports both ends in order. */
export function rangeOf(item: Item): { low: number; high: number } | null {
  if (!hasFeature(item, CLIMATE_FEATURES.targetTemperatureRange)) return null;
  const low = numberAttr(item, "target_temp_low", DEGREES);
  const high = numberAttr(item, "target_temp_high", DEGREES);
  return low === null || high === null || low > high ? null : { low, high };
}

/** Between what its targets can be set, while it is on. */
const settable = (item: Item) => (item.entity.state?.value === "off" ? null : limitsOf(item));

export function currentOf(item: Item): number | null {
  return numberAttr(item, "current_temperature", DEGREES);
}

/** The modes of the device that are in our own list, once each. */
export function modesOf(item: Item): readonly HvacMode[] {
  const out: HvacMode[] = [];
  for (const text of listAttr(item, "hvac_modes")) {
    const mode = HVAC_MODES.find((known) => known === text);
    if (mode !== undefined && !out.includes(mode)) out.push(mode);
  }
  return out;
}

/** What it does now, only when reported and one of the words we have. */
export function actionOf(item: Item): HvacAction | null {
  const text = textAttr(item, "hvac_action");
  return ACTIONS.find((known) => known === text) ?? null;
}

/**
 * The presets of the device that can be sent back as they are: text that cleaning does not change
 * and that fits the rule of the service data. A preset that would have to be changed is left out,
 * because a changed name is another preset.
 */
export function presetsOf(item: Item): readonly string[] {
  if (!hasFeature(item, CLIMATE_FEATURES.presetMode)) return [];
  const raw = item.entity.state?.attributes.get("preset_modes");
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const entry of raw.slice(0, MAX_LIST_ITEMS)) {
    if (typeof entry !== "string" || entry.length > LABEL_MAX) continue;
    if (cleanName(entry) !== entry || out.includes(entry)) continue;
    out.push(entry);
  }
  return out;
}

export function currentPreset(item: Item): string | null {
  const value = item.entity.state?.attributes.get("preset_mode");
  return typeof value === "string" && cleanName(value) === value ? value : null;
}

export class ClimateCard extends ItemCard {
  static override styles = [
    ...cardStyles,
    wideStyles,
    css`
      /* Minus, the value and plus on one row; the value takes what the two targets leave. */
      .stepper {
        display: grid;
        grid-template-columns: var(--sb-height-tap-min) minmax(0, 1fr) var(--sb-height-tap-min);
        grid-gap: var(--sb-space-1);
        align-items: center;
      }
      .stepper .btn {
        padding-left: 0;
        padding-right: 0;
      }
      .stepper-value {
        text-align: center;
        min-width: 0;
      }
      .stepper-label {
        display: block;
        color: var(--sb-text-secondary);
        font-size: var(--sb-font-size-meta);
        font-weight: var(--sb-font-weight-strong);
        overflow-wrap: break-word;
      }
      .stepper-number {
        display: block;
        font-size: var(--sb-font-size-number-small);
        font-weight: var(--sb-font-weight-light);
        letter-spacing: var(--sb-tracking-number);
        white-space: nowrap;
      }
      /* The short form: what it is now, and the target beside it. */
      .glance {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
      }
      .glance > .current {
        margin-right: var(--sb-space-2);
        color: var(--sb-text-secondary);
      }
      .glance .stepper {
        grid-template-columns: var(--sb-height-tap-min) auto var(--sb-height-tap-min);
        grid-gap: var(--sb-space-3);
      }
      .wanted {
        margin: var(--sb-space-2) 0 0;
        padding: var(--sb-space-1) var(--sb-space-2);
        border: var(--sb-line-hairline) dashed var(--sb-text-primary);
        border-radius: var(--sb-radius-inner);
        font-size: var(--sb-font-size-body);
        text-align: center;
        overflow-wrap: break-word;
      }
      .doing {
        margin: 0;
        color: var(--sb-text-secondary);
        font-size: var(--sb-font-size-meta);
        font-weight: var(--sb-font-weight-strong);
        overflow-wrap: break-word;
      }
    `,
  ];

  readonly wide = new WideController(this);

  /** What it did when somebody pressed: a target for heating is none for cooling. */
  private mode: string | undefined;

  /** Whether a target that somebody pressed can still be sent: the device does the same and takes it. */
  private readonly canSet =
    (of: (item: Item) => unknown) =>
    (item: Item, value: number): boolean => {
      const limits = settable(item);
      return (
        limits !== null &&
        value >= limits.min &&
        value <= limits.max &&
        of(item) !== null &&
        item.entity.state?.value === this.mode
      );
    };

  private readonly single = this.wantedValue<number>(
    (value, origin) => this.act(origin, "set_temperature", { temperature: value }),
    this.canSet(targetOf),
  );
  private readonly low = this.wantedValue<number>(
    (value, origin) => this.sendRange("low", value, origin),
    this.canSet(rangeOf),
  );
  private readonly high = this.wantedValue<number>(
    (value, origin) => this.sendRange("high", value, origin),
    this.canSet(rangeOf),
  );

  /** One end of the range is sent with the other end as it is reported now, or as it waits. */
  private sendRange(
    end: "low" | "high",
    value: number,
    origin: DeliberateOrigin,
  ): Promise<unknown> | undefined {
    const item = this.currentItem();
    const range = item === undefined ? null : rangeOf(item);
    if (range === null) return undefined;
    const other = end === "low" ? (this.high.value ?? range.high) : (this.low.value ?? range.low);
    const pair =
      end === "low"
        ? { target_temp_low: value, target_temp_high: Math.max(value, other) }
        : { target_temp_low: Math.min(value, other), target_temp_high: value };
    return this.act(origin, "set_temperature", pair);
  }

  private temperature(value: number): string {
    return `${formatNumber(this.language, value, 1)}\u00b0`;
  }

  protected override face(item: Item): Face {
    const t = messagesFor(this.language).cards.climate;
    const mode = meaning(item) as HvacMode;
    const action = actionOf(item);
    const heating = action !== null && action !== "off" && action !== "idle";
    const active = mode !== "off" && (action === null || heating);
    const current = currentOf(item);
    return {
      icon: mode === "off" ? "power" : "temperature",
      word: t.modes[mode],
      tone: active ? "active" : "idle",
      // The short form has it beside the target.
      detail:
        current === null || (this.form === "brief" && !this.isSilent(item))
          ? ""
          : `${t.current} ${this.temperature(current)}`,
    };
  }

  private renderStepper(
    label: string,
    reported: number,
    waiting: WantedValue,
    limits: { min: number; max: number },
    step: number,
    usable: boolean,
  ): TemplateResult {
    const t = messagesFor(this.language).cards.climate;
    const shown = waiting.value ?? reported;
    const move = (delta: number) => (event: Event) => {
      this.mode = this.currentItem()?.entity.state?.value;
      waiting.add(reported, delta, limits, originOf(event));
    };
    return html`<div role="group" aria-label=${label}>
      <div class="stepper">
        ${renderButton({
          label: t.lower,
          icon: "remove",
          iconOnly: true,
          disabled: !usable || shown <= limits.min,
          onPress: move(-step),
        })}
        <div class="stepper-value">
          <span class="stepper-label">${label}</span>
          <span class="stepper-number">${this.temperature(reported)}</span>
        </div>
        ${renderButton({
          label: t.raise,
          icon: "add",
          iconOnly: true,
          disabled: !usable || shown >= limits.max,
          onPress: move(step),
        })}
      </div>
      ${waiting.value === null ? nothing : html`<p class="wanted">${t.setTo(this.temperature(waiting.value))}</p>`}
    </div>`;
  }

  protected override controls(item: Item, usable: boolean): TemplateResult {
    const t = messagesFor(this.language).cards.climate;
    const state = item.entity.state?.value;
    const limits = settable(item);
    const action = actionOf(item);
    const range = rangeOf(item);
    const target = range === null ? targetOf(item) : null;
    const brief = this.form === "brief";
    const modes = modesOf(item);
    const presets = presetsOf(item);
    const preset = currentPreset(item);
    const current = currentOf(item);
    const steppers = html`${
      limits !== null && range !== null
        ? html`${this.renderStepper(t.low, range.low, this.low, { min: limits.min, max: this.high.value ?? range.high }, limits.step, usable)}
            ${this.renderStepper(t.high, range.high, this.high, { min: this.low.value ?? range.low, max: limits.max }, limits.step, usable)}`
        : nothing
    }
      ${
        limits !== null && target !== null
          ? this.renderStepper(t.target, target, this.single, limits, limits.step, usable)
          : nothing
      }`;
    if (brief)
      return html`<div class="glance"><span class="current">${current === null ? "" : `${t.current} ${this.temperature(current)}`}</span>${steppers}</div>`;
    return html`
      ${action === null ? nothing : html`<p class="doing">${t.actions[action]}</p>`}
      ${steppers}
      ${
        modes.length === 0
          ? nothing
          : renderChoice({
              label: t.mode,
              options: modes.map((mode) => ({ value: mode, label: t.modes[mode] })),
              selected: state ?? null,
              disabled: !usable,
              onPick: (mode, event) => {
                if (mode !== state) this.act(event, "set_hvac_mode", { hvac_mode: mode });
              },
            })
      }
      ${
        presets.length === 0
          ? nothing
          : renderChoice({
              label: t.preset,
              options: presets.map((value) => {
                const known = PRESETS.find((name) => name === value);
                return { value, label: known === undefined ? value : t.presets[known] };
              }),
              selected: preset,
              disabled: !usable,
              onPick: (value, event) => {
                if (value !== preset) this.act(event, "set_preset_mode", { preset_mode: value });
              },
            })
      }
    `;
  }
}

if (!customElements.get("snugboard-climate-card")) {
  customElements.define("snugboard-climate-card", ClimateCard);
}
