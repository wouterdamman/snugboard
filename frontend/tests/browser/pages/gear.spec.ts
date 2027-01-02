// The gear menu (docs/contracts/2.3b-gear-menu.md): how the dashboard looks, in the demo with the
// buttons that everybody has.
import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { openDemo, problems } from "../demo-page.ts";
import { expect, test } from "../fixtures.ts";

const shell = (page: Page) => page.locator("snugboard-demo-root");
const menu = (page: Page) => page.locator("snugboard-edit-look");
const bar = (page: Page) => page.locator("snugboard-edit-bar");
const status = (page: Page) => bar(page).getByRole("status");
const done = (page: Page) => bar(page).locator(".main").click();
const cancel = (page: Page) => bar(page).locator(".cancel").click();
/** As a screen reader finds it. */
const choice = (page: Page, name: string) =>
  menu(page)
    .getByRole("radio", { name, exact: true })
    .or(menu(page).getByRole("switch", { name, exact: true }));
/** A colour as the browser draws it. */
const drawn = (page: Page, token: string) =>
  shell(page).evaluate((host, name) => {
    const probe = document.createElement("i");
    probe.style.color = `var(${name})`;
    (host.shadowRoot as ShadowRoot).append(probe);
    const color = getComputedStyle(probe).color;
    probe.remove();
    return color;
  }, token);

async function gear(page: Page) {
  await page.locator(".gear").click();
  await expect(menu(page).locator("fieldset").first()).toBeEnabled();
}

async function open(page: Page, search = "") {
  const seen = await openDemo(page, `?house=default${search}`);
  await expect(page.locator("snugboard-room-tile").first()).toBeVisible();
  await gear(page);
  return seen;
}

test("a choice shows at once on the whole page, and Done keeps it", async ({ page }) => {
  await open(page);
  await expect(page.locator(".page-title")).toHaveText("Settings");
  await expect(page.locator(".page-title")).toBeFocused();
  await expect(choice(page, "As the device")).toBeChecked();
  await expect(shell(page)).toHaveAttribute("data-theme", "black");
  await choice(page, "White").click();
  await expect(shell(page)).toHaveAttribute("data-theme", "white");
  expect(await drawn(page, "--sb-surface-page")).toBe("rgb(242, 242, 247)");
  await done(page);
  await expect(menu(page)).toHaveCount(0);
  await expect(shell(page)).toHaveAttribute("data-theme", "white");
  // Back where it started.
  await expect(page.locator(".gear")).toBeFocused();
  await gear(page);
  await expect(choice(page, "White")).toBeChecked();
});

test("Cancel puts everything back", async ({ page }) => {
  await open(page);
  const accent = await drawn(page, "--sb-accent");
  await choice(page, "Meadow").click();
  await choice(page, "Stronger contrast").click();
  await expect(shell(page)).toHaveAttribute("data-theme", "pastel");
  await cancel(page);
  await expect(shell(page)).toHaveAttribute("data-theme", "black");
  await expect(shell(page)).toHaveAttribute("data-wishes", "");
  expect(await drawn(page, "--sb-accent")).toBe(accent);
});

test("a ready-made scheme fills in the background and the colour, and both can change after it", async ({
  page,
}) => {
  await open(page);
  await choice(page, "Harbour").click();
  await expect(choice(page, "Grey")).toBeChecked();
  await expect(choice(page, "Your own")).toBeChecked();
  await expect(choice(page, "Light blue")).toBeChecked();
  await choice(page, "Black").click();
  await expect(choice(page, "Harbour")).not.toBeChecked();
  expect(await drawn(page, "--sb-accent")).toBe("rgb(79, 179, 232)");
});

test("larger text: twice the size is the end, and nothing falls off the side", async ({ page }) => {
  const seen = await open(page);
  const larger = menu(page).getByRole("button", { name: "Larger text" });
  const title = () =>
    page
      .locator(".page-title")
      .evaluate((one) => Number.parseFloat(getComputedStyle(one).fontSize));
  const normal = await title();
  for (let step = 0; step < 10; step += 1) await larger.click();
  await expect(menu(page).getByText("200%")).toBeVisible();
  await expect(larger).toHaveAttribute("aria-disabled", "true");
  // A press does nothing more, and the focus is not lost.
  await larger.press("Enter");
  await expect(larger).toBeFocused();
  await expect(menu(page).getByText("200%")).toBeVisible();
  expect(await title()).toBeCloseTo(normal * 2, 1);
  expect((await problems(page, seen, false)).filter((one) => /wider/.test(one))).toEqual([]);
  await done(page);
  for (const to of ["home", "lamps", "climate", "security"]) {
    await page.locator(`.nav-item[data-page="${to}"]`).click();
    await expect(page.locator(`.nav-item[data-page="${to}"]`)).toHaveAttribute(
      "aria-current",
      "page",
    );
    await expect(page.locator("snugboard-lazy-cell[aria-busy]")).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), to).toBe(
      0,
    );
  }
});

