import type { Page } from "@playwright/test";

/** Text twice as large, the way that the setting `text_scale` does it: on the element with the theme. */
export async function doubleText(page: Page, host: string): Promise<void> {
  await page.evaluate((selector) => {
    const element = document.querySelector(selector) as HTMLElement;
    element.style.setProperty("--sb-scale", "2");
    // Without this a changed style would make every test with large text pass for nothing.
    const size = getComputedStyle(element).getPropertyValue("--sb-font-size-body");
    if (!/\* 2\)/.test(size)) throw new Error(`the text is not larger: ${size}`);
  }, host);
}
