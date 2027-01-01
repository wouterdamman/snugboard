import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./fixtures.ts";
import { openLayout } from "./layout-helpers.ts";

// WCAG 2.0/2.1/2.2 A and AA, plus axe's best-practice rules.
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"];

const FIXTURE_PATH = "/__fixture/unlabelled-button.html";
// An icon-only button with no accessible name. axe must flag it as button-name.
const FIXTURE_BODY = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>Accessibility fixture</title>
  </head>
  <body>
    <main><h1>Fixture</h1><button type="button"><svg viewBox="0 0 24 24"><path d="M0 0h24v24H0z"/></svg></button></main>
  </body>
</html>`;

type Violation = {
  id: string;
  impact?: string | null;
  help: string;
  nodes: { target: unknown[] }[];
};

// One readable line per violation: rule, impact, help text and the failing selectors.
function formatViolations(violations: Violation[]): string {
  if (violations.length === 0) return "no accessibility violations";
  return violations
    .map((v) => {
      const selectors = v.nodes.map((n) => n.target.map(String).join(" ")).join(", ");
      return `${v.id} [impact: ${v.impact ?? "unknown"}] ${v.help} | nodes: ${selectors}`;
    })
    .join("\n");
}

test("the panel has no accessibility violations", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("snugboard-panel h1")).toBeVisible();
  const results = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  expect(results.violations, formatViolations(results.violations)).toEqual([]);
});

test("the scanner reports a button without a name", async ({ page, baseURL }) => {
  await page.route(`${baseURL}${FIXTURE_PATH}`, (route) =>
    route.fulfill({ contentType: "text/html", body: FIXTURE_BODY }),
  );
  await page.goto(FIXTURE_PATH);
  const results = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  expect(results.violations.map((v) => v.id)).toContain("button-name");
});

test("Tab on the panel throws no page error", async ({ page }) => {
  const failed: string[] = [];
  page.on("pageerror", (error) => failed.push(error.message));
  await page.goto("/");
  await expect(page.locator("snugboard-panel h1")).toBeVisible();
  const focusable = await page
    .locator(
      "snugboard-panel a[href], snugboard-panel button, snugboard-panel input, snugboard-panel select, snugboard-panel textarea, snugboard-panel [tabindex]",
    )
    .count();
  test.skip(focusable === 0, "the panel has no focusable element yet");
  await page.keyboard.press("Tab");
  expect(failed).toEqual([]);
});

// The demo page is built on the frame and the grid (1.8), in every theme and at every size of the
// projects (phone, tablet, desktop).
for (const theme of ["black", "grey", "white", "pastel"]) {
  test(`the demo page has no accessibility violations (${theme})`, async ({ page }) => {
    // So high that nothing lies half under the navigation: axe does not know that a person can scroll.
    await page.setViewportSize({ width: page.viewportSize()?.width ?? 390, height: 2400 });
    await page.goto(`/demo.html?theme=${theme}`);
    await expect(page.locator("snugboard-room-tile").first()).toBeVisible();
    await expect(page.locator("snugboard-room-tile .tile").first()).toBeVisible();
    const results = await new AxeBuilder({ page }).withTags(TAGS).analyze();
    expect(results.violations, formatViolations(results.violations)).toEqual([]);
  });
}

// The frame with a header and a navigation, which the demo does not have yet: at the three sizes.
for (const [name, width] of [
  ["phone", 390],
  ["tablet", 820],
  ["desktop", 1440],
] as const) {
  test(`the frame with a header and a navigation has no accessibility violations (${name})`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await openLayout(page, "?nav=1&header=1&tiles=6");
    const results = await new AxeBuilder({ page }).withTags(TAGS).analyze();
    expect(results.violations, formatViolations(results.violations)).toEqual([]);
  });
}
