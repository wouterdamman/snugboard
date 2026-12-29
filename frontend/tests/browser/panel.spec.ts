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
