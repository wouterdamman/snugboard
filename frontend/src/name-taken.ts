// What a person sees when the name of the panel element is taken (threat T29). The registration
// throws, which only shows in a console, so a short text in our own words stands on the page, but
// only while the address is ours. No design tokens and no Lit: there is no theme, because there is
// no panel. The colours are the system colours, which follow the scheme of the browser.

/**
 * The two texts, here and not in `i18n/`: the panel is the first file that loads, and the words of
 * `i18n/first.ts` (tiles, notices) would add about 3 kB to it for a message that nearly nobody sees.
 * Every other language gets English.
 */
export const NAME_TAKEN_TEXT = {
  en: 'Snugboard cannot start. Another integration or script on this page already uses the element name "snugboard-panel". Remove it, or report this at the Snugboard project.',
  nl: 'Snugboard kan niet starten. Een andere integratie of een script op deze pagina gebruikt de elementnaam "snugboard-panel" al. Verwijder die, of meld dit bij het Snugboard-project.',
} as const;

/** "nl", "nl-NL" and " NL " are Dutch; anything else, also a value that is not a text, is English. */
export function nameTakenText(lang: unknown): string {
  const primary = typeof lang === "string" ? lang.trim().toLowerCase().split(/[-_]/, 1)[0] : "";
  return primary === "nl" ? NAME_TAKEN_TEXT.nl : NAME_TAKEN_TEXT.en;
}

/** The address of the panel in Home Assistant: `/snugboard` and everything under it, nothing else. */
export function isOurAddress(pathname: string): boolean {
  return pathname === "/snugboard" || pathname.startsWith("/snugboard/");
}

/** Home Assistant tells the page about a new address with this event, and the browser with popstate. */
const ADDRESS_EVENTS = ["location-changed", "popstate"] as const;

/**
 * Puts the alert on the page and keeps it shown while the address is ours. Never throws: it runs in
 * the catch block of the registration, and the registration's own error must still come out.
 */
export function showNameTaken(doc: Document, win: Window): void {
  try {
    const alert = doc.createElement("div");
    alert.setAttribute("role", "alert");
    alert.setAttribute("data-snugboard", "name-taken");
    alert.textContent = nameTakenText(doc.documentElement.lang);
    const style = alert.style;
    style.setProperty("position", "fixed");
    style.setProperty("top", "0");
    style.setProperty("left", "0");
    style.setProperty("right", "0");
    style.setProperty("z-index", "2147483647");
    style.setProperty("box-sizing", "border-box");
    // Relative units and keywords: there are no design tokens here, and no fixed sizes either.
    style.setProperty("padding", "2ch");
    style.setProperty("font", "medium/1.4 system-ui, sans-serif");
    style.setProperty("border-bottom", "medium solid");
    // The older name first: a browser that does not know the newer one keeps it.
    style.setProperty("background", "Window");
    style.setProperty("background", "Canvas");
    style.setProperty("color", "WindowText");
    style.setProperty("color", "CanvasText");
    style.setProperty("color-scheme", "light dark");
    const sync = (): void => {
      style.setProperty("display", isOurAddress(win.location.pathname) ? "block" : "none");
    };
    sync();
    for (const name of ADDRESS_EVENTS) win.addEventListener(name, sync);
    (doc.body ?? doc.documentElement).append(alert);
  } catch {
    // The error of the registration is the one that matters.
  }
}
