// The demo page as served by scripts/serve.mjs (needs pnpm build first, like every browser test):
// it renders, it comes with the strict policy, and the policy really blocks an inline script.
import { expect, test } from "./fixtures.ts";

test("the demo page renders the default house with no errors", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  const response = await page.goto("/demo.html");
  expect(response?.status()).toBe(200);
  const policy = response?.headers()["content-security-policy"] ?? "";
  expect(policy).toContain("default-src 'none'");
  expect(policy).toContain("script-src 'self'");
  expect(policy).not.toContain("script-src 'self' 'unsafe-inline'");
  expect(policy).not.toContain("unsafe-eval");
  // The tiles live in a shadow root, so "has text" does not see them: look for the root element.
  await expect(page.locator("#root > *")).not.toHaveCount(0);
  expect(errors).toEqual([]);
});

test("every query option reaches the page without errors", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  for (const search of ["?house=small", "?house=empty", "?house=huge", "?house=nonsense"]) {
    await page.goto(`/demo.html${search}`);
    // The tiles live in a shadow root, so "has text" does not see them: look for the root element.
    await expect(page.locator("#root > *")).not.toHaveCount(0);
  }
  expect(errors).toEqual([]);
});

test("the policy blocks an inline script", async ({ page }) => {
  await page.goto("/demo.html");
  const result = await page.evaluate(
    () =>
      new Promise<string[]>((resolve) => {
        const violations: string[] = [];
        document.addEventListener("securitypolicyviolation", (event) => {
          violations.push(event.violatedDirective);
        });
        const inline = document.createElement("script");
        inline.textContent = "window.__ran = true";
        document.body.appendChild(inline);
        setTimeout(() => resolve(violations), 300);
      }),
  );
  expect(result.join(",")).toContain("script-src");
  expect(
    await page.evaluate(() => (window as unknown as { __ran?: boolean }).__ran),
  ).toBeUndefined();
});

test("an unknown path is a 404", async ({ request }) => {
  const response = await request.get("/package.json");
  expect(response.status()).toBe(404);
});
