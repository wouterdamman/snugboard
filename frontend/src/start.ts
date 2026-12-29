// The first file for an old browser (threat T36). Home Assistant has two builds of its own page and
// picks one by the browser: the modern one loads the panel itself, the one for old browsers loads
// this small classic script. It looks whether the browser can run the panel. If so it loads the
// panel; if not, or when the panel does not arrive, it says so. Never an empty page.
//
// Built on its own for a much older browser than the rest, without a single import: a file that an
// old browser cannot even read says nothing. So nothing here may be newer than 2015.

const TEXTS = {
  en: {
    old: "This browser is too old for Snugboard. Update the browser or the app, or open Snugboard on another device.",
    missing: "Snugboard could not be loaded. Check the connection and open this page again.",
  },
  nl: {
    old: "Deze browser is te oud voor Snugboard. Werk de browser of de app bij, of open Snugboard op een ander apparaat.",
    missing:
      "Snugboard kon niet worden geladen. Controleer de verbinding en open deze pagina opnieuw.",
  },
} as const;

/**
 * What the panel cannot do without. `BigInt` is not used: it came with Chrome 67, the oldest one we
 * support (decision 0008), and is the simplest sign of it. For Safari there is no such sign: 14 and
 * 15.0 to 15.3 pass, although nobody promises that the panel works there.
 */
const NEEDED = [
  "customElements",
  "ShadowRoot",
  "Map",
  "Promise",
  "fetch",
  "AbortController",
  "BigInt",
] as const;

export function missingFeatures(win: object): string[] {
  const missing: string[] = [];
  for (let i = 0; i < NEEDED.length; i += 1) {
    const name = NEEDED[i];
    if (name !== undefined && !(win as Record<string, unknown>)[name]) missing.push(name);
  }
  return missing;
}

function say(doc: Document, win: Window, what: "old" | "missing"): HTMLElement {
  const dutch = /^nl\b/i.test(doc.documentElement.lang || "");
  const alert = doc.createElement("div");
  alert.setAttribute("role", "alert");
  alert.setAttribute("data-snugboard", what);
  alert.textContent = TEXTS[dutch ? "nl" : "en"][what];
  // Plain CSS that every browser knows. There is no theme here, because there is no panel.
  const looks = [
    ["position", "fixed"],
    ["top", "0"],
    ["left", "0"],
    ["right", "0"],
    ["z-index", "2147483647"],
    ["padding", "2ch"],
    ["font", "medium/1.4 sans-serif"],
    ["border-bottom", "medium solid"],
    ["background", "Window"],
    ["color", "WindowText"],
  ] as const;
  for (const [name, value] of looks) alert.style.setProperty(name, value);
  const sync = () => {
    alert.style.display = /^\/snugboard(\/|$)/.test(win.location.pathname) ? "block" : "none";
  };
  sync();
  win.addEventListener("location-changed", sync);
  win.addEventListener("popstate", sync);
  doc.body.appendChild(alert);
  return alert;
}

const PANEL = "snugboard-panel";
/** As long as a page may take (`PART_TIMEOUT_MS` in app/load-part.ts, which cannot be imported here). */
const LIMIT_MS = 15000;

/** The panel next to this file, with the same version. Empty for an address that is not ours. */
export function panelAddress(src: string): string {
  const parts = /^([^?#]*\/)snugboard-start\.js(\?v=[0-9a-f]{12})?$/.exec(src);
  return parts ? `${parts[1]}snugboard-panel.js${parts[2] ?? ""}` : "";
}

/** `src` is the address of this file; the panel is next to it and has the same version. */
export function start(doc: Document, win: Window, src: string): void {
  if (missingFeatures(win).length > 0) {
    say(doc, win, "old");
    return;
  }
  if (!panelAddress(src) || src.indexOf(`${win.location.origin}/`) !== 0) {
    say(doc, win, "missing");
    return;
  }
  let alert: HTMLElement | undefined;
  // A file can also be empty, cut off or not ours, and `onerror` is silent about that. The only
  // proof that the panel is here is that the browser knows its element.
  const check = () => {
    if (!alert && !win.customElements.get(PANEL)) alert = say(doc, win, "missing");
  };
  const timer = win.setTimeout(check, LIMIT_MS);
  // Later than that is still good: the message goes and the panel is there.
  win.customElements.whenDefined(PANEL).then(() => {
    win.clearTimeout(timer);
    if (alert) doc.body.removeChild(alert);
  });
  const script = doc.createElement("script");
  script.type = "module";
  script.src = panelAddress(src);
  script.onload = check;
  script.onerror = check;
  doc.head.appendChild(script);
}

if (typeof document !== "undefined") {
  // An element with the name "currentScript" in the page takes the place of the real one.
  const own: unknown = document.currentScript;
  start(document, window, own instanceof HTMLScriptElement ? own.src : "");
}
