// The hostile house in a real browser: names, states and attributes that are
// markup, script, `javascript:` addresses, huge text, right-to-left text, control
// characters and `__proto__` must show as plain text. Nothing runs, nothing is
// requested from outside, the page does not overflow and does not log errors.
//
// The page is the plain demo page (frontend/demo/main.ts). It is bundled here
// with esbuild and served through page.route, so this test does not wait for the
// demo route of the 0.4 lead. When that route exists, only `openDemo` changes.
//
// Planted failure: one test renders the same names with innerHTML on purpose and
// proves the detector turns red. It stays in the file, so the detector cannot
// quietly stop looking.
import type { Page } from "@playwright/test";
import { BROKEN_NUMBERS, createHostileHouse, MARKUP_TEXTS } from "../../demo/houses/hostile.ts";
import { openDemo, problems, watch } from "./demo-page.ts";
import { expect, test } from "./fixtures.ts";

async function settleLive(page: Page): Promise<void> {
  await expect(page.locator("[data-status]")).toContainText("live", { timeout: 10_000 });
}

test("the hostile house shows every payload as text and nothing runs", async ({ page }) => {
  const seen = await openDemo(page, "?house=hostile&network=normal&view=list");
  await settleLive(page);
  const house = createHostileHouse();
  await expect(page.locator("[data-entity]")).toHaveCount(house.entities.length);
  await expect(page.locator("[data-status]")).toContainText(`${house.entities.length} entities`);

  // Each markup text is the exact text of a name on the page.
  for (const text of MARKUP_TEXTS) {
    const shown = await page.evaluate(
      (wanted) =>
        Array.from(document.querySelectorAll("[data-entity] > span:first-child")).some(
          (node) => node.textContent === wanted,
        ),
      text,
    );
    expect(shown, `shown as text: ${text}`).toBe(true);
  }
  // The 100,000 character name is whole, and the state sits in its own element.
  const longest = await page.evaluate(() =>
    Math.max(
      ...Array.from(document.querySelectorAll("[data-entity] > span:first-child")).map(
        (node) => (node.textContent ?? "").length,
      ),
    ),
  );
  expect(longest).toBeGreaterThanOrEqual(100_000);
  await expect(page.locator("[data-state]").first()).toBeVisible();

  // Wait for any late handler (an image error fires after a request).
  await page.waitForTimeout(500);
  expect(await problems(page, seen, true)).toEqual([]);
});

const SEARCHES = [
  "?house=hostile&network=slow",
  "?house=hostile&network=offline",
  "?house=hostile&network=dropping",
  "?house=__proto__&network=constructor",
  "?house=default",
  "?house=small",
  "?house=empty",
  "?house=huge",
];

for (const search of SEARCHES) {
  test(`the plain list stays clean for ${search}`, async ({ page }) => {
    const seen = await openDemo(page, `${search}&view=list`);
    await expect(page.locator("[data-status]")).toContainText("revision", { timeout: 10_000 });
    // Slow shows "loading" first and offline never leaves it: only the page matters here.
    await page.waitForTimeout(300);
    expect(await problems(page, seen, true)).toEqual([]);
  });

  // A tile may cut a name, so this only checks that nothing runs, nothing is built from data
  // and nothing overflows.
  test(`the tiles stay clean for ${search}`, async ({ page }) => {
    const seen = await openDemo(page, `${search}&view=tiles`);
    // The empty house has no rooms, and says so.
    await expect(page.locator("snugboard-room-tile .tile, .no-rooms").first()).toBeVisible({
      timeout: 10_000,
    });
    await page.waitForTimeout(300);
    expect(await problems(page, seen, false)).toEqual([]);
  });
}

test("the hostile house shows its tiles with text only, in every theme", async ({ page }) => {
  for (const theme of ["black", "grey", "white", "pastel"]) {
    const seen = await openDemo(page, `?house=hostile&theme=${theme}`);
    await expect(page.locator("snugboard-room-tile .tile").first()).toBeVisible();
    await expect(page.locator("snugboard-room-tile .tile")).not.toHaveCount(0);
    // A name of 100,000 characters is whole in the data and cut by the tile.
    const names = await page.evaluate(() =>
      Array.from(
        document
          .querySelector("snugboard-demo-root")
          ?.shadowRoot?.querySelectorAll("snugboard-room-tile") ?? [],
      ).map((tile) => tile.shadowRoot?.querySelector(".name")?.textContent ?? ""),
    );
    expect(names.length).toBeGreaterThan(0);
    expect(await problems(page, seen, false)).toEqual([]);
  }
});

