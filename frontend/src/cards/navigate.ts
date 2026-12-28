// How a card asks the page to go somewhere. A card never changes the address itself: it sends this
// event and the root decides. `areaId` is data (hostile input): the receiver looks it up in the
// snapshot and shows "not found" for an id it does not know. It never becomes an address or markup
// as it is.

export const NAVIGATE_EVENT = "snugboard-navigate";

export interface NavigateDetail {
  readonly page: "room";
  readonly areaId: string;
}

declare global {
  interface HTMLElementEventMap {
    "snugboard-navigate": CustomEvent<NavigateDetail>;
  }
}

/** Sent by a card. It bubbles through shadow roots, so the root hears it wherever the card is. */
export function sendNavigate(from: EventTarget, detail: NavigateDetail): void {
  from.dispatchEvent(
    new CustomEvent<NavigateDetail>(NAVIGATE_EVENT, { detail, bubbles: true, composed: true }),
  );
}

/** For the receiver: the detail of the event, or null when it is not a well-formed one. */
export function navigateDetail(event: Event): NavigateDetail | null {
  const detail = (event as CustomEvent<unknown>).detail;
  if (typeof detail !== "object" || detail === null) return null;
  const { page, areaId } = detail as { page?: unknown; areaId?: unknown };
  if (page !== "room" || typeof areaId !== "string") return null;
  return { page, areaId };
}
