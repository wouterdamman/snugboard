// The Energy page (docs/contracts/3.3d-energy.md) in the demo: one home of each kind, with invented meters.
import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { doubleText } from "../double-text.ts";
import { expect, test } from "../fixtures.ts";

const at = (settings: string, more = "") =>
  `/demo.html?house=family&settings=${settings}&page=energy${more}`;
const energy = (page: Page) => page.locator("snugboard-energy-page");
const axe = async (page: Page) =>
  expect((await new AxeBuilder({ page }).analyze()).violations.map(({ id }) => id)).toEqual([]);
const overflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
/** Everything that was asked is there. */
const ready = async (page: Page, graph = true) => {
  await expect(energy(page).locator("[aria-busy=true]")).toHaveCount(0);
  if (graph) await expect(page.locator("snugboard-energy-chart")).toBeVisible();
};

/** The large words and numbers of a part, in order. */
const numbers = (page: Page, heading: string) =>
  energy(page)
    .locator("section")
    .filter({ has: page.getByRole("heading", { name: heading, exact: true }) })
    .locator(".three > *")
    .evaluateAll((all) => all.map((one) => (one.textContent ?? "").replace(/\s+/g, " ").trim()));

const HOMES: readonly (readonly [string, readonly string[], readonly string[]])[] = [
  ["energy", ["Sun3.2 kW", "House0.8 kW", "To the grid0.6 kW"], ["Battery", "Charger", "Devices"]],
  ["energy-own", ["Sun3.2 kW", "House0.8 kW", "To the grid0.6 kW"], ["Battery", "Charger"]],
  ["energy-grid", ["House0.8 kW"], []],
  ["energy-meters", [], []],
  ["energy-sun", ["Sun3.2 kW", "House0.8 kW", "To the grid2.4 kW"], ["Devices"]],
  ["energy-battery", ["House0.8 kW", "From the grid1.2 kW"], ["Battery"]],
  ["energy-silent", ["SunNot known", "HouseNot known", "To the grid0.6 kW"], ["Battery"]],
];
const PARTS = { Battery: "Home battery", Charger: "Charger", Devices: "Devices now" };

for (const [settings, now, parts] of HOMES)
  test(`${settings}: what the home has, and nothing else`, async ({ page }) => {
    await page.goto(at(settings, "&lang=en&theme=pastel"));
    await ready(page);
    expect(await numbers(page, "Now")).toEqual(now);
    // Sensors that somebody chose say the power. Without a meter there is no total.
    expect((await numbers(page, "Today")).length > 0).toBe(settings !== "energy-own");
    for (const [part, name] of Object.entries(PARTS))
      if (settings !== "energy-silent")
        await expect(energy(page).getByRole("heading", { name, exact: true })).toHaveCount(
          parts.includes(part) || (settings === "energy-own" && part === "Devices") ? 1 : 0,
        );
    await expect(energy(page).getByRole("link", { name: "Day, month and year" })).toBeVisible();
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    await axe(page);
  });

for (const [width, theme, lang] of [
  [320, "pastel", "nl"],
  [390, "black", "nl"],
  [820, "pastel", "en"],
  [1280, "black", "en"],
  [1920, "black", "nl"],
] as const)
  for (const size of [100, 200])
    test(`Energy at ${width} px, ${theme}, ${size} % text`, async ({ page }, info) => {
      test.skip(info.project.name !== "phone", "sets its own width");
      await page.setViewportSize({ width, height: 900 });
      await page.goto(at("energy", `&theme=${theme}&lang=${lang}`));
      await ready(page);
      if (size === 200) await doubleText(page, "snugboard-demo-root");
      expect(await overflow(page)).toBeLessThanOrEqual(0);
      const small = await page
        .locator("snugboard-energy-page :is(button, a, [role=slider])")
        .evaluateAll((all) =>
          all
            .map((one) => one.getBoundingClientRect())
            .filter(({ width: wide, height }) => wide < 43.9 || height < 43.9),
        );
      expect(small).toEqual([]);
      // No word or number is wider than its card.
      const wide = await energy(page)
        .locator(".box, .three > *")
        .evaluateAll((all) =>
          all
            .filter((box) => {
              const edge = box.getBoundingClientRect().right + 0.5;
              return Array.from(box.querySelectorAll("span, strong, p")).some(
                (one) => one.getBoundingClientRect().right > edge,
              );
            })
            .map((box) => box.textContent?.replace(/\s+/g, " ").trim()),
        );
      expect(wide).toEqual([]);
      await axe(page);
    });

test("everything fits on a wall tablet, also with wider letters", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "sets its own size");
  for (const height of [800, 752])
    for (const font of [null, "Verdana, sans-serif"]) {
      await page.setViewportSize({ width: 1280, height });
      await page.goto(at("energy", "&lang=nl"));
      await ready(page);
      if (font !== null) {
        await page
          .locator("snugboard-demo-root")
          .evaluate(
            (root, family) => (root as HTMLElement).style.setProperty("--sb-font-family", family),
            font,
          );
        await expect(energy(page).locator(".box").first()).toHaveCSS("font-family", font);
      }
      const box = async (selector: string) => {
        const found = await page.locator(selector).first().boundingBox();
        if (found === null) throw new Error(`${selector} is not there`);
        return found;
      };
      const { y, height: high } = await box("snugboard-energy-page");
      const demo = (await box(".bar")).height;
      expect(y + high - demo).toBeLessThan((await box("snugboard-frame .nav-item")).y);
    }
});

