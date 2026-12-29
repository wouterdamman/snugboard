// The lock card (1.5, contract 1.4 to 1.7, section 4). It shows the state of the lock as Home
// Assistant reports it and offers lock and unlock, and "open the latch" as a control of its own
// when the lock supports it. Every action goes through the deliberate dialog. A lock that asks for
// a code (it has a `code_format`) gets the code field in that dialog. The format is a regular
// expression from the house: we only look whether it is there, and never compile or run it.
import { html, type TemplateResult } from "lit";
import { hasFeature, LOCK_FEATURES } from "../../data/features.ts";
import { meaning } from "../../data/meaning.ts";
import type { Item } from "../../data/types.ts";
import { messagesFor } from "../../i18n/index.ts";
import type { IconName } from "../../icons/icons.ts";
import { CodeCard } from "../base/code-card.ts";
import { type ButtonSpec, renderButtonRow } from "../base/controls.ts";
import type { CodeKind } from "../base/deliberate-plan.ts";
import type { Face, Tone } from "../base/item-card.ts";

type LockState = "locked" | "unlocked" | "locking" | "unlocking" | "jammed" | "open" | "opening";

const LOOK: Readonly<Record<LockState, { icon: IconName; tone: Tone }>> = {
  locked: { icon: "lock", tone: "idle" },
  unlocked: { icon: "lock-open", tone: "active" },
  open: { icon: "lock-open", tone: "active" },
  locking: { icon: "lock-moving", tone: "active" },
  unlocking: { icon: "lock-moving", tone: "active" },
  opening: { icon: "lock-moving", tone: "active" },
  // Jammed is the loudest state of a lock: its own icon, its own word and the alarm tone.
  jammed: { icon: "attention", tone: "alarm" },
};

/** The state, or null when it is not one that Home Assistant defines for a lock. */
function stateOf(item: Item): LockState | null {
  const state = meaning(item);
  return state in LOOK ? (state as LockState) : null;
}

/** A lock asks for a code when its `code_format` is a text that is there. We never read it further. */
export function lockAsksForCode(item: Item): boolean {
  const format = item.entity.state?.attributes.get("code_format");
  return typeof format === "string" && format.length > 0;
}

export class LockCard extends CodeCard {
  protected override codeFor(item: Item, _service: string): CodeKind | undefined {
    // Digits or letters: the house does not say, so the field takes text.
    return lockAsksForCode(item) ? "text" : undefined;
  }

  protected override face(item: Item): Face {
    const t = messagesFor(this.language).cards.lock;
    const state = stateOf(item);
    // A state outside the list is silent for the base, so this is only a net.
    if (state === null)
      return { icon: "silent", word: messagesFor(this.language).notice.silent, tone: "idle" };
    return { icon: LOOK[state].icon, word: t.states[state], tone: LOOK[state].tone };
  }

  protected override controls(item: Item, usable: boolean): TemplateResult {
    const t = messagesFor(this.language).cards.lock;
    const state = stateOf(item);
    // Locked offers unlock, unlocked and open offer lock. While it moves, or when it is jammed, the
    // person decides which way to go, so both are there.
    const lock = state !== "locked";
    const unlock = state !== "unlocked" && state !== "open";
    const specs: ButtonSpec[] = [];
    if (lock) {
      specs.push({
        label: t.lock,
        icon: "lock",
        disabled: !usable,
        onPress: (event) => this.act(event, "lock"),
      });
    }
    if (unlock) {
      specs.push({
        label: t.unlock,
        icon: "lock-open",
        disabled: !usable,
        onPress: (event) => this.act(event, "unlock"),
      });
    }
    if (hasFeature(item, LOCK_FEATURES.open)) {
      specs.push({
        label: t.openLatch,
        disabled: !usable,
        onPress: (event) => this.act(event, "open"),
      });
    }
    return html`${renderButtonRow(specs)}`;
  }
}

if (!customElements.get("snugboard-lock-card")) {
  customElements.define("snugboard-lock-card", LockCard);
}
