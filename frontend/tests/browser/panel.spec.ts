import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";

test("the panel registers and shows its title", async ({ page }) => {
  const failed: string[] = [];
  page.on("pageerror", (error) => failed.push(error.message));
  await page.goto("/");
  await expect(page.locator("snugboard-panel h1")).toHaveText("Home");
  expect(failed).toEqual([]);
});

test("on a narrow screen the panel has a button that opens the menu of Home Assistant", async ({
  page,
}) => {
  await page.goto("/");
  const menu = page.getByRole("button", { name: "Menu of Home Assistant" });
  await expect(page.locator("snugboard-panel h1")).toBeVisible();
  await expect(menu).toHaveCount(0);
  await page.evaluate(() => {
    const panel = document.querySelector("snugboard-panel") as HTMLElement & { narrow: boolean };
    panel.narrow = true;
    // Home Assistant listens above the panel.
    document.body.addEventListener("hass-toggle-menu", () => {
      document.body.dataset.menu = "asked";
    });
  });
  await menu.click();
  await expect(page.locator("body")).toHaveAttribute("data-menu", "asked");
});

test("a page that already uses the element name makes the panel fail loudly", async ({ page }) => {
  const failed: string[] = [];
  page.on("pageerror", (error) => failed.push(error.message));
  await page.addInitScript(() => {
    customElements.define("snugboard-panel", class extends HTMLElement {});
  });
  await page.goto("/");
  await expect.poll(() => failed.length).toBeGreaterThan(0);
  expect(failed.join("\n")).toContain('the custom element "snugboard-panel" is already defined');
  // Not Snugboard's panel: its title is not rendered.
  await expect(page.locator("snugboard-panel h1")).toHaveCount(0);
});

// T29: the name of the element is taken. The error is still thrown (the test above), and a person
// who opens the panel sees our own words, but only while the address is ours.
const TAKEN = "snugboard-panel";
async function takeTheName(page: Page, path: string, lang?: string) {
  await page.addInitScript(
    ({ name, here, language }) => {
      customElements.define(name, class extends HTMLElement {});
      history.replaceState(null, "", here);
      // The page sets its own lang while it is parsed; the scripts of the page run after that.
      if (language) {
        document.addEventListener("readystatechange", () => {
          if (document.readyState === "interactive") document.documentElement.lang = language;
        });
      }
    },
    { name: TAKEN, here: path, language: lang },
  );
}
const alertOf = (page: Page) => page.locator('[role="alert"][data-snugboard="name-taken"]');

test("a taken element name is said in words on the address of the panel", async ({ page }) => {
  const failed: string[] = [];
  page.on("pageerror", (error) => failed.push(error.message));
  await takeTheName(page, "/snugboard/room/kitchen");
  await page.goto("/");
  await expect(alertOf(page)).toBeVisible();
  await expect(alertOf(page)).toContainText("Snugboard cannot start");
  await expect(alertOf(page)).toContainText('"snugboard-panel"');
  await expect(page.locator('[role="alert"]')).toHaveCount(1);
  // The registration still threw.
  expect(failed.join("\n")).toContain("is already defined");
  // Fixed at the top, over the page.
  const box = await alertOf(page).boundingBox();
  expect(box?.y).toBe(0);
  const position = await alertOf(page).evaluate((el) => getComputedStyle(el).position);
  expect(position).toBe("fixed");
});

test("the words of a taken element name follow the language of the document", async ({ page }) => {
  await takeTheName(page, "/snugboard", "nl");
  await page.goto("/");
  await expect(alertOf(page)).toContainText("Snugboard kan niet starten");
  await expect(alertOf(page)).not.toContainText("cannot start");
});

for (const path of ["/", "/snugboardx", "/lovelace/snugboard"]) {
  test(`a taken element name says nothing on ${path}, which is not our address`, async ({
    page,
  }) => {
    await takeTheName(page, path);
    await page.goto("/");
    await expect(alertOf(page)).toBeHidden();
  });
}

test("a taken element name follows the address when Home Assistant navigates", async ({ page }) => {
  await takeTheName(page, "/lovelace/0");
  await page.goto("/");
  await expect(alertOf(page)).toBeHidden();
  const go = (path: string) =>
    page.evaluate((to) => {
      history.pushState(null, "", to);
      window.dispatchEvent(new CustomEvent("location-changed"));
    }, path);
  await go("/snugboard/lamps");
  await expect(alertOf(page)).toBeVisible();
  await go("/config");
  await expect(alertOf(page)).toBeHidden();
  await go("/snugboard");
  await expect(alertOf(page)).toBeVisible();
  // Back and forward give popstate.
  await page.goBack();
  await expect(alertOf(page)).toBeHidden();
  await page.goForward();
  await expect(alertOf(page)).toBeVisible();
});

