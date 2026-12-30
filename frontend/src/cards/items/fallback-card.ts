// The fallback card (1.6, contract section 5): everything that no other card expects. It shows the
// icon of the kind, the name, our word for the kind, the state as readable text with its unit, and
// no age (the base draws none for these kinds). It never has a control and says nothing about good
// or bad, except for what the security page counts (glass break, tamper, a siren): that takes its tone
// from `data/security.ts` and says its state first. For the rest: a state that Home Assistant defines gets our word, a moment, a number and unknown text are
// read by `base/state-text.ts`. A device that
// is unavailable, unknown or has no state says "Not reporting" (the base decides, from the report),
// except a button, scene and the like that was not used yet: "Not used yet".
import { domainKey } from "../../data/kinds.ts";
import { meaning } from "../../data/meaning.ts";
import { isWatched, securityLevel } from "../../data/security.ts";
import type { Item } from "../../data/types.ts";
import { messagesFor } from "../../i18n/index.ts";
import { type Face, ItemCard, isWords } from "../base/item-card.ts";
import { KIND_ICONS } from "../base/kind-icons.ts";
import { NOTICE_ICONS } from "../base/notice.ts";
import { stateText } from "../base/state-text.ts";

export { STATE_LIMIT, stateText, UNIT_LIMIT } from "../base/state-text.ts";

export class FallbackCard extends ItemCard {
  /**
   * Any state that Home Assistant reports is readable text here, so only a missing report is silent.
   * Not for what watches over the house: there a text that is no state claims nothing.
   */
  protected override isSilent(item: Item): boolean {
    return item.report !== "live" || (isWatched(item) && meaning(item) === "unreported");
  }

  /**
   * A thing that was not used yet (state `unknown` of a button, a scene and the like) says so in a
   * calm word of our own, also on old data: the card says nothing about its state. Everything else
   * is for the base, so `unavailable` and a missing state still say "Not reporting".
   */
  override describe(item: Item | undefined): Face {
    const notice = this.currentNotice();
    if (item?.report !== "unused" || notice === "loading") return super.describe(item);
    return {
      icon: NOTICE_ICONS.silent,
      word: messagesFor(this.language).cards.common.notUsed,
      tone: "idle",
    };
  }

  /** This card never has a history button: it does not know what its numbers or states mean. */
  protected override hasHistory(): boolean {
    return false;
  }

  protected override face(item: Item): Face {
    const state = stateText(item, this.language);
    const t = messagesFor(this.language);
    // A sensor of no kind of ours is a measurement; the other things of kind "other" are a device.
    const word =
      item.kind === "other" && domainKey(item.entity) === "sensor"
        ? t.cards.fallback.measurement
        : t.kind[item.kind];
    if (isWatched(item)) {
      // What watches over the house says its state first, as loud as the security page finds it.
      const level = securityLevel(item, true);
      const tone = level === "alarm" ? "alarm" : level === "open" ? "attention" : "idle";
      const sign = tone === "idle" ? KIND_ICONS[item.kind] : tone;
      return { icon: sign, word: state, tone, detail: word, known: state };
    }
    // The state is what a person looks for, so it is the strong word and our word for the kind the small
    // one (decision 0027). A number is strong as the detail already.
    if (state !== "" && isWords(state))
      return { icon: KIND_ICONS[item.kind], word: state, tone: "idle", detail: word, known: state };
    return {
      icon: KIND_ICONS[item.kind],
      word,
      tone: "idle",
      detail: state,
      // On old data the state is the last known one, not our word for the kind.
      ...(state === "" ? {} : { known: state }),
    };
  }
}

if (!customElements.get("snugboard-fallback-card")) {
  customElements.define("snugboard-fallback-card", FallbackCard);
}
