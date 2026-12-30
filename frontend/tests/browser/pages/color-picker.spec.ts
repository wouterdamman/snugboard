// Our own colour picker in the gear menu (docs/contracts/2.3b-gear-menu.md, section 3).
import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { openDemo, problems } from "../demo-page.ts";
import { doubleText } from "../double-text.ts";
import { expect, test } from "../fixtures.ts";

const picker = (page: Page) => page.locator("snugboard-color-picker");
const ready = (page: Page, name: string) => picker(page).getByRole("radio", { name, exact: true });
const slider = (page: Page, name: string) =>
  picker(page).getByRole("slider", { name, exact: true });
const code = (page: Page) => picker(page).getByRole("textbox");
const news = (page: Page) => picker(page).getByRole("status");
/** The colour of what is on, as the whole page draws it. */
const accent = (page: Page) =>
  page.locator("snugboard-demo-root").evaluate((host) => {
    const probe = document.createElement("i");
    probe.style.color = "var(--sb-accent)";
    (host.shadowRoot as ShadowRoot).append(probe);
    const color = getComputedStyle(probe).color;
    probe.remove();
    return color;
  });
const token = (page: Page, name: string) =>
  page
    .locator("snugboard-demo-root")
    .evaluate((host, one) => getComputedStyle(host).getPropertyValue(one), name);

async function open(page: Page, search = "") {
  const seen = await openDemo(page, `?house=default${search}`);
  await page.locator(".gear").click();
  const own = page.locator('snugboard-edit-look input[name="accent"]').nth(1);
  await expect(own).toBeEnabled();
  await own.click();
  await expect(picker(page)).toBeVisible();
  return seen;
}

test("a ready colour is used at once, and only what is on changes", async ({ page }) => {
  await open(page);
  await expect(ready(page, "Orange")).toBeChecked();
  const before = [await token(page, "--sb-attention"), await token(page, "--sb-alarm")];
  await ready(page, "Light blue").click();
  await expect.poll(() => accent(page)).toBe("rgb(79, 179, 232)");
  await expect(slider(page, "Colour")).toHaveAttribute("aria-valuetext", "Light blue, strong");
  await expect(code(page)).toBeHidden();
  expect([await token(page, "--sb-attention"), await token(page, "--sb-alarm")]).toEqual(before);
  await expect(page.locator('input[type="color"]')).toHaveCount(0);
});

test("with the keyboard: every part has a place, and arrows change the colour", async ({
  page,
}) => {
  await open(page);
  await ready(page, "Orange").focus();
  await page.keyboard.press("ArrowRight");
  await expect(ready(page, "Amber")).toBeChecked();
  await page.keyboard.press("Tab");
  await expect(slider(page, "Colour")).toBeFocused();
  await page.keyboard.press("Home");
  await expect(slider(page, "Colour")).toHaveAttribute("aria-valuetext", "Orange, strong");
  const was = await accent(page);
  for (let press = 0; press < 19; press += 1) await page.keyboard.press("ArrowRight");
  await expect(slider(page, "Colour")).toHaveValue("120");
  await expect(slider(page, "Colour")).toHaveAttribute("aria-valuetext", "Green, strong");
  await expect.poll(() => accent(page)).not.toBe(was);
  await page.keyboard.press("Tab");
  await expect(slider(page, "Soft or strong")).toBeFocused();
  await page.keyboard.press("Home");
  await expect(slider(page, "Soft or strong")).toHaveAttribute("aria-valuetext", "Green, soft");
  // The colour is not lost when it is almost grey.
  await page.keyboard.press("End");
  await expect(slider(page, "Colour")).toHaveValue("120");
  await page.keyboard.press("Tab");
  await expect(picker(page).locator("summary")).toBeFocused();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  await expect(code(page)).toBeFocused();
});

test("red is refused with words, and the slider stays where it was", async ({ page }) => {
  await open(page);
  const color = slider(page, "Colour");
  await ready(page, "Pink").click();
  await color.focus();
  await page.keyboard.press("End");
  await expect(news(page)).toHaveText("Red means alarm here. Choose another colour.");
  await expect(color).toHaveValue("330");
  expect(await accent(page)).toBe("rgb(184, 79, 134)");
  await page.keyboard.press("ArrowRight");
  await expect(color).toHaveValue("335");
  await expect(news(page)).not.toContainText("Red");
  await page.keyboard.press("ArrowRight");
  await expect(color).toHaveValue("335");
  await expect(news(page)).toContainText("Red means alarm here");
  // The stripes are there without colour, and the words that explain them belong to the slider.
  await expect(color).toHaveAccessibleDescription(/striped part is red/);
  expect(await color.evaluate((one) => one.style.getPropertyValue("--track"))).toContain(
    "repeating",
  );
  // A soft red says no alarm.
  await slider(page, "Soft or strong").focus();
  await page.keyboard.press("Home");
  expect(await color.evaluate((one) => one.style.getPropertyValue("--track"))).not.toContain(
    "repeating",
  );
});