test("the parts of the sun are the sun, and the words say where it goes", async ({ page }) => {
  await page.goto(at("energy", "&lang=en"));
  await ready(page);
  const parts = await energy(page).locator(".key li:not([aria-hidden])").allTextContents();
  expect(parts.map((text) => text.replace(/[\d.\s]/g, ""))).toEqual([
    "House",
    "Car",
    "Battery",
    "Grid",
  ]);
  const sum = parts.reduce((all, text) => all + Number(text.replace(/[^\d.]/g, "")), 0);
  expect(sum).toBeCloseTo(3.2, 5);
});

test("the line of the day is read with the keys and with a finger", async ({ page }) => {
  await page.goto(at("energy", "&lang=en"));
  await ready(page);
  const line = page.getByRole("slider", { name: /^Power in the last 24 hours/ });
  const says = () => line.getAttribute("aria-valuetext");
  await line.focus();
  await line.press("Home");
  const first = await says();
  expect(first).toMatch(/^0?1:15 PM/);
  expect(first).toMatch(/Sun.*kW.*House.*kW/);
  await line.press("ArrowRight");
  expect(await says()).not.toBe(first);
  await line.press("End");
  const last = await says();
  const box = await line.boundingBox();
  if (box === null) throw new Error("no line");
  await line.scrollIntoViewIfNeeded();
  await line.click({ position: { x: box.width / 2, y: box.height / 2 } });
  await expect(page.locator("snugboard-energy-chart .tip")).toBeVisible();
  expect(await says()).not.toBe(last);
  // A finger that lets go leaves the words there. A mouse that goes away does not.
  const leave = (pointerType: string) => line.dispatchEvent("pointerleave", { pointerType });
  await leave("touch");
  await expect(page.locator("snugboard-energy-chart .tip")).toBeVisible();
  await leave("mouse");
  await expect(page.locator("snugboard-energy-chart .tip")).toHaveCount(0);
});

test("the charger: a way to charge, and a limit that waits for what is reported", async ({
  page,
}) => {
  await page.goto(at("energy", "&lang=nl"));
  const modes = energy(page).getByRole("group", { name: "Hoe hij laadt" });
  await expect(modes.getByRole("button")).toHaveText(["Uit", "Slim", "Snel"]);
  await modes.getByRole("button", { name: "Snel" }).click();
  await expect(modes.getByRole("button", { name: "Snel" })).toHaveAttribute("aria-pressed", "true");
  const limit = energy(page).locator('snugboard-mode-card[item-id="number.demo_e_limit"]');
  await expect(limit.getByRole("textbox")).toHaveValue(/^80\b/);
  await limit.getByRole("button").last().click();
  await expect(limit.getByRole("textbox")).toHaveValue(/^85\b/);
});

test("a charger that asks first asks", async ({ page }) => {
  await page.goto(at("energy-own", "&lang=nl"));
  const fast = energy(page).getByRole("button", { name: "Snel", exact: true });
  await fast.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Annuleren" }).click();
  await expect(fast).toHaveAttribute("aria-pressed", "false");
  await fast.click();
  // Not "the last one": on a phone the two change places, so that none lies under the first tap.
  await dialog.locator(".confirm").click();
  await expect(fast).toHaveAttribute("aria-pressed", "true");
});

test("the periods open the page of Home Assistant", async ({ page }) => {
  await page.goto(at("energy", "&lang=en"));
  const link = energy(page).getByRole("link", { name: "Day, month and year" });
  await expect(link).toHaveAttribute("href", "/energy");
  // The demo has no such page: it only says what would open.
  const opened = page.evaluate(
    () =>
      new Promise((resolve) =>
        document.addEventListener("demo-link", (event) => resolve((event as CustomEvent).detail), {
          capture: true,
        }),
      ),
  );
  await link.click();
  expect(await opened).toBe("/energy");
  await expect(energy(page)).toBeVisible();
});

test("without meters there is one sentence, and a way to Extras", async ({ page }) => {
  await page.goto(at("energy-none", "&lang=en"));
  await expect(energy(page)).toContainText("There is no meter to show.");
  await axe(page);
  await energy(page).getByRole("button", { name: "Go to Extras" }).click();
  await expect(page.locator("snugboard-edit-modules")).toBeVisible();
});

test("old data keeps its numbers, says until when, and nothing can be pressed", async ({
  page,
}) => {
  await page.goto(at("energy", "&lang=en&network=dropping"));
  await ready(page);
  await expect(energy(page).getByRole("heading", { name: /^Today · until/ })).toBeVisible({
    timeout: 20_000,
  });
  await expect(energy(page).getByText("3.2")).toBeVisible();
  await expect(
    energy(page)
      .getByRole("button", { name: "Fast", exact: true })
      .or(energy(page).getByRole("button", { name: "Snel", exact: true })),
  ).toHaveAttribute("aria-disabled", "true");
  await axe(page);
});

