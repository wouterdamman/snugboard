// The alarm panel card (1.5, contract 1.4 to 1.7, section 4). The mode in words, the arm buttons
// that the panel supports, and disarm. `arming`, `pending` and `disarming` are never drawn as
// armed, `triggered` has the alarm tone, and a state that Home Assistant does not define is "Not
// reporting", never "disarmed". `alarm_trigger` is not offered.
//
// Home Assistant can accept a call and still refuse the code, without a word. After an accepted
// call the card says "Sent" until the state changes, and never "armed" or "disarmed" before the
// panel reports it.
import { html, type PropertyValues, type TemplateResult } from "lit";
import { ALARM_FEATURES, flagAttr, hasFeature } from "../../data/features.ts";
import { meaning } from "../../data/meaning.ts";
import type { Item } from "../../data/types.ts";
import type { ActionData } from "../../home/types.ts";
import { messagesFor } from "../../i18n/index.ts";
import type { IconName } from "../../icons/icons.ts";
import { CodeCard } from "../base/code-card.ts";
import { type ButtonSpec, renderButtonRow } from "../base/controls.ts";
import type { DeliberateOrigin, DeliberateResult } from "../base/deliberate-dialog.ts";
import type { CodeKind } from "../base/deliberate-plan.ts";
import { type Face, ItemCard, type Tone } from "../base/item-card.ts";

type Mode = keyof ReturnType<typeof messagesFor>["cards"]["alarm"]["modes"];

const LOOK: Readonly<Record<Mode, { icon: IconName; tone: Tone }>> = {
  disarmed: { icon: "shield", tone: "idle" },
  armed_home: { icon: "shield-armed", tone: "active" },
  armed_away: { icon: "shield-armed", tone: "active" },
  armed_night: { icon: "shield-armed", tone: "active" },
  armed_vacation: { icon: "shield-armed", tone: "active" },
  armed_custom_bypass: { icon: "shield-armed", tone: "active" },
  // On its way: the panel is not armed yet, or not disarmed yet, and the card says so.
  pending: { icon: "shield", tone: "attention" },
  arming: { icon: "shield", tone: "attention" },
  disarming: { icon: "shield", tone: "attention" },
  triggered: { icon: "alarm", tone: "alarm" },
};

/** The services that arm, with the flag the panel must have for each. */
const ARM: readonly {
  readonly service: string;
  readonly flag: number;
  readonly word: "armHome" | "armAway" | "armNight" | "armVacation" | "armCustom";
}[] = [
  { service: "alarm_arm_home", flag: ALARM_FEATURES.armHome, word: "armHome" },
  { service: "alarm_arm_away", flag: ALARM_FEATURES.armAway, word: "armAway" },
  { service: "alarm_arm_night", flag: ALARM_FEATURES.armNight, word: "armNight" },
  { service: "alarm_arm_vacation", flag: ALARM_FEATURES.armVacation, word: "armVacation" },
  { service: "alarm_arm_custom_bypass", flag: ALARM_FEATURES.armCustomBypass, word: "armCustom" },
];

function modeOf(item: Item): Mode | null {
  const state = meaning(item);
  return state in LOOK ? (state as Mode) : null;
}

/** The kind of code the panel asks for: its `code_format`, when it is one of the two we know. */
export function alarmCodeKind(item: Item): CodeKind | undefined {
  const format = item.entity.state?.attributes.get("code_format");
  return format === "number" || format === "text" ? format : undefined;
}

/** What identifies the state that a call was made on. "Sent" lasts until this is not true any more. */
interface Seen {
  readonly itemId: string;
  readonly value: string;
  readonly changedAt: number | null;
}

function seenOf(item: Item | undefined): Seen | null {
  const state = item?.entity.state;
  if (item === undefined || state === null || state === undefined) return null;
  const at = state.lastChanged;
  return {
    itemId: item.id,
    value: state.value,
    changedAt: typeof at === "number" && Number.isFinite(at) ? at : null,
  };
}

const same = (a: Seen, b: Seen | null): boolean =>
  b !== null && a.itemId === b.itemId && a.value === b.value && a.changedAt === b.changedAt;

export class AlarmCard extends CodeCard {
  static override properties = { ...ItemCard.properties, sent: { state: true } };

  /** A call was accepted on this state and the state has not changed since: say "Sent". */
  declare private sent: boolean;
  private sentOn: Seen | null = null;

  constructor() {
    super();
    this.sent = false;
  }

  protected override codeFor(item: Item, service: string): CodeKind | undefined {
    const kind = alarmCodeKind(item);
    if (kind === undefined) return undefined;
    // Disarming always asks. Arming asks unless the panel says that it needs no code to arm.
    if (service === "alarm_disarm") return kind;
    return flagAttr(item, "code_arm_required") === false ? undefined : kind;
  }

  protected override act(
    from: Event | DeliberateOrigin,
    service: string,
    data?: ActionData,
    entityId?: string,
  ): Promise<DeliberateResult | undefined> {
    const before = seenOf(this.currentItem());
    // A new action, so what the last one said is over.
    if (!this.busy && this.canAct()) this.forgetSent();
    return super.act(from, service, data, entityId).then((result) => {
      // Only a call that was accepted, and only when the panel has not answered already.
      const now = this.currentNotice() === null ? seenOf(this.currentItem()) : null;
      if (result === "done" && before !== null && same(before, now)) {
        this.sentOn = before;
        this.sent = true;
      }
      return result;
    });
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    // On old data and after a reconnect we do not know what the panel did with the call.
    const now = this.currentNotice() === null ? seenOf(this.currentItem()) : null;
    if (this.sentOn !== null && !same(this.sentOn, now)) this.forgetSent();
  }

  private forgetSent(): void {
    this.sentOn = null;
    this.sent = false;
  }

  protected override face(item: Item): Face {
    const mode = modeOf(item);
    // Not one of the states that Home Assistant defines: the base says "Not reporting" first.
    if (mode === null) {
      return { icon: "silent", word: messagesFor(this.language).notice.silent, tone: "idle" };
    }
    const t = messagesFor(this.language).cards.alarm;
    return {
      icon: LOOK[mode].icon,
      word: t.modes[mode],
      tone: LOOK[mode].tone,
      calm: mode.startsWith("armed_"),
    };
  }

  protected override controls(item: Item, usable: boolean): TemplateResult {
    const t = messagesFor(this.language).cards;
    const mode = modeOf(item);
    const specs: ButtonSpec[] = [];
    if (mode === "disarmed") {
      for (const arm of ARM) {
        if (!hasFeature(item, arm.flag)) continue;
        specs.push({
          label: t.alarm[arm.word],
          disabled: !usable,
          onPress: (event) => this.act(event, arm.service),
        });
      }
    } else {
      // Armed, on its way, or triggered: the one thing to do is to disarm.
      specs.push({
        label: t.alarm.disarm,
        disabled: !usable,
        onPress: (event) => this.act(event, "alarm_disarm"),
      });
    }
    return html`${renderButtonRow(specs)}${
      this.sent ? html`<p class="message" role="status">${t.common.sent}</p>` : ""
    }`;
  }
}

if (!customElements.get("snugboard-alarm-card")) {
  customElements.define("snugboard-alarm-card", AlarmCard);
}