test("a code: used when it is a colour, and else it says what is wrong", async ({ page }) => {
  const seen = await open(page);
  await picker(page).locator("summary").click();
  await expect(code(page)).toHaveValue("#ff8a1f");
  const type = async (text: string) => {
    await code(page).fill(text);
    await code(page).press("Enter");
  };
  await type(" 4FB3E8 ");
  await expect.poll(() => accent(page)).toBe("rgb(79, 179, 232)");
  await expect(code(page)).toHaveValue("#4fb3e8");
  await expect(ready(page, "Light blue")).toBeChecked();
  for (const text of ["blue", "#fff", "<img src=x onerror=alert(1)>", "#000000;--sb-alarm:#000"]) {
    await type(text);
    await expect(news(page)).toHaveText(
      "This is not a colour code. Use six digits or letters from a to f.",
    );
    await expect(code(page)).toHaveAttribute("aria-invalid", "true");
    await expect(code(page)).toHaveValue(text);
    expect(await accent(page)).toBe("rgb(79, 179, 232)");
  }
  await type("#ff0000");
  await expect(news(page)).toContainText("Red means alarm here");
  expect(await accent(page)).toBe("rgb(79, 179, 232)");
  // Too dark for a black page: it is used, but lighter, and it says so.
  await type("#000060");
  await expect(news(page)).toHaveText("Changed a little, so it is easy to see.");
  await expect(code(page)).toHaveValue("#000060");
  await expect.poll(() => accent(page)).not.toBe("rgb(79, 179, 232)");
  expect(await accent(page)).not.toBe("rgb(0, 0, 96)");
  const found = await problems(page, seen, false);
  expect(found.filter((one) => !/element\(s\) built from data/.test(one))).toEqual([]);
});

test("a slider that was used follows another choice, also back to the same colour", async ({
  page,
}) => {
  await open(page);
  const color = slider(page, "Colour");
  await color.focus();
  await page.keyboard.press("ArrowRight");
  await expect(color).toHaveValue("35");
  const used = await accent(page);
  await picker(page).locator("summary").click();
  const same = await code(page).inputValue();
  await ready(page, "Blue").click();
  await expect(color).toHaveValue("215");
  await code(page).fill(same);
  await code(page).press("Enter");
  await expect(color).toHaveValue("35");
  expect(await accent(page)).toBe(used);
});

test("a finger slides sideways and scrolls up and down, and a scroll chooses nothing", async ({
  browser,
  viewport,
  baseURL,
}) => {
  const context = await browser.newContext({
    viewport,
    hasTouch: true,
    colorScheme: "dark",
    baseURL: baseURL as string,
  });
  const page = await context.newPage();
  await open(page);
  const color = slider(page, "Colour");
  const client = await context.newCDPSession(page);
  const send = (type: "touchStart" | "touchMove" | "touchEnd", at?: [number, number]) =>
    client.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: at === undefined ? [] : [{ x: at[0], y: at[1] }],
    });
  /** `across` is a part of the width of the slider. */
  const go = async (across: number, dy: number) => {
    const box = await centered();
    const [x, y, dx] = [box.x + box.width * 0.3, box.y + box.height / 2, box.width * across];
    await send("touchStart", [x, y]);
    const seen = new Set<string>();
    for (let step = 1; step <= 10; step += 1) {
      await send("touchMove", [x + (dx * step) / 10, y + (dy * step) / 10]);
      await page.evaluate(() => new Promise((done) => requestAnimationFrame(done)));
      seen.add(await accent(page));
    }
    await send("touchEnd");
    return seen;
  };
  const top = () =>
    page.evaluate(() => {
      let sum = window.scrollY;
      const walk = (root: ParentNode) => {
        for (const one of Array.from(root.querySelectorAll("*"))) {
          sum += one.scrollTop;
          if (one.shadowRoot !== null) walk(one.shadowRoot);
        }
      };
      walk(document);
      return sum;
    });
  /** The slider in the middle, once the page stands still: a swipe goes on for a moment after the finger. */
  const centered = async () => {
    const still = async () => {
      for (let same = 0, last = -1; same < 10; ) {
        await page.evaluate(() => new Promise((done) => requestAnimationFrame(done)));
        const now = await top();
        same = now === last ? same + 1 : 0;
        last = now;
      }
    };
    for (let was = -1, now = -2; now !== was; ) {
      was = now;
      await color.evaluate((one) => one.scrollIntoView({ block: "center" }));
      await still();
      now = await top();
    }
    const box = await color.boundingBox();
    if (box === null) throw new Error("no slider");
    return box;
  };
  await centered();
  const start = await top();
  const was = await accent(page);
  // Up and down: the page moves, and the colour does not, not even for a moment.
  expect([...(await go(0, -150))]).toEqual([was]);
  await expect.poll(top).toBeGreaterThan(start);
  await expect(color).toHaveValue("30");
  expect(await accent(page)).toBe(was);
  // Sideways: the colour follows the finger, and the page stays.
  await centered();
  const before = await top();
  expect((await go(0.3, 4)).size).toBeGreaterThan(2);
  await expect(color).not.toHaveValue("30");
  expect(await top()).toBe(before);
  // A tap chooses too.
  const box = await centered();
  await color.tap({ position: { x: box.width * 0.5, y: box.height / 2 } });
  await expect.poll(async () => Number(await color.inputValue())).toBeGreaterThan(195);
  expect(Number(await color.inputValue())).toBeLessThan(210);
  await context.close();
});