test("a taken element name is readable in both colour schemes, without a theme", async ({
  page,
}) => {
  await takeTheName(page, "/snugboard");
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto("/");
    await expect(alertOf(page)).toBeVisible();
    const colours = await alertOf(page).evaluate((el) => {
      const style = getComputedStyle(el);
      return { text: style.color, background: style.backgroundColor };
    });
    const luminance = (css: string) => {
      const [r = 0, g = 0, b = 0] = (css.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number);
      const lin = (v: number) => {
        const c = v / 255;
        return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      };
      return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
    };
    const [a, b] = [luminance(colours.text), luminance(colours.background)].sort().reverse();
    const ratio = ((a ?? 0) + 0.05) / ((b ?? 0) + 0.05);
    expect(ratio, `${scheme}: ${colours.text} on ${colours.background}`).toBeGreaterThanOrEqual(7);
    // The background is solid: nothing of the page shows through the text.
    expect(colours.background).not.toMatch(/rgba\(.*, 0\)$/);
  }
});

test("without a taken name there is no alert", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("snugboard-panel h1")).toHaveText("Snugboard");
  await expect(page.locator('[role="alert"][data-snugboard="name-taken"]')).toHaveCount(0);
});

// A `hass` like Home Assistant's, as far as the panel reads it: states, four registries, connected
// and the two calls. The page makes it, so the test needs no Home Assistant. `window.hassStep(name)`
// gives the panel the next `hass` of a story.
const FAKE_HASS = `
  const make = (over) => ({
    connected: true,
    states: {
      "light.lamp": {
        entity_id: "light.lamp", state: "on", attributes: {},
        last_changed: "2026-12-29T10:00:00.000Z", last_updated: "2026-12-29T10:00:00.000Z",
      },
    },
    entities: { "light.lamp": { entity_id: "light.lamp", area_id: "room" } },
    devices: {},
    areas: { room: { area_id: "room", name: "Room" } },
    floors: {},
    callService: () => Promise.resolve({}),
    callWS: () => Promise.resolve(),
    ...over,
  });
  let first;
  const steps = {
    // The registries are still null, as in Home Assistant at first.
    loading: () => make({ entities: null, devices: null, areas: null, floors: null }),
    live: () => (first = make()),
    dropped: () => make({ connected: false, states: first.states }),
    back: () => make({ connected: true, states: first.states }),
    newStates: () => make({ connected: true }),
  };
  window.hassStep = (...names) => {
    const panel = document.querySelector("snugboard-panel");
    for (const name of names) panel.hass = steps[name]();
  };
`;

type Step = "loading" | "live" | "dropped" | "back" | "newStates";

async function step(page: Page, ...names: Step[]) {
  await page.evaluate(
    (list) => (window as never as { hassStep: (...n: string[]) => void }).hassStep(...list),
    names,
  );
}

test("the panel says that it is loading until it has data", async ({ page }) => {
  await page.goto("/");
  const main = page.locator("snugboard-panel snugboard-frame");
  await expect(main).toHaveAttribute("data-freshness", "loading");
  await page.addScriptTag({ content: FAKE_HASS });
  await step(page, "loading");
  await expect(main).toHaveAttribute("data-freshness", "loading");
});

test("the panel reaches live, goes stale when the connection drops and stays stale until new states come", async ({
  page,
}) => {
  const failed: string[] = [];
  page.on("pageerror", (error) => failed.push(error.message));
  await page.goto("/");
  await page.addScriptTag({ content: FAKE_HASS });
  const main = page.locator("snugboard-panel snugboard-frame");
  await step(page, "live");
  await expect(main).toHaveAttribute("data-freshness", "live");
  await step(page, "dropped");
  await expect(main).toHaveAttribute("data-freshness", "stale");
  await step(page, "back");
  await expect(main).toHaveAttribute("data-freshness", "stale");
  await step(page, "newStates");
  await expect(main).toHaveAttribute("data-freshness", "live");
  expect(failed).toEqual([]);
});

test("a drop that is undone in the same moment is still seen", async ({ page }) => {
  await page.goto("/");
  await page.addScriptTag({ content: FAKE_HASS });
  // Three values in one task: Lit would show the panel only the last one.
  await step(page, "live", "dropped", "back");
  await expect(page.locator("snugboard-panel snugboard-frame")).toHaveAttribute(
    "data-freshness",
    "stale",
  );
});

test("a panel that leaves the page and comes back reads its hass again", async ({ page }) => {
  await page.goto("/");
  await page.addScriptTag({ content: FAKE_HASS });
  const main = page.locator("snugboard-panel snugboard-frame");
  await step(page, "live");
  await expect(main).toHaveAttribute("data-freshness", "live");
  await page.evaluate(() => {
    const panel = document.querySelector("snugboard-panel") as HTMLElement;
    const parent = panel.parentElement as HTMLElement;
    panel.remove();
    parent.append(panel);
  });
  await expect(main).toHaveAttribute("data-freshness", "live");
});
