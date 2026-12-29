// The view "Cards" of the demo (contract 1.4 to 1.7, section 7): every kind of the default house has
// a card, nothing is requested from outside, and a switch works end to end through the demo source.
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "../fixtures.ts";

const VIEW = "/demo.html?view=cards";

test("every kind of the default house is shown, with the demo code on the page", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await page.goto(VIEW);
  await expect(page.locator("snugboard-card").first()).toBeVisible();
  const kinds = await page
    .locator("section[data-kind]")
    .evaluateAll((nodes) => nodes.map((n) => n.getAttribute("data-kind")));
  for (const kind of [
    "light",
    "light_group",
    "switch",
    "cover",
    "garage_door",
    "gate",
    "door",
    "window",
    "motion",
    "temperature",
    "humidity",
    "climate",
    "media",
    "camera",
    "lock",
    "alarm_panel",
    "fan",
    "vacuum",
    "battery",
    "smoke",
    "co",
    "gas",
    "heat",
    "water_leak",
    "valve",
    "siren",
    "other",
  ]) {
    expect(kinds, kind).toContain(kind);
  }
  await expect(page.getByText("1234")).toBeVisible();
  expect(errors).toEqual([]);
});

test("a silent safety device is shown as not reporting, never as fine", async ({ page }) => {
  await page.goto(VIEW);
  for (const section of ["smoke", "water_leak", "lock", "door"]) {
    const silent = page.locator(`section[data-kind="${section}"] .pill`, {
      hasText: "Not reporting",
    });
    await expect(silent.first(), section).toBeVisible();
  }
});

test("a switch works end to end: the card follows the demo source", async ({ page }) => {
  await page.goto(VIEW);
  const plug = page.locator('snugboard-card[item-id="switch.kitchen_plug"]');
  const toggle = plug.getByRole("switch");
  await expect(toggle).toHaveAttribute("aria-checked", "true");
  await expect(toggle).toContainText("On");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", "false");
  await expect(toggle).toContainText("Off");
  await expect(toggle).toHaveAccessibleName(/^Off, switch .* on or off$/);
});

for (const lang of ["en", "nl"]) {
  test(`the view opens in ${lang} without a request to the outside`, async ({ page }) => {
    await page.goto(`${VIEW}&lang=${lang}`);
    await expect(page.locator("snugboard-card").first()).toBeVisible();
    await expect(page.locator("section[data-kind=switch]")).toBeVisible();
  });
}

for (const theme of ["black", "grey", "white", "pastel"]) {
  test(`axe: the whole view has no violations in ${theme}`, async ({ page }) => {
    await page.goto(`${VIEW}&theme=${theme}`);
    await expect(page.locator("snugboard-card").first()).toBeVisible();
    await page.waitForTimeout(300);
    // As high as the page: a control that is half under the floating navigation looks small to axe.
    const size = page.viewportSize();
    const height = await page.evaluate(() => document.documentElement.scrollHeight);
    if (size) await page.setViewportSize({ width: size.width, height });
    await page.waitForTimeout(300);
    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"])
      .analyze();
    const text = results.violations
      .map(
        (v) =>
          `${v.id}: ${v.help} | ${v.nodes.map((n) => n.target.map(String).join(" ")).join(", ")}`,
      )
      .join("\n");
    expect(results.violations, text).toEqual([]);
  });
}

test("the hostile house in the view shows no markup and makes no error", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(`${VIEW}&house=hostile`);
  await expect(page.locator("snugboard-card").first()).toBeVisible();
  await page.waitForTimeout(500);
  const injected = await page.evaluate(
    () => document.querySelectorAll("img[onerror], script:not([type])").length,
  );
  expect(injected).toBe(0);
  expect(errors).toEqual([]);
});

test("the camera and the media player of the demo show their invented pictures", async ({
  page,
}) => {
  await page.goto(VIEW);
  for (const id of ["camera.garden", "media_player.workshop_speaker"]) {
    const picture = page.locator(`snugboard-card[item-id="${id}"] img`);
    await picture.scrollIntoViewIfNeeded();
    await expect
      .poll(() => picture.evaluate((img) => (img as HTMLImageElement).naturalWidth), id)
      .toBeGreaterThan(0);
  }
});
