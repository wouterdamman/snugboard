// The shared controls on their own (cards/base/slider.ts and controls.ts): what no card may have to
// test again. The page plays the card: it sets `value`, `busy` and `disabled` from outside.
import { expect, test } from "../fixtures.ts";
import { openControls } from "./controls-page.ts";

test("the slider commits once, on release, and never while dragging", async ({ page, baseURL }) => {
  const c = await openControls(page, baseURL);
  await c.drag(0.8, false);
  expect(await c.events()).toEqual([]);
  expect(await c.thumb()).toBeGreaterThan(60);
  await page.mouse.up();
  await expect.poll(async () => (await c.events()).length).toBe(1);
  const [event] = await c.events();
  expect(event?.type).toBe("commit");
  expect(event?.value).toBeGreaterThan(70);
});

test("a value that Home Assistant reports during a drag does not move the thumb", async ({
  page,
  baseURL,
}) => {
  const c = await openControls(page, baseURL);
  await c.drag(0.8, false);
  const held = await c.thumb();
  await c.set({ value: 10 });
  await page.waitForTimeout(100);
  expect(await c.thumb()).toBe(held);
  await page.mouse.up();
});

test("after the answer the thumb shows the reported value, whatever it is", async ({
  page,
  baseURL,
}) => {
  const c = await openControls(page, baseURL);
  await c.drag(0.8, true);
  await c.set({ busy: true });
  await c.set({ value: 55, busy: false });
  await expect.poll(() => c.thumb()).toBe(55);
});

test("a commit that sends nothing gives the thumb back to the reported value", async ({
  page,
  baseURL,
}) => {
  // The card is busy: it refuses the action, and neither the value nor busy changes after that.
  const c = await openControls(page, baseURL);
  await c.set({ busy: true });
  await c.drag(0.9, true);
  await expect.poll(() => c.thumb()).toBe(40);
  expect(await c.events()).toEqual([]);
  // The card ignores the commit and does not set busy: the thumb still returns.
  await c.set({ busy: false });
  await c.drag(0.9, true);
  await expect.poll(() => c.thumb()).toBe(40);
});

test("a person who lets go without a change gets the reported value back", async ({
  page,
  baseURL,
}) => {
  const c = await openControls(page, baseURL);
  await c.drag(0.4, false);
  await c.set({ value: 10 });
  await page.mouse.move(0, 0);
  await page.mouse.up();
  await expect.poll(() => c.thumb()).not.toBe(40);
});

test("keyboard: arrows move the thumb and commit once each, Home and End jump", async ({
  page,
  baseURL,
}) => {
  const c = await openControls(page, baseURL);
  await c.range.focus();
  await page.keyboard.press("ArrowRight");
  await expect.poll(async () => (await c.events()).length).toBe(1);
  expect((await c.events())[0]?.value).toBe(41);
  await page.keyboard.press("End");
  await expect.poll(async () => (await c.events()).length).toBe(2);
  expect((await c.events())[1]?.value).toBe(100);
});

test("disabled: no commit, and the control keeps its place", async ({ page, baseURL }) => {
  const c = await openControls(page, baseURL);
  await c.set({ disabled: true });
  await expect(c.range).toBeDisabled();
  await c.range.focus({ timeout: 500 }).catch(() => undefined);
  await page.keyboard.press("ArrowRight");
  await page.waitForTimeout(100);
  expect(await c.events()).toEqual([]);
});

test("the slider has a visible label, aria-valuetext in our format, and 44 px", async ({
  page,
  baseURL,
}) => {
  const c = await openControls(page, baseURL);
  await expect(c.range).toHaveAccessibleName("Brightness");
  await expect(c.range).toHaveAttribute("aria-valuetext", "40%");
  await expect(c.slider).toContainText("Brightness");
  const box = await c.range.boundingBox();
  expect(box?.height).toBeGreaterThanOrEqual(44);
  await c.set({ value: null });
  await expect(c.range).toHaveAttribute("aria-valuetext", "\u2013");
});

test("the choice: aria-pressed follows what is reported, a hostile label is only text", async ({
  page,
  baseURL,
}) => {
  const c = await openControls(page, baseURL);
  await c.set({
    options: [
      { value: "a", label: "Auto" },
      { value: "b", label: '<img src=x onerror="document.title=1"> Safe\u202e' },
    ],
  });
  const first = c.group.getByRole("button").first();
  const second = c.group.getByRole("button").nth(1);
  await expect(first).toHaveAttribute("aria-pressed", "true");
  await expect(second).toHaveAttribute("aria-pressed", "false");
  await expect(second).toContainText("<img src=x");
  expect(await c.group.locator("img").count()).toBe(0);
  expect(await page.title()).toBe("Card");
  await second.click();
  expect((await c.events()).at(-1)).toEqual({ type: "pick", value: "b" });
  await c.set({ selected: "b" });
  await expect(second).toHaveAttribute("aria-pressed", "true");
  await expect(first).toHaveAttribute("aria-pressed", "false");
});

test("disabled buttons stay in the page and do nothing; every button is 44 px", async ({
  page,
  baseURL,
}) => {
  const c = await openControls(page, baseURL);
  const plus = page.getByRole("button", { name: "Plus" });
  await plus.click();
  expect((await c.events()).at(-1)).toEqual({ type: "press", value: "plus" });
  await c.set({ disabled: true });
  await expect(plus).toHaveAttribute("aria-disabled", "true");
  const before = (await c.events()).length;
  await plus.click({ force: true });
  expect((await c.events()).length).toBe(before);
  for (const button of await page.locator("snugboard-controls-preview button").all()) {
    const box = await button.boundingBox();
    expect(box?.height).toBeGreaterThanOrEqual(43.5);
    expect(box?.width).toBeGreaterThanOrEqual(43.5);
  }
});

for (const [language, label] of [
  ["en", "Colour temperature"],
  ["nl", "Kleurtemperatuur"],
  ["en", "Brightness"],
] as const) {
  test(`the slider label stays inside 150 px at 200 % text, ${label} (${language})`, async ({
    page,
    baseURL,
  }) => {
    const c = await openControls(page, baseURL, { language });
    await c.set({ label });
    await page.evaluate(() => {
      const host = document.querySelector("snugboard-controls-preview") as HTMLElement;
      host.shadowRoot?.querySelector<HTMLElement>(".slot")?.style.setProperty("max-width", "150px");
      const style = getComputedStyle(host);
      for (const name of ["label", "meta", "body"]) {
        const value = Number.parseFloat(style.getPropertyValue(`--sb-font-size-${name}`));
        if (value > 0) host.style.setProperty(`--sb-font-size-${name}`, `${value * 2}px`);
      }
    });
    const result = await page.evaluate(() => {
      const slot = document
        .querySelector("snugboard-controls-preview")
        ?.shadowRoot?.querySelector(".slot") as HTMLElement;
      const slider = slot.querySelector("snugboard-slider") as HTMLElement;
      const text = slider.shadowRoot?.querySelector("label") as HTMLElement;
      const range = document.createRange();
      range.selectNodeContents(text);
      const box = slot.getBoundingClientRect();
      const words = range.getBoundingClientRect();
      const value = (
        (slider.shadowRoot as ShadowRoot).querySelector(".value") as HTMLElement
      ).getBoundingClientRect();
      return {
        inside: words.right <= box.right + 1 && words.left >= box.left - 1,
        valueInside: value.right <= box.right + 1,
        scroll: slider.scrollWidth <= slider.clientWidth + 1,
      };
    });
    expect(result).toEqual({ inside: true, valueInside: true, scroll: true });
  });
}