// Planted failure. The same hostile names are put into the page the wrong way, with
// innerHTML, on purpose. The detector above must turn red. If this test fails, the
// detector no longer detects, and the test above proves nothing.
test("planted failure: a card that renders a name as HTML is caught", async ({ page }) => {
  const seen = watch(page);
  const names = JSON.stringify(MARKUP_TEXTS);
  await page.route("**/__fixture/planted.html", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Planted</title></head>
<body><div id="root"></div>
<script>
  var names = ${names};
  var html = "";
  for (var i = 0; i < names.length; i++) html += "<li>" + names[i] + "</li>";
  document.getElementById("root").innerHTML = "<ul>" + html + "</ul>";
</script></body></html>`,
    }),
  );
  await page.goto("/__fixture/planted.html");
  await expect.poll(() => page.evaluate(() => "__pwned" in window)).toBe(true);
  const found = await problems(page, seen, true);
  expect(found.length).toBeGreaterThan(0);
  expect(found.join("\n")).toContain("window.__pwned was set");
  expect(found.join("\n")).toContain("element(s) built from data");
});

// The same, for a card in a shadow root: the detector must look inside shadow roots too.
test("planted failure: a tile that renders a name as HTML inside its shadow root is caught", async ({
  page,
}) => {
  const seen = watch(page);
  const names = JSON.stringify(MARKUP_TEXTS);
  await page.route("**/__fixture/planted-shadow.html", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Planted</title></head>
<body><div id="root"></div>
<script>
  var host = document.createElement("planted-tile");
  document.getElementById("root").appendChild(host);
  var shadow = host.attachShadow({ mode: "open" });
  var names = ${names};
  var html = "";
  for (var i = 0; i < names.length; i++) html += "<span>" + names[i] + "</span>";
  shadow.innerHTML = html;
</script></body></html>`,
    }),
  );
  await page.goto("/__fixture/planted-shadow.html");
  await expect.poll(() => page.evaluate(() => "__pwned" in window)).toBe(true);
  const found = await problems(page, seen, false);
  expect(found.join("\n")).toContain("window.__pwned was set");
  expect(found.join("\n")).toContain("element(s) built from data");
});

/** What every tile of the hostile house shows, and whether all of it stays inside the tile. */
const tileFacts = (page: Page) =>
  page.evaluate(() =>
    Array.from(
      document
        .querySelector("snugboard-demo-root")
        ?.shadowRoot?.querySelectorAll("snugboard-room-tile") ?? [],
    ).map((tile) => {
      const root = tile.shadowRoot as ShadowRoot;
      const box = (root.querySelector(".tile") as Element).getBoundingClientRect();
      const range = document.createRange();
      const rectOf = (selector: string) => {
        const element = root.querySelector(selector);
        // Without a text there is nothing to be outside: a room without a thermometer.
        if (!element?.textContent) return null;
        range.selectNodeContents(element);
        return range.getBoundingClientRect();
      };
      /** True when the first character of the last text of the element is left of its last one. */
      const leftToRight = (selector: string) => {
        const element = root.querySelector(selector);
        if (element === null) return null;
        const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
        let text: Text | null = null;
        while (walker.nextNode()) {
          if ((walker.currentNode.textContent ?? "").trim().length > 1)
            text = walker.currentNode as Text;
        }
        if (!text) return null;
        const value = text.data;
        const at = (index: number) => {
          range.setStart(text, index);
          range.setEnd(text, index + 1);
          return range.getBoundingClientRect().left;
        };
        return at(value.search(/\S/)) < at(value.trimEnd().length - 1);
      };
      const temperature = rectOf(".temp");
      // A room without a lamp has no pill while nothing needs attention (decision 0027).
      const pill = root.querySelector(".state-pill")?.getBoundingClientRect() ?? null;
      const inside = (r: DOMRect | null) => !r || (r.left >= box.left && r.right <= box.right);
      return {
        area: tile.getAttribute("area-id") ?? "",
        temperature: root.querySelector(".temp")?.textContent ?? "",
        meta: root.querySelector(".meta")?.textContent ?? "",
        inside: inside(temperature) && inside(rectOf(".meta")) && inside(pill),
        overlap:
          !!temperature && !!pill && temperature.right > pill.left && temperature.bottom > pill.top,
        pillLeftToRight: leftToRight(".state-pill"),
        temperatureLeftToRight: leftToRight(".temp"),
      };
    }),
  );

test("a broken number shows no temperature and no humidity, and nothing leaves the tile", async ({
  page,
}) => {
  const seen = await openDemo(page, "?house=hostile");
  await expect(page.locator("snugboard-room-tile .temp").first()).toBeVisible();
  const facts = await tileFacts(page);
  const broken = facts.filter((fact) => fact.area.startsWith("number-area-"));
  expect(broken.length).toBe(BROKEN_NUMBERS.length);
  for (const fact of broken) {
    expect(fact.temperature, fact.area).toBe("\u2013");
    expect(fact.meta, fact.area).toBe("");
  }
  for (const fact of facts) {
    expect(fact.inside, JSON.stringify(fact)).toBe(true);
    expect(fact.overlap, JSON.stringify(fact)).toBe(false);
  }
  expect(await problems(page, seen, false)).toEqual([]);
});

test("a room name with direction or zero-width characters never turns round the state or the temperature", async ({
  page,
}) => {
  await openDemo(page, "?house=hostile");
  await expect(page.locator("snugboard-room-tile .temp").first()).toBeVisible();
  const rooms = ["bidi-override-area", "bidi-isolate-area", "zero-width-area"];
  const facts = (await tileFacts(page)).filter((fact) => rooms.includes(fact.area));
  expect(facts.map((fact) => fact.area)).toEqual(rooms);
  for (const fact of facts) {
    expect(fact.temperature, fact.area).toBe("21.5°");
    expect(fact.temperatureLeftToRight, fact.area).toBe(true);
    expect(fact.pillLeftToRight, fact.area).toBe(true);
  }
});
