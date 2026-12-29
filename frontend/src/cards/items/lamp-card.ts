// The lamp card and the lamp group card (contract 1.4, section 3). A lamp: one button that says what
// it does, and, only while it is on, a brightness slider and a colour temperature slider when the
// lamp has them. A group: "2 of 3 on", one button for all, and a list of the members that each
// switch alone. A group only ever acts on members that are `light.` entities, through
// `switchLights`, and says a partial result as the room tile does. A member that says nothing is
// counted as "not reporting", never as off, and gets no button.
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
import { renderButton, renderButtonRow } from "../base/controls.ts";
import { type Face, ItemCard } from "../base/item-card.ts";
import "../base/slider.ts";
import type { SliderCommit } from "../base/slider.ts";
import { renderName } from "../base/text.ts";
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
      .note {
        margin: var(--sb-space-2) 0 0;
        color: var(--sb-text-secondary);
        font-size: var(--sb-font-size-meta);
        overflow-wrap: break-word;
      }
      .members-label {
        margin: 0 0 var(--sb-space-1);
        color: var(--sb-text-secondary);
        font-size: var(--sb-font-size-meta);
        font-weight: var(--sb-font-weight-strong);
        overflow-wrap: break-word;
      }
      /* One shape for every row: the name and its state word in a column that takes what the
         button leaves, the button beside them. A long name wraps in its column and is never cut. */
      .rows > li {
        display: grid;
        grid-template-columns: minmax(0, 1fr) auto;
        grid-column-gap: var(--sb-space-2);
        align-items: center;
        padding: var(--sb-space-1) 0;
      }
      .rows > li > .sb-name {
        grid-column: 1;
        grid-row: 1;
        margin-right: 0;
        min-width: 0;
        overflow-wrap: anywhere;
        word-break: break-word;
      }
      .rows > li > .btn {
        grid-column: 2;
        grid-row: 1 / span 2;
      }
      .member-state {
        grid-column: 1;
        grid-row: 2;
        min-width: 0;
        overflow-wrap: break-word;
        color: var(--sb-text-secondary);
        font-size: var(--sb-font-size-meta);
      }
      .member-state[data-state="on"] {
        color: var(--sb-text-primary);
        font-weight: var(--sb-font-weight-strong);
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
          state !== null && member !== undefined && id.startsWith("light.") && !member.deliberate,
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

  protected override controls(item: Item, usable: boolean): TemplateResult | typeof nothing {
    return this.isGroup(item) ? this.groupControls(item, usable) : this.lampControls(item, usable);
  }

  private lampControls(item: Item, usable: boolean): TemplateResult {
    const t = messagesFor(this.language).cards;
    const on = meaning(item) === "on";
    return html`${renderButtonRow([
      {
        label: on ? t.common.turnOff : t.common.turnOn,
        icon: "power",
        disabled: !usable,
        onPress: (event) => this.act(event, on ? "turn_off" : "turn_on"),
      },
    ])}${on ? this.sliders(item, usable) : nothing}`;
  }

  private sliders(item: Item, usable: boolean): TemplateResult {
    const t = messagesFor(this.language).cards;
    const white = this.whiteLimits(item);
    return html`${
      canDim(item)
        ? html`<snugboard-slider
            label=${t.light.brightness}
            .min=${1}
            .max=${100}
            .step=${1}
            .value=${this.brightness(item)}
            .format=${(value: number) => t.common.percent(formatNumber(this.language, value))}
            .language=${this.language}
            .disabled=${!usable}
            .busy=${this.busy}
            @slider-commit=${(event: CustomEvent<SliderCommit>) =>
              this.act(event, "turn_on", { brightness_pct: Math.round(event.detail.value) })}
          ></snugboard-slider>`
        : nothing
    }${
      white === null
        ? nothing
        : html`<snugboard-slider
            label=${t.light.colorTemperature}
            .min=${white.min}
            .max=${white.max}
            .step=${50}
            .value=${numberAttr(item, "color_temp_kelvin", { ...white, whole: true })}
            .format=${(value: number) => t.light.kelvin(formatNumber(this.language, value))}
            .language=${this.language}
            .disabled=${!usable}
            .busy=${this.busy}
            @slider-commit=${(event: CustomEvent<SliderCommit>) =>
              this.act(event, "turn_on", { color_temp_kelvin: Math.round(event.detail.value) })}
          ></snugboard-slider>`
    }`;
  }

  /** The two limits of the lamp, when it has a colour temperature and the limits make sense. */
  private whiteLimits(item: Item): { min: number; max: number } | null {
    if (!canTuneWhite(item)) return null;
    const min = numberAttr(item, "min_color_temp_kelvin", { ...KELVIN_LIMITS, whole: true });
    const max = numberAttr(item, "max_color_temp_kelvin", { ...KELVIN_LIMITS, whole: true });
    return min !== null && max !== null && min < max ? { min, max } : null;
  }

  private groupControls(item: Item, usable: boolean): TemplateResult | typeof nothing {
    const t = messagesFor(this.language).cards;
    const members = this.members(item);
    if (members.length === 0) return nothing;
    const callable = members.filter((member) => member.callable);
    const silent = members.filter((member) => member.state === null).length;
    const anyOn = callable.some((member) => member.state === "on");
    return html`${
      callable.length === 0
        ? nothing
        : renderButtonRow([
            {
              label: anyOn ? t.lightGroup.turnAllOff : t.lightGroup.turnAllOn,
              icon: "power",
              disabled: !usable,
              onPress: () =>
                this.switchAll(
                  anyOn ? "turn_off" : "turn_on",
                  callable.map((member) => member.id),
                  silent,
                ),
            },
          ])
    }${silent > 0 ? html`<p class="note">${t.lightGroup.silentCount(silent)}</p>` : nothing}
      <div>
        <p class="members-label" id="members">${t.lightGroup.members}</p>
        <ul class="rows" aria-labelledby="members">
          ${members.map((member) => this.renderMember(member, usable))}
        </ul>
      </div>`;
  }

  private renderMember(member: Member, usable: boolean): TemplateResult {
    const t = messagesFor(this.language).cards;
    const name = member.item?.name ?? member.id;
    const word =
      member.state === "on"
        ? t.common.on
        : member.state === "off"
          ? t.common.off
          : t.lightGroup.memberSilent;
    return html`<li>
      ${renderName(name, t.common.unnamed)}
      <span class="member-state" data-state=${member.state ?? "silent"}>${word}</span>
      ${
        member.callable
          ? renderButton({
              label:
                member.state === "on" ? t.lightGroup.memberOff(name) : t.lightGroup.memberOn(name),
              icon: "power",
              iconOnly: true,
              disabled: !usable,
              onPress: (event) =>
                this.act(
                  event,
                  member.state === "on" ? "turn_off" : "turn_on",
                  undefined,
                  member.id,
                ),
            })
          : nothing
      }
    </li>`;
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
