// The lamp card and the lamp group card (contract 1.4, section 3; decision 0025). A compact card: the
// value in the head is the switch, and under it one thick brightness slider when the lamp can dim,
// also while it is off (dragging it turns the lamp on). The colour temperature sits behind its own
// button. A group is one card and does not list its lamps: each has a card of its own. Its switch
// acts on members that are `light.` entities, through `switchLights`, and says a partial result as
// the room tile does; its slider is one call to the group. A member that says nothing is counted as
// "not reporting", never as off, and gets no call.
import { css, html, nothing, type TemplateResult } from "lit";
import { modelOf } from "../../data/cache.ts";
import {
  BRIGHTNESS_LIMITS,
  canDim,
  canTuneWhite,
  KELVIN_LIMITS,
  numberAttr,
} from "../../data/features.ts";
import { meaning } from "../../data/meaning.ts";
import type { Item } from "../../data/types.ts";
import type { ActionRequest, HomeSource } from "../../home/types.ts";
import { formatNumber } from "../../i18n/format.ts";
import { messagesFor } from "../../i18n/index.ts";
import { runAction } from "../base/action.ts";
import { type Face, ItemCard, type Toggle } from "../base/item-card.ts";
import "../base/slider.ts";
import type { SliderCommit } from "../base/slider.ts";
import { type LampResult, switchLights } from "../lamps.ts";

/** One member of a group, as the card sees it. */
interface Member {
  readonly id: string;
  readonly item: Item | undefined;
  /** What the member reports: on or off, or null when it says nothing we can use. */
  readonly state: "on" | "off" | null;
  /** True when a call to it is allowed from here: a light that reports and needs no confirmation. */
  readonly callable: boolean;
}

export class LampCard extends ItemCard {
  static override styles = [
    ...ItemCard.styles,
    css`
      .controls {
        margin-top: var(--sb-space-1);
      }
      .level {
        display: flex;
        flex-wrap: wrap;
      }
      /* On a very narrow card the button goes under it, so there is always room to slide. */
      .level > snugboard-slider {
        flex: 1 1 calc(var(--sb-height-tap-min) * 2.5);
        min-width: 0;
      }
      /* The colour temperature: its value, and behind it its slider. */
      .white {
        flex: 0 1 auto;
        max-width: calc(100% - var(--sb-space-2));
        margin-left: var(--sb-space-2);
        font-size: var(--sb-font-size-meta);
        font-weight: var(--sb-font-weight-strong);
      }
      .white[aria-expanded="true"] {
        background: var(--sb-surface-selected);
      }
      .note {
        margin: 0;
        color: var(--sb-text-secondary);
        font-size: var(--sb-font-size-meta);
        overflow-wrap: break-word;
      }
    `,
  ];

  private isGroup(item: Item): boolean {
    return item.kind === "light_group";
  }

  /** The members that are lights, with what each reports. Never the item itself. */
  private members(item: Item): readonly Member[] {
    if (this.home === undefined) return [];
    const items = modelOf(this.home).items;
    // Until we know which lights ask first, none goes with the others.
    const unread = this.home.settings?.safety === null;
    const out: Member[] = [];
    for (const id of item.members) {
      if (id === item.id || !id.toLowerCase().startsWith("light.")) continue;
      const member = items.get(id);
      const live = member !== undefined && member.report === "live";
      const word = live ? meaning(member) : "unreported";
      const state = word === "on" || word === "off" ? word : null;
      out.push({
        id,
        item: member,
        state,
        callable:
          !unread &&
          state !== null &&
          member !== undefined &&
          id.startsWith("light.") &&
          !member.deliberate,
      });
    }
    return out;
  }

  protected override face(item: Item): Face {
    const t = messagesFor(this.language).cards;
    const on = meaning(item) === "on";
    if (this.isGroup(item)) {
      const members = this.members(item);
      const count = members.filter((member) => member.state === "on").length;
      return {
        icon: on ? "light-on" : "light",
        word: on ? t.common.on : t.common.off,
        tone: on ? "active" : "idle",
        detail: t.lightGroup.count(count, members.length),
      };
    }
    const level = this.brightness(item);
    return {
      icon: on ? "light-on" : "light",
      word: on ? t.common.on : t.common.off,
      tone: on ? "active" : "idle",
      ...(on && level !== null
        ? { detail: t.common.percent(formatNumber(this.language, level)) }
        : {}),
    };
  }

  /** The reported brightness in whole percent, 1 to 100, or null when it is not reported. */
  private brightness(item: Item): number | null {
    const raw = numberAttr(item, "brightness", BRIGHTNESS_LIMITS);
    if (raw === null) return null;
    return Math.max(1, Math.min(100, Math.round((raw / 255) * 100)));
  }

  static override properties = {
    ...ItemCard.properties,
    draft: { state: true },
    whiteOpen: { state: true },
  };
  /** The brightness that a person drags to, for the line above the slider. */
  declare draft: number | null;
  /** The slider of the colour temperature is shown. */
  declare whiteOpen: boolean;

  constructor() {
    super();
    this.draft = null;
    this.whiteOpen = false;
  }

  protected override toggle(item: Item): Toggle {
    const t = messagesFor(this.language).cards;
    const on = meaning(item) === "on";
    if (this.isGroup(item)) {
      const members = this.members(item);
      const callable = members.filter((member) => member.callable);
      const count = members.filter((member) => member.state === "on").length;
      const anyOn = callable.some((member) => member.state === "on");
      return {
        on: count > 0,
        text: t.lightGroup.count(count, members.length),
        press: () =>
          this.switchAll(
            anyOn ? "turn_off" : "turn_on",
            callable.map((member) => member.id),
            members.length - callable.length,
          ),
      };
    }
    const level = this.draft ?? (on ? this.brightness(item) : null);
    const percent = level === null ? null : t.common.percent(formatNumber(this.language, level));
    return {
      on,
      text: percent ?? (on ? t.common.on : t.common.off),
      press: (event) => this.act(event, on ? "turn_off" : "turn_on"),
    };
  }

