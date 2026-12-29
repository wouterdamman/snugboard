// The rest of the card base in a real browser (contract 1.3, sections 6, 7 and 9): the five shared
// notices with a word and an icon each, names that stay text, and pictures that only load through
// localUrl. Any request that leaves the test server fails the test (fixtures.ts).
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "../fixtures.ts";
import { openCards } from "./open.ts";

const NOTICES = ["loading", "offline", "stale", "silent", "empty"];

for (const language of ["en", "nl"]) {
  test(`the five notices each have a word and an icon of their own, in ${language}`, async ({
    page,
    baseURL,
  }) => {
    await openCards(page, baseURL, "black", language);
    const rows = await page.evaluate(() =>
      Array.from(
        document
          .querySelector("snugboard-cards-preview")
          ?.shadowRoot?.querySelectorAll("#notices .sb-notice") ?? [],
      ).map((notice) => ({
        name: notice.getAttribute("data-notice"),
        word: notice.textContent?.trim() ?? "",
        icon: notice.querySelector("path")?.getAttribute("d")?.slice(0, 40) ?? "",
        visible: (notice as HTMLElement).offsetWidth > 0,
      })),
    );
    expect(rows.map((r) => r.name)).toEqual(NOTICES);
    expect(new Set(rows.map((r) => r.word)).size).toBe(5);
    expect(new Set(rows.map((r) => r.icon)).size).toBe(5);
    for (const row of rows) {
      expect(row.word, row.name ?? "").not.toBe("");
      expect(row.icon, row.name ?? "").not.toBe("");
      expect(row.visible).toBe(true);
    }
  });
}

for (const theme of ["black", "grey", "white", "pastel"]) {
  test(`the notices have no accessibility violations in ${theme}`, async ({ page, baseURL }) => {
    await openCards(page, baseURL, theme);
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

test("hostile names stay text, in an element of their own, with an isolated direction", async ({
  page,
  baseURL,
}) => {
  const failed: string[] = [];
  page.on("pageerror", (error) => failed.push(error.message));
  await openCards(page, baseURL);
  const names = [
    "<img src=x onerror=\"document.title='hacked'\">",
    "<script>document.title='hacked'</script>",
    "All doors locked",
    "Lock\u202e dekcol",
    "a\u200bb\u200dc",
    "\u05e9\u05dc\u05d5\u05dd world",
    "x".repeat(100_000),
    "\u202e\u200b",
    null,
    42,
  ];
  await page.evaluate((list) => window.__cards.names(list), names);
  await expect(page.locator("#names .sb-name")).toHaveCount(names.length);
  const shown = await page.evaluate(() =>
    Array.from(
      document
        .querySelector("snugboard-cards-preview")
        ?.shadowRoot?.querySelectorAll("#names .sb-name") ?? [],
    ).map((el) => ({
      text: el.textContent ?? "",
      dir: el.getAttribute("dir"),
      bidi: getComputedStyle(el).unicodeBidi,
      children: el.children.length,
    })),
  );
  expect(shown.map((s) => s.text)).toEqual([
    "<img src=x onerror=\"document.title='hacked'\">",
    "<script>document.title='hacked'</script>",
    "All doors locked",
    "Lock dekcol",
    "abc",
    "\u05e9\u05dc\u05d5\u05dd world",
    "x".repeat(80),
    "Fallback",
    "Fallback",
    "Fallback",
  ]);
  for (const s of shown) {
    expect(s.dir).toBe("auto");
    expect(s.bidi).toBe("isolate");
    expect(s.children, "text only, no element inside a name").toBe(0);
  }
  expect(await page.title()).toBe("Cards preview");
  expect(
    await page.evaluate(
      () =>
        document
          .querySelector("snugboard-cards-preview")
          ?.shadowRoot?.querySelectorAll("#names img, #names script").length,
    ),
  ).toBe(0);
  expect(failed).toEqual([]);
  // the layout holds: no name is wider than the page
  const width = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(width).toBeLessThanOrEqual(0);
});

test("a picture loads only through localUrl: hostile addresses make no request and no image", async ({
  page,
  baseURL,
}) => {
  const requested: string[] = [];
  page.on("request", (request) => requested.push(request.url()));
  // an answer for the good ones, so that nothing 404s noisily
  await page.route("**/local/**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "image/svg+xml",
      body: "<svg xmlns='http://www.w3.org/2000/svg'/>",
    }),
  );
  await page.route("**/api/camera_proxy/**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "image/svg+xml",
      body: "<svg xmlns='http://www.w3.org/2000/svg'/>",
    }),
  );
  await openCards(page, baseURL);
  const good = ["/local/pictures/lamp.svg", "/api/camera_proxy/camera.front_door?token=abc123"];
  const bad = [
    "javascript:alert(1)",
    "http://evil.example/pixel.png",
    "https://evil.example/pixel.png",
    "//evil.example/pixel.png",
    "/\\evil.example/pixel.png",
    "/api/webhook/abc",
    "/api/hassio_ingress/abc/x",
    "/local/../api/webhook/abc",
    "/local/%2e%2e/api/webhook/abc",
    "/local/a%2fb",
    "data:image/svg+xml,<svg onload=alert(1)>",
    "/local/a\tb",
    null,
  ];
  await page.evaluate((list) => window.__cards.pictures(list), [...bad, ...good]);
  await expect(page.locator("#pictures li")).toHaveCount(bad.length + good.length);
  await expect(page.locator("#pictures img[src]")).toHaveCount(good.length);
  await expect.poll(() => requested.some((url) => url.endsWith("lamp.svg"))).toBe(true);
  expect(requested.filter((url) => /evil|webhook|hassio|%2e|alert/.test(url))).toEqual([]);
  // every image has the referrer policy that keeps our address to ourselves
  const policies = await page.evaluate(() =>
    Array.from(
      document
        .querySelector("snugboard-cards-preview")
        ?.shadowRoot?.querySelectorAll("#pictures img[src]") ?? [],
    ).map((img) => img.getAttribute("referrerpolicy")),
  );
  expect(policies).toEqual(Array(good.length).fill("no-referrer"));
});