test("without the module there is no page, no place in the bar and no file", async ({ page }) => {
  await page.goto("/demo.html?house=default&page=energy&lang=en");
  await expect(page.getByRole("heading", { level: 1, name: "Page not found" })).toBeVisible();
  await expect(page.locator('.nav-item[data-page="energy"]')).toHaveCount(0);
  expect(await page.evaluate(() => customElements.get("snugboard-energy-page") === undefined)).toBe(
    true,
  );
});

test("with six pages Lamps leaves the bar of a phone, and has a line on Home", async ({
  page,
}, info) => {
  const bar = page.locator(".nav-item");
  const phone = info.project.name === "phone";
  await page.goto("/demo.html?house=family&settings=energy&lang=en");
  await expect(bar).toHaveCount(phone ? 5 : 6);
  const line = page
    .locator("snugboard-home-line[kind=lamps]")
    .getByRole("button", { name: /^Lamps \d+ on$/ });
  await expect(line).toHaveCount(phone ? 1 : 0);
  if (!phone) return;
  // A row as every other: over the full width, 60 px high.
  const room = await page.locator("snugboard-home-line[kind=lamps]").boundingBox();
  const row = await line.boundingBox();
  expect(row?.width).toBe(room?.width);
  expect(row?.height).toBe(60);
  // The place that Home keeps before the file is here is as high: nothing jumps.
  expect(room?.height).toBe(76);
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  await axe(page);
  await line.click();
  await expect(page.getByRole("heading", { level: 1, name: "Lamps" })).toBeVisible();
  await expect(page.locator(".nav-item[aria-current]")).toHaveText("Home");
  // With five nothing changes.
  await page.goto("/demo.html?house=family&settings=modules&lang=en");
  await expect(bar).toHaveCount(5);
  await expect(page.locator('.nav-item[data-page="lamps"]')).toBeVisible();
  await expect(line).toHaveCount(0);
});

test("Extras says in words which way a meter counts, and turns it round", async ({ page }) => {
  await page.goto("/demo.html?house=family&settings=energy&lang=en");
  await page.locator(".round.gear").click();
  await page.locator("snugboard-edit-look .modules").click();
  await page.locator('snugboard-edit-modules [data-part="energy"] .part').first().click();
  const part = page.locator("snugboard-edit-energy");
  await part.locator('[data-part="grid"] .part').click();
  await expect(part).toContainText("From the energy page of Home Assistant");
  await expect(part).toContainText("Now: 0.6 kW to the grid.");
  await part.getByRole("button", { name: "Turn round" }).click();
  await expect(part).toContainText("Now: 0.6 kW from the grid.");
  await expect(part.getByRole("button", { name: "Turn round" })).toBeFocused();
  await part.getByRole("button", { name: "Turn round" }).click();
  await expect(part).toContainText("Now: 0.6 kW to the grid.");
  await axe(page);
  // A meter of the whole house: whether the car is in it is a question, with what comes of it in words.
  await part.locator('[data-part="grid"] .part').click();
  await part.locator('[data-part="home"] .part').click();
  await expect(part.getByRole("switch", { name: /The car is in this meter/ })).toHaveCount(0);
  await part.getByRole("switch", { name: /zonnepanelen/ }).click();
  await expect(part).toContainText(
    "Now: the house uses 1.8 kW, and the car 1.4 kW apart from that.",
  );
  await part.getByRole("switch", { name: /The car is in this meter/ }).click();
  await expect(part).toContainText(
    "Now: the house uses 3.2 kW, and the car 1.4 kW apart from that.",
  );
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  await axe(page);
});

test("the graph takes the room of a high screen, and the page still fits", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "desktop", "it chooses its own sizes");
  const high: number[] = [];
  for (const height of [900, 1080, 1160, 1600]) {
    await page.setViewportSize({ width: 1920, height });
    await page.goto("/demo.html?house=family&settings=energy&page=energy&lang=nl");
    const plot = page.locator("snugboard-energy-chart .plot");
    await expect(plot).toBeVisible();
    high.push((await plot.boundingBox())?.height ?? 0);
    expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBe(height);
  }
  expect(high).toEqual([200, 380, 460, 460]);
});

test("six pages stand in one row on a tablet, and today has its three numbers on one line on a phone", async ({
  page,
}, info) => {
  test.skip(info.project.name === "desktop", "the sizes of a phone and a tablet");
  for (const lang of ["en", "nl"]) {
    await page.goto(`/demo.html?house=family&settings=energy&page=energy&lang=${lang}`);
    await expect(page.locator(".three .middle").first()).toContainText("kWh");
    const tops = (selector: string) =>
      page
        .locator(selector)
        .evaluateAll((all) => new Set(all.map((one) => one.getBoundingClientRect().top)).size);
    expect(await tops(".nav-item")).toBe(1);
    expect(await tops(".three .middle")).toBe(1);
  }
});
