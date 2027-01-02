// Whether this device goes to rest (docs/contracts/3.3e-rest.md, section 9). It comes with the files after the first
// drawing. Everywhere but on a tablet on the wall it is one look in the storage of the device: no timer and no file.
import type { RestPage } from "./at-rest.ts";

/** Somebody changed it on this device, in the gear menu. */
export const REST_EVENT = "snugboard-rest";

const isOn = () => {
  try {
    return /"on":true/.test(localStorage.getItem("snugboard.rest") as string);
  } catch {
    return false;
  }
};

const hearing = new WeakSet<HTMLElement>();

export function hearRest(page: RestPage): void {
  const look = () => {
    if (isOn())
      void import("./at-rest.ts").then((file) => file.restOn(page)).catch(() => undefined);
    else page.shadowRoot?.querySelector("snugboard-rest")?.remove();
  };
  if (!hearing.has(page)) page.addEventListener(REST_EVENT, look);
  hearing.add(page);
  look();
}