  /**
   * One slider, also while the lamp is off: then it is empty, and dragging it turns the lamp on. So
   * the card keeps its height. The lamps of a group are cards of their own and not listed here.
   */
  protected override controls(item: Item, usable: boolean): TemplateResult | typeof nothing {
    const t = messagesFor(this.language).cards;
    const quiet = this.isGroup(item)
      ? this.members(item).filter((member) => member.state === null).length
      : 0;
    const note =
      quiet === 0 ? nothing : html`<p class="note">${t.lightGroup.silentCount(quiet)}</p>`;
    if (!canDim(item)) return note;
    const on = meaning(item) === "on";
    const white = on && !this.isGroup(item) ? this.whiteLimits(item) : null;
    const kelvin =
      white === null ? null : numberAttr(item, "color_temp_kelvin", { ...white, whole: true });
    const kelvinText = (value: number) => t.light.kelvin(formatNumber(this.language, value));
    const shown = kelvin === null ? "K" : kelvinText(kelvin);
    return html`<div class="level">
        <snugboard-slider
          plain
          tone=${on && usable ? "accent" : nothing}
          label=${t.light.brightness}
          .min=${1}
          .max=${100}
          .step=${1}
          .value=${on ? this.brightness(item) : null}
          .format=${(value: number) => t.common.percent(formatNumber(this.language, value))}
          .language=${this.language}
          .disabled=${!usable}
          .busy=${this.busy}
          @slider-draft=${(event: CustomEvent<number | null>) => {
            this.draft = event.detail;
          }}
          @slider-commit=${(event: CustomEvent<SliderCommit>) =>
            this.act(event, "turn_on", { brightness_pct: Math.round(event.detail.value) })}
        ></snugboard-slider>
        ${
          white === null
            ? nothing
            : html`<button
                class="btn white"
                type="button"
                aria-label=${`${t.light.colorTemperature}, ${shown}`}
                aria-expanded=${this.whiteOpen ? "true" : "false"}
                aria-disabled=${usable ? "false" : "true"}
                @click=${() => {
                  if (usable) this.whiteOpen = !this.whiteOpen;
                }}
              >${shown}</button>`
        }
      </div>${
        white === null || !this.whiteOpen
          ? nothing
          : html`<snugboard-slider
              label=${t.light.colorTemperature}
              .min=${white.min}
              .max=${white.max}
              .step=${50}
              .value=${kelvin}
              .format=${kelvinText}
              .language=${this.language}
              .disabled=${!usable}
              .busy=${this.busy}
              @slider-commit=${(event: CustomEvent<SliderCommit>) =>
                this.act(event, "turn_on", { color_temp_kelvin: Math.round(event.detail.value) })}
            ></snugboard-slider>`
      }${note}`;
  }

  /** The two limits of the lamp, when it has a colour temperature and the limits make sense. */
  private whiteLimits(item: Item): { min: number; max: number } | null {
    if (!canTuneWhite(item)) return null;
    const min = numberAttr(item, "min_color_temp_kelvin", { ...KELVIN_LIMITS, whole: true });
    const max = numberAttr(item, "max_color_temp_kelvin", { ...KELVIN_LIMITS, whole: true });
    return min !== null && max !== null && min < max ? { min, max } : null;
  }

  /**
   * All callable members, one call each. The card says "Sending" while it runs, and afterwards what
   * the room tile would say: how many did not switch, of how many we have no answer, and how many
   * were left out because they say nothing.
   */
  private async switchAll(
    service: "turn_on" | "turn_off",
    ids: readonly string[],
    silent: number,
  ): Promise<void> {
    const source = this.source;
    if (this.busy || !this.canAct() || source === undefined || ids.length === 0) return;
    const itemId = this.itemId;
    const stillHere = () =>
      this.itemId === itemId &&
      this.home?.connection === "connected" &&
      this.home.freshness === "live";
    this.busy = true;
    // These calls do not go through `act`: they are on their way at once, without a dialog.
    this.sending = true;
    this.say(null);
    const result = await switchLights(
      ids,
      service,
      (action) => this.send(source, action),
      stillHere,
    );
    if (this.itemId !== itemId) return;
    this.busy = false;
    this.sending = false;
    this.say(this.groupSentence(result, silent));
  }

  /**
   * One light of the group, through the shared `runAction` (the one place that calls the source).
   * `switchLights` wants a call that rejects when it failed, so the outcome is turned back into the
   * codes that it reads.
   */
  private async send(source: HomeSource, action: ActionRequest): Promise<void> {
    const outcome = await runAction(source, action);
    if (outcome === "failed") throw { code: "rejected" };
    if (outcome === "unknown") throw { code: "no_answer" };
  }

  private groupSentence(result: LampResult, silent: number): string | null {
    const t = messagesFor(this.language).tile;
    const { failed, unknown, total } = result;
    const parts: string[] = [];
    if (failed > 0 && failed === total) parts.push(t.failed);
    else if (failed > 0) parts.push(t.failedSomeLong(failed, total));
    if (unknown > 0) parts.push(t.noAnswerLong(unknown, total));
    if (silent > 0) parts.push(t.lightsUnavailableLong(silent));
    return parts.length === 0 ? null : parts.join(". ");
  }
}

if (!customElements.get("snugboard-lamp-card")) {
  customElements.define("snugboard-lamp-card", LampCard);
}
