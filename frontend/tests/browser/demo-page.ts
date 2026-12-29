// Shared by the browser tests of the demo page: opening it, and the detector that tells whether hostile
// text ran or became markup, which looks inside shadow roots too.
import type { Page } from "@playwright/test";

// The page is served by scripts/serve.mjs at /demo.html with its strict policy (run `pnpm build`
// first). Nothing is stubbed: this is the page `pnpm demo` opens.

export type Watch = { errors: string[]; dialogs: string[] };

export function watch(page: Page): Watch {
  const seen: Watch = { errors: [], dialogs: [] };
  page.on("pageerror", (error) => seen.errors.push(`pageerror: ${error.message}`));
  page.on("console", (message) => {
    if (message.type() === "error") seen.errors.push(`console: ${message.text()}`);
  });
  page.on("dialog", (dialog) => {
    seen.dialogs.push(`${dialog.type()}: ${dialog.message()}`);
    void dialog.dismiss();
  });
  return seen;
}

export async function openDemo(page: Page, search: string): Promise<Watch> {
  const seen = watch(page);
  await page.goto(`/demo.html${search}`);
  return seen;
}

/**
 * Everything that would show that a payload ran or became markup, anywhere on the page, shadow
 * roots included. `strict` is for the plain list, which has no icons, buttons or controls: there
 * any svg, button, form or select is already a sign of data turned into markup.
 */
export async function problems(page: Page, seen: Watch, strict: boolean): Promise<string[]> {
  const found = await page.evaluate((isStrict) => {
    const out: string[] = [];
    const w = window as unknown as { __pwned?: unknown };
    if (w.__pwned !== undefined) out.push("window.__pwned was set");
    const all: Element[] = [];
    const walk = (root: ParentNode) => {
      root.querySelectorAll("*").forEach((element) => {
        all.push(element);
        if (element.shadowRoot) walk(element.shadowRoot);
      });
    };
    walk(document);
    if (all.some((element) => element.id === "injected")) {
      out.push("an element with id injected exists");
    }
    const forbidden = ["IMG", "IFRAME", "OBJECT", "EMBED", "A", "B", "INPUT", "TEXTAREA"];
    if (isStrict) forbidden.push("SVG", "BUTTON", "FORM", "SELECT");
    const built = all.filter((element) => {
      if (element.tagName === "SCRIPT") return false;
      // The page's own empty icon (`data:,`), which stops the favicon request.
      if (element.tagName === "LINK" && element.getAttribute("href") === "data:,") return false;
      // The first files of the page, named by our own build (scripts/build.mjs): only in the head, and
      // only an address with exactly the shape that the build gives.
      if (
        element.tagName === "LINK" &&
        element.parentNode === document.head &&
        element.getAttribute("rel") === "modulepreload" &&
        /^\/chunk-[A-Z0-9]{8}\.js$/.test(element.getAttribute("href") ?? "")
      ) {
        return false;
      }
      if (forbidden.indexOf(element.tagName.toUpperCase()) >= 0) return true;
      if (element.hasAttribute("src") || element.hasAttribute("href")) return true;
      return Array.from(element.attributes).some((attribute) => attribute.name.indexOf("on") === 0);
    });
    if (built.length > 0) out.push(`${built.length} element(s) built from data`);
    for (const element of all) {
      if (element.tagName === "SCRIPT" && !element.getAttribute("src")) {
        out.push("an inline script exists");
      }
    }
    if (document.documentElement.scrollWidth > window.innerWidth) {
      out.push(`page is wider than the window: ${document.documentElement.scrollWidth}`);
    }
    return out;
  }, strict);
  for (const dialog of seen.dialogs) found.push(`dialog: ${dialog}`);
  for (const error of seen.errors) found.push(error);
  return found;
}
