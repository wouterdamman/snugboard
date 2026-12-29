// A card whose actions may ask for a code (a lock, an alarm panel). It does one thing on top of
// `ItemCard.act`: it tells the dialog which kind of code to ask for. `act` stays the one way to
// start an action, so the deliberate step and the busy state work as for every card. The code
// itself never passes through the card: the dialog has the field, and takes the code from it.
import type { Item } from "../../data/types.ts";
import type { ActionData } from "../../home/types.ts";
import type { DeliberateDialog, DeliberateOrigin, DeliberateResult } from "./deliberate-dialog.ts";
import type { CodeKind } from "./deliberate-plan.ts";
import { ItemCard } from "./item-card.ts";

/** The dialog of the panel, but every request it gets asks for this kind of code. */
export function dialogWithCode(
  dialog: Pick<DeliberateDialog, "open">,
  code: CodeKind,
): Pick<DeliberateDialog, "open"> {
  // Whatever else `open` takes (another lead adds a third argument, `onSending`) is passed on.
  return {
    open: (request, ...rest) =>
      dialog.open({ ...request, code }, ...(rest as [Parameters<typeof dialog.open>[1]])),
  };
}

export abstract class CodeCard extends ItemCard {
  /** The kind of code this service asks for on this item, or undefined: no field. */
  protected abstract codeFor(item: Item, service: string): CodeKind | undefined;

  protected override act(
    from: Event | DeliberateOrigin,
    service: string,
    data?: ActionData,
    entityId?: string,
  ): Promise<DeliberateResult | undefined> {
    const item = this.currentItem();
    const real = this.dialog;
    const code = item === undefined ? undefined : this.codeFor(item, service);
    if (real === null || code === undefined) return super.act(from, service, data, entityId);
    // `ItemCard.act` reads the dialog once, before its first wait: the wrapper is there for that
    // read only, and the card has its own dialog again at once.
    this.dialog = dialogWithCode(real, code);
    try {
      return super.act(from, service, data, entityId);
    } finally {
      this.dialog = real;
    }
  }
}
