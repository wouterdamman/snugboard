// Whether this device goes to rest (docs/contracts/3.3e-rest.md, section 9). It comes with the files after the first
// drawing. Everywhere but on a tablet on the wall it is one look in the storage of the device: no timer and no file.

/** Once when the page is here. Who turns it on later does that in the gear menu (edit/rest-part.ts). */
export function hearRest(page: HTMLElement): void {
  try {
    if (/"on":true/.test(`${localStorage.getItem("snugboard.rest")}`))
      void import("./at-rest.ts").then((file) => file.restOn(page)).catch(() => undefined);
  } catch {
    // No storage on this device: it does not rest.
  }
}
