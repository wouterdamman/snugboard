// The one way that a file leaves this page (docs/contracts/2.7b-file-page.md): text that the browser keeps
// as a file on this device. The address is one inside the page, so nothing goes to a server. The check on
// addresses (scripts/html-sinks-lib.mjs) allows the one line below, in this file only, in this form only.

/** Long enough for a browser that reads the address only after the click. */
const KEPT_MS = 60_000;

/** `name` is a word of ours, never data. `at` is a part of the page: some browsers need the link to be in it. */
export function downloadJson(text: string, name: string, at: Node): void {
  const link = document.createElement("a");
  // floor-ok: URL.createObjectURL is in every browser that we support; without it the page shows the text
  link.href = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  link.download = name;
  at.appendChild(link);
  link.click();
  link.remove();
  const address = link.href;
  // floor-ok: the same for revokeObjectURL
  setTimeout(() => URL.revokeObjectURL(address), KEPT_MS);
}