for (const lang of ["en", "nl"])
  for (const theme of ["black", "grey", "white", "pastel"])
    test(`accessible, large enough, and it fits with text twice the size (${lang}, ${theme})`, async ({
      page,
    }) => {
      const seen = await open(page, `&lang=${lang}&theme=${theme}`);
      await picker(page).locator("summary").click();
      await code(page).fill("?");
      await code(page).press("Enter");
      const axe = async () =>
        (await new AxeBuilder({ page }).analyze()).violations.map((violation) => violation.id);
      expect(await axe()).toEqual([]);
      const small = await picker(page)
        .locator("input, summary")
        .evaluateAll(
          (all) =>
            all
              .map((one) => one.getBoundingClientRect())
              .filter((box) => box.width < 44 || box.height < 44).length,
        );
      expect(small).toBe(0);
      await doubleText(page, "snugboard-demo-root");
      expect(await axe()).toEqual([]);
      expect((await problems(page, seen, false)).filter((one) => /wider/.test(one))).toEqual([]);
      const out = await picker(page).evaluate((host) =>
        Array.from((host.shadowRoot as ShadowRoot).querySelectorAll("p, label, strong, input"))
          .filter((one) => one.getBoundingClientRect().right > innerWidth + 1)
          .map((one) => one.textContent),
      );
      expect(out).toEqual([]);
    });

test("with the colours of the system everything is still there", async ({ page }) => {
  await page.emulateMedia({ forcedColors: "active" });
  await open(page);
  const look = await slider(page, "Colour").evaluate((one) => {
    const style = getComputedStyle(one);
    return [style.forcedColorAdjust, style.getPropertyValue("--track").includes("gradient")];
  });
  expect(look).toEqual(["none", true]);
  const colors = await picker(page)
    .locator(".face")
    .evaluateAll((all) => all.map((one) => getComputedStyle(one).backgroundColor));
  expect(new Set(colors).size).toBe(10);
  // Without a colour too, the focus is a ring.
  await ready(page, "Orange").focus();
  await page.keyboard.press("Tab");
  expect(await slider(page, "Colour").evaluate((one) => getComputedStyle(one).outlineStyle)).toBe(
    "solid",
  );
});

for (const scale of [100, 200])
  test(`the ring of the focus touches no words (text of ${scale} %)`, async ({ page }) => {
    await open(page);
    // With the button: the page writes its own size again after every choice.
    const larger = page.getByRole("button", { name: "Larger text" });
    for (let at = 100; at < scale; at += 10) await larger.click();
    for (const name of ["Colour", "Soft or strong"]) {
      await slider(page, name).focus();
      await page.keyboard.press("ArrowRight");
      const room = await slider(page, name).evaluate((input) => {
        const { outlineStyle, outlineWidth, outlineOffset } = getComputedStyle(input);
        const ring = Number.parseFloat(outlineWidth) + Number.parseFloat(outlineOffset);
        const box = input.getBoundingClientRect();
        const words = [input.previousElementSibling, input.nextElementSibling].flatMap((part) => {
          const range = document.createRange();
          range.selectNodeContents(part as Element);
          return Array.from(range.getClientRects());
        });
        const near = words.map((one) => Math.max(box.top - one.bottom, one.top - box.bottom));
        return { style: outlineStyle, ring, near: Math.min(...near), words: words.length };
      });
      expect(await token(page, "--sb-scale")).toBe(String(scale / 100));
      expect(room.style).toBe("solid");
      expect(room.words).toBeGreaterThan(0);
      expect(room.near).toBeGreaterThan(room.ring);
    }
  });