test("easier to read: contrast, words next to signs, and nothing moves", async ({ page }) => {
  await open(page);
  const muted = await drawn(page, "--sb-text-muted");
  const signs = () =>
    page
      .locator("snugboard-room-tile .unit")
      .evaluateAll((all) => all.filter((one) => one.getBoundingClientRect().width > 4).length);
  await choice(page, "Stronger contrast").click();
  await choice(page, "Words next to signs").click();
  await choice(page, "Less movement").click();
  await expect.poll(() => drawn(page, "--sb-text-muted")).not.toBe(muted);
  await done(page);
  await expect(page.locator("snugboard-room-tile .unit").first()).toBeVisible();
  expect(await signs()).toBeGreaterThan(0);
  // The pencil shakes the rooms, but not now.
  await page.locator(".pencil").click();
  await expect(page.locator("snugboard-edit-home .hide").first()).toBeVisible();
  const moving = () =>
    page.evaluate(
      () =>
        document
          .getAnimations()
          .filter((one) => Number(one.effect?.getComputedTiming().activeDuration) > 0).length,
    );
  expect(await moving()).toBe(0);
});

test("the type of this screen is kept at once, also after Cancel", async ({ page }) => {
  await open(page);
  await choice(page, "Phone").click();
  await expect(page.locator("snugboard-frame")).toHaveAttribute("screen", "phone");
  await expect(status(page)).toContainText("Kept for this device.");
  await cancel(page);
  await gear(page);
  await expect(choice(page, "Phone")).toBeChecked();
  await choice(page, "Automatic").click();
});

test("start again takes everything of this layer away, after Done", async ({ page }) => {
  await open(page, "&settings=example");
  const reset = menu(page).getByRole("button", { name: "Start again", exact: true });
  await choice(page, "Paper").click();
  await expect(shell(page)).toHaveAttribute("data-theme", "white");
  await reset.click();
  await expect(status(page)).toContainText("The changes are gone when you choose Done.");
  await expect(shell(page)).toHaveAttribute("data-theme", "black");
  await expect(reset).toHaveAttribute("aria-disabled", "true");
  await expect(reset).toBeFocused();
  await done(page);
  await expect(menu(page)).toHaveCount(0);
});

test("for everybody: the page shows the house without what is only yours", async ({ page }) => {
  await open(page);
  await choice(page, "White").click();
  await done(page);
  await gear(page);
  await bar(page).getByRole("button", { name: "For everybody" }).click();
  await expect(status(page)).toContainText("The dashboard for everybody");
  await expect(page.locator(".edit-note")).toContainText("as everybody does");
  await expect(shell(page)).toHaveAttribute("data-theme", "black");
  await choice(page, "Grey").click();
  await expect(shell(page)).toHaveAttribute("data-theme", "grey");
  await expect(menu(page).getByRole("button", { name: "Start again for everybody" })).toBeVisible();
  await done(page);
  // A person's own choice is on top again, and "as the device" goes over the house too.
  await expect(shell(page)).toHaveAttribute("data-theme", "white");
  await gear(page);
  await choice(page, "As the device").click();
  await expect(shell(page)).toHaveAttribute("data-theme", "black");
});

