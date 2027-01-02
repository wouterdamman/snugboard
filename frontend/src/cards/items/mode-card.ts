// What a person operates on a charger (docs/contracts/3.3d-energy.md, section 3): a choice with a few options is a row
// of buttons, and everything else is as on every page. So it follows every rule of a control (contract 3.3a).
import { css, type TemplateResult } from "lit";
import { domainKey } from "../../data/kinds.ts";
import type { Item } from "../../data/types.ts";
import { optionsOf } from "../../home/control-data.ts";
import { renderChoice } from "../base/controls.ts";
import type { Face } from "../base/item-card.ts";
import { originOf } from "../base/item-card.ts";
import { ControlCard } from "./control-card.ts";

/** More options than this unfold. */
const FEW = 4;

export class ModeCard extends ControlCard {
  static override styles = [
    ...ControlCard.styles,
    css`
      .row {
        padding: 0;
      }
      .line > [role="group"] {
        flex: 1 1 100%;
      }
      .choice-options > .btn {
        flex: 1 1 0;
      }
      /* The name of the choice is the name of the group for a screen reader. */
      :host([few]) .line > .name,
      .choice-label {
        position: absolute;
        width: var(--sb-line-hairline);
        height: var(--sb-line-hairline);
        padding: 0;
        overflow: hidden;
        clip: rect(0, 0, 0, 0);
      }
    `,
  ];

  /** The card around it says what this is about. */
  protected override sign(_item: Item) {
    return null as never;
  }

  protected override operated(item: Item, face: Face): TemplateResult | null {
    const options = /select$/.test(domainKey(item.entity)) ? optionsOf(item.entity) : [];
    const few = options.length > 0 && options.length <= FEW;
    if (few) this.setAttribute("few", "");
    else this.removeAttribute("few");
    if (!few) return super.operated(item, face);
    const wanted = this.choice.value;
    return renderChoice({
      label: item.name,
      options: options.map((value) => ({ value, label: value })),
      selected: item.entity.state?.value ?? null,
      wanted: wanted === null ? null : (options[wanted] ?? null),
      disabled: !this.canAct(),
      onPick: (value, event) => {
        if (!this.busy) this.choose(options.indexOf(value), options.length, originOf(event));
      },
    });
  }
}

if (!customElements.get("snugboard-mode-card"))
  customElements.define("snugboard-mode-card", ModeCard);