test("with the keyboard: arrows choose, Space ticks, and Tab reaches Done", async ({ page }) => {
  await open(page);
  // What Home can be stands on top while nothing of it is on (decision 0056).
  await page.keyboard.press("Tab");
  await expect(menu(page).getByRole("button", { name: "Choose extras" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(choice(page, "Ember")).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(choice(page, "Harbour")).toBeChecked();
  await expect(shell(page)).toHaveAttribute("data-theme", "grey");
  await choice(page, "Less movement").focus();
  await page.keyboard.press("Space");
  await expect(shell(page)).toHaveAttribute("data-wishes", "reduce_motion");
  await bar(page).locator(".main").focus();
  await page.keyboard.press("Enter");
  await expect(page.locator(".gear")).toBeFocused();
});

for (const lang of ["en", "nl"])
  for (const theme of ["black", "grey", "white", "pastel"]) {
    test(`accessible, and large enough for a finger (${lang}, ${theme})`, async ({ page }) => {
      const seen = await open(page, `&lang=${lang}&theme=${theme}`);
      // With a colour of a person's own, so its picker is there too.
      await menu(page).locator('[data-value="meadow"] input').click();
      await menu(page)
        .locator(`input[name="theme"]`)
        .nth(["black", "grey", "white", "pastel"].indexOf(theme) + 1)
        .click();
      await menu(page).locator("summary").click();
      const results = await new AxeBuilder({ page }).analyze();
      expect(results.violations.map((violation) => violation.id)).toEqual([]);
      const small = await menu(page)
        .locator("button, input, summary")
        .evaluateAll((all) =>
          all
            .map((one) => one.getBoundingClientRect())
            .filter((box) => box.width < 44 || box.height < 44)
            .map((box) => `${box.width} x ${box.height}`),
        );
      expect(small).toEqual([]);
      const found = await problems(page, seen, false);
      expect(found.filter((one) => !/element\(s\) built from data/.test(one))).toEqual([]);
    });
  }

test("the tick of a chosen picture has a place of its own, in every group of pictures", async ({
  page,
}) => {
  await page.goto("/demo.html?house=default&lang=en&theme=black");
  await page.locator(".round.gear").click();
  const look = page.locator("snugboard-edit-look");
  await expect(look.locator(".text_scale")).toBeVisible();
  // The largest letters come nearest.
  await look.locator('.text_scale [data-value="200"] input').first().check();
  const groups = await look.locator(".grid").evaluateAll((grids) =>
    grids.map((grid) => ({
      name: grid.className,
      faces: Array.from(grid.querySelectorAll(".face")).map((face) => {
        const picture = face.querySelector(".letters, .mini") as Element;
        // The tick is drawn by the style, so its place is read there.
        const tick = getComputedStyle(face, "::after");
        const top = face.getBoundingClientRect().top + Number.parseFloat(tick.top);
        return {
          chosen: face.parentElement?.querySelector("input")?.checked === true,
          room: picture.getBoundingClientRect().top - top - Number.parseFloat(tick.height),
        };
      }),
    })),
  );
  expect(groups.length).toBe(4);
  const chosen = groups.flatMap(({ faces }) => faces.filter((face) => face.chosen));
  expect(chosen.length).toBeGreaterThanOrEqual(3);
  for (const { room } of chosen) expect(room, JSON.stringify(groups)).toBeGreaterThanOrEqual(4);
});

test("with the colours of the system a switch that is on is another picture than one that is off", async ({
  page,
}) => {
  await page.emulateMedia({ forcedColors: "active" });
  const looks = (place: string) =>
    page
      .locator(place)
      .locator(".flip")
      .first()
      .evaluate((track) => {
        const knob = getComputedStyle(track, "::after");
        const { backgroundColor } = getComputedStyle(track);
        return { track: backgroundColor, knob: knob.backgroundColor, left: knob.left };
      });
  const both = async (place: string) => {
    const box = page.locator(place).getByRole("switch").first();
    await expect(box).not.toBeChecked();
    const off = await looks(place);
    await box.check();
    const on = await looks(place);
    expect(on.track).not.toBe(off.track);
    expect(on.left).not.toBe(off.left);
    // The knob is there in both.
    expect(off.knob).not.toBe(off.track);
    expect(on.knob).not.toBe(on.track);
  };
  await open(page);
  await both("snugboard-edit-look");
  await page.goto("/demo.html?house=default&settings=new&lang=en");
  await page.locator("snugboard-invite .start").click();
  await both("snugboard-edit-setup");
  // The same switch in a room, and on the page of the modules.
  await page.goto("/demo.html?house=default&settings=controls&room=living-room&lang=en");
  await both('snugboard-control-card:has-text("Guests are staying")');
  await page.goto("/demo.html?house=default&settings=none&lang=en");
  await page.locator(".round.gear").click();
  await page.locator("snugboard-edit-look .modules").click();
  await page.locator('snugboard-edit-modules [data-part="greeting"] .part').first().click();
  await both("snugboard-edit-modules");
});
