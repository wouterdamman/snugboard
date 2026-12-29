// The pages in the shell (contract 1.9): the addresses, the navigation, the focus, every state, and what
// happens when a file of our own does not arrive. First in the demo, then in the real panel with a
// stand-in for the part of Home Assistant that owns the address.
import AxeBuilder from "@axe-core/playwright";
import type { Page, Route } from "@playwright/test";
import { openDemo, problems } from "../demo-page.ts";
import { expect, test } from "../fixtures.ts";

const THEMES = ["black", "grey", "white", "pastel"] as const;
const PAGES = [
  { page: "lamps", title: "Lamps", titel: "Lampen", element: "snugboard-kind-page" },
  { page: "climate", title: "Climate", titel: "Klimaat", element: "snugboard-kind-page" },
  { page: "security", title: "Security", titel: "Beveiliging", element: "snugboard-security-page" },
] as const;

const title = (page: Page) => page.locator(".page-title");
// The buttons are slotted into the landmark of the frame, so they are found by their page.
const nav = (page: Page, name: string) => page.locator(`.nav-item[data-page="${name}"]`);

async function axe(page: Page): Promise<void> {
  // As high as the page, so the navigation of a phone rests under it. While it floats, axe sees a
  // half covered control as a small one, but a scroll uncovers it.
  await expect(page.locator("snugboard-lazy-cell[aria-busy]")).toHaveCount(0);
  const size = page.viewportSize();
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  if (size)
    await page.setViewportSize({ width: size.width, height: Math.max(size.height, height) });
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"])
    .analyze();
  const text = results.violations
    .map((v) => `${v.id}: ${v.nodes.map((n) => n.target.map(String).join(" ")).join(", ")}`)
    .join("\n");
  if (size) await page.setViewportSize(size);
  expect(results.violations, text).toEqual([]);
}

test("the navigation opens every page, says which one is open and moves the focus to its title", async ({
  page,
}) => {
  const seen = await openDemo(page, "?house=default");
  await expect(nav(page, "home")).toHaveAttribute("aria-current", "page");
  for (const { page: name, title: words, element } of PAGES) {
    await nav(page, name).click();
    await expect(title(page)).toHaveText(words);
    await expect(title(page)).toBeFocused();
    await expect(page.locator(`${element} snugboard-card`).first()).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`page=${name}`));
    await expect(page.locator("[aria-current]")).toHaveCount(1);
    await expect(nav(page, name)).toHaveAttribute("aria-current", "page");
  }
  await page.goBack();
  await expect(title(page)).toHaveText("Climate");
  await page.goForward();
  await expect(title(page)).toHaveText("Security");
  await page.reload();
  await expect(title(page)).toHaveText("Security");
  await expect(page.locator("snugboard-security-page snugboard-card").first()).toBeVisible();
  // The first page after loading takes no focus.
  await expect(title(page)).not.toBeFocused();
  expect(seen.errors).toEqual([]);
});

test("the navigation never covers the control that has the focus", async ({ page }) => {
  test.setTimeout(90_000);
  for (const { page: name, element } of PAGES) {
    await openDemo(page, `?house=default&page=${name}`);
    await expect(page.locator(`${element} snugboard-card`).first()).toBeVisible();
    let inside = 0;
    const hidden: string[] = [];
    for (const key of ["Tab", "Shift+Tab"]) {
      for (let i = 0; i < 45; i += 1) {
        await page.keyboard.press(key);
        const seen = await page.evaluate(async (tag) => {
          // Two frames: the frame scrolls in the first one.
          await new Promise((done) =>
            requestAnimationFrame(() => requestAnimationFrame(() => done(null))),
          );
          let active = document.activeElement;
          let within = false;
          while (active?.shadowRoot?.activeElement) {
            within = within || active.localName === tag;
            active = active.shadowRoot.activeElement;
          }
          let frame: Element | undefined;
          const walk = (root: ParentNode) => {
            for (const el of Array.from(root.querySelectorAll("*"))) {
              if (el.localName === "snugboard-frame") frame = el;
              if (el.shadowRoot) walk(el.shadowRoot);
            }
          };
          walk(document);
          const bar = (frame as Element | undefined)?.shadowRoot?.querySelector(".nav");
          if (!within || !active || !bar) return null;
          const box = active.getBoundingClientRect();
          const cover = bar.getBoundingClientRect();
          const under =
            box.bottom > cover.top + 1 &&
            box.top < cover.bottom &&
            box.right > cover.left &&
            box.left < cover.right;
          return `${under ? "hidden" : "clear"} ${active.localName}.${active.className} ${active.getAttribute("aria-label") ?? active.textContent}`;
        }, element);
        if (seen === null) continue;
        inside += 1;
        if (seen.startsWith("hidden")) hidden.push(seen);
      }
    }
    expect(hidden, name).toEqual([]);
    expect(inside, name).toBeGreaterThan(20);
  }
});

for (const freshness of ["live", "stale"] as const)
  test(`a room that nobody touches is put in order again only on live data: ${freshness}`, async ({
    page,
  }) => {
    await page.clock.install();
    await openDemo(page, "?house=default&room=living-room");
    await expect(page.locator("snugboard-room-page snugboard-card").first()).toBeAttached();
    // A page of its own with a home of its own: the demo house keeps changing.
    const attention = await page.evaluateHandle(() => {
      const door = (value: string) => ({
        id: "binary_sensor.door",
        domain: "binary_sensor",
        name: "Door",
        deviceId: null,
        areaId: "r",
        hidden: false,
        category: null,
        registered: true,
        iconName: null,
        state: {
          value,
          availability: "available",
          attributes: new Map([["device_class", "door"]]),
          lastChanged: 0,
        },
      });
      const root = document.querySelector("snugboard-demo-root") as unknown as { home: object };
      const home = (value: string, fresh: string) => ({
        ...root.home,
        freshness: fresh,
        connection: "connected",
        floors: new Map(),
        areas: new Map([["r", { id: "r", name: "R", floorId: null }]]),
        entities: new Map([["binary_sensor.door", door(value)]]),
      });
      const own = document.createElement("snugboard-room-page");
      Object.assign(own, { areaId: "r", home: home("off", "live") });
      document.body.append(own);
      return {
        open: (fresh: string) => Object.assign(own, { home: home("on", fresh) }),
        count: () => own.shadowRoot?.querySelectorAll('[data-group="attention"]').length,
      };
    });
    await page.clock.runFor(100);
    await attention.evaluate((own, fresh) => own.open(fresh), freshness);
    await page.clock.runFor(1_000);
    expect(await attention.evaluate((own) => own.count())).toBe(0);
    await page.clock.runFor(6 * 60_000);
    expect(await attention.evaluate((own) => own.count())).toBe(freshness === "live" ? 1 : 0);
  });

for (const theme of THEMES) {
  test(`every page has no accessibility violations in ${theme}`, async ({ page }) => {
    test.setTimeout(60_000);
    for (const { page: name, element } of [
      ...PAGES,
      { page: "loose", element: "snugboard-room-page" },
    ]) {
      await openDemo(page, `?house=default&theme=${theme}&page=${name}`);
      await expect(page.locator(`${element} snugboard-card`).first()).toBeVisible();
      await axe(page);
    }
  });
}

test("in Dutch on a screen of 320 px no word is cut and nothing scrolls sideways", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 256 });
  for (const query of ["", "&room=living-room", ...PAGES.map((p) => `&page=${p.page}`)]) {
    await openDemo(page, `?house=default&lang=nl${query}`);
    await expect(page.locator("snugboard-room-tile .tile, snugboard-card").first()).toBeAttached();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      320,
    );
    const items = page.locator(".nav-item");
    await expect(items).toHaveCount(4);
    for (let i = 0; i < 4; i += 1) {
      const box = await items.nth(i).evaluate((el) => {
        const word = el.querySelector(".word") as HTMLElement;
        const outer = el.getBoundingClientRect();
        const inner = word.getBoundingClientRect();
        return {
          width: outer.width,
          height: outer.height,
          fits: inner.left >= outer.left && inner.right <= outer.right,
        };
      });
      expect(box.width).toBeGreaterThanOrEqual(44);
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.fits, `the word of item ${i} fits`).toBe(true);
    }
  }
  await expect(title(page)).toHaveText("Beveiliging");
});

for (const house of ["hostile", "huge"]) {
  test(`every page of the ${house} house shows names as text only`, async ({ page }) => {
    test.setTimeout(90_000);
    for (const name of [...PAGES.map((p) => p.page), "loose"]) {
      const seen = await openDemo(page, `?house=${house}&page=${name}`);
      await expect(page.locator("snugboard-card").first()).toBeVisible();
      expect(await problems(page, seen, false), name).toEqual([]);
    }
  });
}

test("an address that does not exist says so, never repeats it, and has a way home", async ({
  page,
}) => {
  for (const query of [
    "page=nope",
    "page=__proto__",
    "page=lamps%2Fx",
    "room=",
    "room=__proto__",
  ]) {
    const seen = await openDemo(page, `?house=default&${query}`);
    await expect(title(page)).toHaveText(/^(Page|Room) not found$/);
    await expect(page.locator("snugboard-demo-root")).not.toContainText("__proto__");
    await page.getByRole("button", { name: "Go to the rooms" }).click();
    await expect(title(page)).toHaveText("Home");
    expect(await problems(page, seen, false)).toEqual([]);
  }
});

test("every page says loading, no connection and empty", async ({ page }) => {
  for (const { page: name } of PAGES) {
    await openDemo(page, `?house=default&network=offline&page=${name}`);
    await expect(page.locator("snugboard-demo-root")).toContainText(/Loading|Offline/);
    await expect(page.locator("snugboard-card")).toHaveCount(0);
    await openDemo(page, `?house=empty&page=${name}`);
    await expect(page.locator("snugboard-demo-root")).toContainText(
      /There are no|No doors, locks or detectors/,
    );
  }
  await openDemo(page, "?house=empty");
  await expect(page.locator("snugboard-demo-root")).toContainText("Settings, Areas");
});

test("old data is said once on top of a page and moves nothing", async ({ page }) => {
  test.setTimeout(40_000);
  await openDemo(page, "?house=default&network=dropping&page=security");
  await expect(page.locator("snugboard-security-page snugboard-card").first()).toBeVisible();
  const order = () =>
    page
      .locator("snugboard-security-page section")
      .evaluateAll((all) =>
        all.map(
          (s) =>
            `${s.getAttribute("data-section")}:${s.querySelectorAll("snugboard-lazy-cell").length}`,
        ),
      );
  const before = await order();
  await expect(page.locator(".page-notice")).toHaveText("Old data", { timeout: 20_000 });
  expect(await order()).toEqual(before);
});

test.describe("a file of our own that does not arrive", () => {
  /** What the page asks after the first load. */
  const REST = /\/chunk-[A-Z0-9]{8}\.js$/;

  async function firstFiles(page: Page): Promise<Set<string>> {
    const html = await (await page.request.get("/demo.html")).text();
    return new Set(html.match(/chunk-[A-Z0-9]{8}\.js/g) ?? []);
  }

  const failure = (page: Page) => page.locator(".load-failure");

  test("missing: the home works, the page says so, and Try again brings it", async ({ page }) => {
    const first = await firstFiles(page);
    let gone = true;
    await page.route(REST, (route) =>
      gone && !first.has(route.request().url().split("/").pop() ?? "")
        ? route.fulfill({ status: 404, body: "not found" })
        : route.fallback(),
    );
    await openDemo(page, "?house=default");
    await expect(page.locator("snugboard-room-tile .main").first()).toBeVisible();
    await expect(page.locator(".strip")).toBeVisible();
    await nav(page, "lamps").click();
    await expect(title(page)).toHaveText("Lamps");
    await expect(failure(page)).toContainText("Part of the page could not be loaded.");
    await expect(page.getByRole("button", { name: "Reload the page" })).toBeVisible();
    await axe(page);
    gone = false;
    await page.getByRole("button", { name: "Reload the page" }).click();
    await expect(page.locator("snugboard-kind-page snugboard-card").first()).toBeVisible();
  });

  test("only the confirmation dialog missing: the lock says so, sends nothing, and works after a retry", async ({
    page,
  }) => {
    let gone = true;
    await page.route(REST, async (route) => {
      const answer = await route.fetch();
      const text = await answer.text();
      return gone && text.includes('define("snugboard-deliberate-dialog"')
        ? route.fulfill({ status: 404, body: "not found" })
        : route.fulfill({ response: answer, body: text });
    });
    await openDemo(page, "?house=default&page=security");
    let calls = 0;
    await page.exposeFunction("countCall", () => {
      calls += 1;
    });
    await page.evaluate(() =>
      document.addEventListener("demo-call", () =>
        (window as never as { countCall(): void }).countCall(),
      ),
    );
    const unlock = page
      .locator("snugboard-lock-card")
      .getByRole("button", { name: "Unlock", exact: true })
      .first();
    await expect(unlock).toBeVisible();
    await expect(failure(page)).toHaveCount(0);
    await unlock.click();
    await expect(failure(page)).toBeVisible();
    expect(calls).toBe(0);
    gone = false;
    await page
      .getByRole("button", { name: "Try again" })
      .or(page.getByRole("button", { name: "Reload the page" }))
      .first()
      .click();
    await expect(failure(page)).toHaveCount(0);
    await expect(unlock).toBeVisible();
    await unlock.click();
    await expect(page.locator("snugboard-deliberate-dialog dialog")).toBeVisible();
    expect(calls).toBe(0);
  });

  // A browser keeps such a file until the page is opened again: "Try again" could never work.
  for (const [what, damage] of [
    ["empty", () => ""],
    ["cut off", (text: string) => text.slice(0, text.length / 2)],
    ["throwing", () => "throw new Error('damaged');"],
  ] as const) {
    test(`${what}: only a reload is offered, and it helps`, async ({ page }) => {
      const first = await firstFiles(page);
      let damaged = true;
      await page.route(REST, async (route) => {
        if (!damaged || first.has(route.request().url().split("/").pop() ?? ""))
          return route.fallback();
        const answer = await route.fetch();
        await route.fulfill({ response: answer, body: damage(await answer.text()) });
      });
      await openDemo(page, "?house=default&page=lamps");
      await expect(failure(page)).toBeVisible();
      await expect(page.getByRole("button", { name: "Try again" })).toHaveCount(0);
      damaged = false;
      await page.getByRole("button", { name: "Reload the page" }).click();
      await expect(page.locator("snugboard-kind-page snugboard-lamp-card").first()).toBeVisible();
      await expect(failure(page)).toHaveCount(0);
    });
  }

  /** Holds or changes only the file with this text in it. */
  async function onlyFile(page: Page, mark: string, act: (route: Route) => Promise<void>) {
    await page.route(REST, async (route) => {
      const answer = await route.fetch();
      const text = await answer.text();
      return text.includes(mark) ? act(route) : route.fulfill({ response: answer, body: text });
    });
  }
  const LAMP_FILE = 'define("snugboard-lamp-card"';

  test("only the file of the lamps missing: other cards work, a lamp says what it is, and Try again brings it", async ({
    page,
  }) => {
    let gone = true;
    await onlyFile(page, LAMP_FILE, (route) =>
      gone ? route.fulfill({ status: 404, body: "not found" }) : route.fallback(),
    );
    await openDemo(page, "?house=default&room=living-room");
    await expect(failure(page)).toHaveCount(1);
    await expect(page.locator("snugboard-reading-card").first()).toBeVisible();
    const waiting = page.locator('snugboard-card[item-id="light.living_room_ceiling"] .wait');
    await expect(waiting).toContainText("Living room ceiling");
    await axe(page);
    gone = false;
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(page.locator("snugboard-lamp-card").first()).toBeVisible();
    await expect(waiting).toHaveCount(0);
    await expect(failure(page)).toHaveCount(0);
    await page.unrouteAll({ behavior: "ignoreErrors" });
  });

  test("the file of the Security page missing: said once, and Try again brings the page", async ({
    page,
  }) => {
    let gone = true;
    await onlyFile(page, 'define("snugboard-security-page"', (route) =>
      gone ? route.fulfill({ status: 404, body: "not found" }) : route.fallback(),
    );
    await openDemo(page, "?house=default&page=security");
    await expect(failure(page)).toHaveCount(1);
    await expect(page.locator("snugboard-security-page")).toHaveCount(0);
    gone = false;
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(page.locator("snugboard-security-page .summary")).toBeVisible();
    await expect(failure(page)).toHaveCount(0);
    await page.unrouteAll({ behavior: "ignoreErrors" });
  });

  test("the file of the lamps takes long: the page comes without it, and does not jump", async ({
    page,
  }) => {
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await onlyFile(page, LAMP_FILE, async (route) => {
      await held;
      await route.fallback();
    });
    await openDemo(page, "?house=default&room=living-room");
    const cells = page.locator("snugboard-room-page snugboard-lazy-cell");
    await expect(page.locator("snugboard-card .wait").first()).toContainText("Loading");
    const before = await cells.count();
    release();
    await expect(page.locator("snugboard-lamp-card").first()).toBeVisible();
    await expect(page.locator("snugboard-card .wait")).toHaveCount(0);
    expect(await cells.count()).toBe(before);
    await expect(failure(page)).toHaveCount(0);
    await page.unrouteAll({ behavior: "ignoreErrors" });
  });

  test("never answers: the page says so after fifteen seconds and draws it when it comes after all", async ({
    page,
  }) => {
    const first = await firstFiles(page);
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route(REST, async (route) => {
      if (!first.has(route.request().url().split("/").pop() ?? "")) await held;
      await route.fallback();
    });
    await page.clock.install();
    await openDemo(page, "?house=default&page=lamps");
    await expect(title(page)).toHaveText("Lamps");
    await page.clock.runFor(14_000);
    await expect(failure(page)).toHaveCount(0);
    await page.clock.runFor(2_000);
    await expect(failure(page)).toBeVisible();
    // Asking again would wait for the same answer.
    await expect(failure(page).getByRole("button")).toHaveText(["Reload the page"]);
    release();
    await expect(page.locator("snugboard-kind-page")).toBeVisible();
    await expect(failure(page)).toHaveCount(0);
  });
});

test.describe("the real panel in the address of Home Assistant", () => {
  /** The part of Home Assistant that owns the address, as far as the panel sees it. */
  const STAND_IN = `
    window.calls = [];
    const PREFIX = "/snugboard";
    const state = (id, value, attributes) => ({
      entity_id: id, state: value, attributes: { friendly_name: id.split(".")[1], ...attributes },
      last_changed: "2026-12-29T10:00:00.000Z", last_updated: "2026-12-29T10:00:00.000Z",
    });
    let hass = {
      connected: true, language: "en",
      states: {
        "light.lamp": state("light.lamp", "on"),
        "lock.front": state("lock.front", "locked", { code_format: "^[a-z0-9-]{6,32}$" }),
      },
      entities: { "light.lamp": { entity_id: "light.lamp", area_id: "room" },
        "lock.front": { entity_id: "lock.front", area_id: "room" } },
      devices: {}, areas: { room: { area_id: "room", name: "Room" } }, floors: {},
      callService: (...call) => { window.calls.push(call); return Promise.resolve({}); }, callWS: () => Promise.resolve(),
    };
    const route = () => ({ prefix: PREFIX, path: location.pathname.slice(PREFIX.length) });
    const give = (panel) => { panel.hass = hass; panel.route = route(); panel.narrow = false; panel.panel = {}; };
    let panel = document.querySelector("snugboard-panel");
    give(panel);
    const follow = () => { panel.route = route(); };
    window.addEventListener("location-changed", follow);
    window.addEventListener("popstate", follow);
    window.setThings = (things) => {
      const states = {};
      for (const [id, value, attributes] of things) states[id] = state(id, value, attributes);
      hass = { ...hass, states };
      panel.hass = hass;
    };
    window.replacePanel = () => {
      const next = document.createElement("snugboard-panel");
      give(next); panel.replaceWith(next); panel = next;
    };
  `;

  async function openPanel(page: Page, path: string): Promise<string[]> {
    const failed: string[] = [];
    page.on("pageerror", (error) => failed.push(error.message));
    await page.route(/\/snugboard(\/|\?|$)/, async (route) => {
      if (route.request().resourceType() !== "document") return route.fallback();
      const response = await page.request.get("/");
      await route.fulfill({ response });
    });
    await page.goto(path);
    await page.waitForFunction(() => customElements.get("snugboard-panel") !== undefined);
    await page.addScriptTag({ content: STAND_IN });
    return failed;
  }

  type Thing = readonly [id: string, state: string, attributes?: Record<string, unknown>];
  const setThings = (page: Page, things: readonly Thing[]) =>
    page.evaluate(
      (list) => (window as never as { setThings(t: unknown): void }).setThings(list),
      things,
    );

  test("the line of the home and the sign in the navigation say what needs attention", async ({
    page,
  }) => {
    await openPanel(page, "/snugboard");
    const strip = page.locator(".strip");
    const sign = nav(page, "security").locator(".nav-sign");
    const smoke = (name: string): Thing => [
      `binary_sensor.${name}`,
      "on",
      { device_class: "smoke" },
    ];
    // Calm: nothing at all.
    await setThings(page, [["lock.front", "locked"]]);
    await expect(nav(page, "security")).toBeVisible();
    await expect(strip).toHaveCount(0);
    await expect(sign).toHaveCount(0);
    // Only an alarm.
    await setThings(page, [["lock.front", "locked"], smoke("attic")]);
    await expect(strip.locator(".strip-text")).toHaveText("Alarm: attic");
    await expect(strip).toHaveAttribute("data-state", "alarm");
    await expect(sign).toHaveAttribute("data-state", "alarm");
    await expect(nav(page, "security")).toHaveAccessibleName(/^Security\s?, \S/);
    // Only something that does not report.
    await setThings(page, [["lock.front", "unavailable"]]);
    await expect(strip.locator(".strip-text")).toHaveText("1 thing is not reporting.");
    await expect(strip).toHaveAttribute("data-state", "attention");
    await expect(sign).toHaveAttribute("data-state", "attention");
    // Three names, and a number for the rest; exactly three names have no number.
    await setThings(page, ["a", "b", "c"].map(smoke));
    await expect(strip.locator("strong")).toHaveText("Alarm: a, b, c");
    await setThings(page, ["a", "b", "c", "d", "e"].map(smoke));
    await expect(strip.locator("strong")).toHaveText("Alarm: a, b, c +2");
    // All three at once, the alarm first.
    await setThings(page, [
      ["lock.front", "unlocked"],
      ["lock.side", "unavailable"],
      smoke("attic"),
    ]);
    await expect(strip.locator(".strip-text > *")).toHaveText([
      "Alarm: attic",
      "Needs a look: front",
      "1 thing is not reporting.",
    ]);
    await strip.click();
    await expect(title(page)).toHaveText("Security");
  });

  test("an address is written only under the place that Home Assistant gave the panel", async ({
    page,
  }) => {
    const failed = await openPanel(page, "/snugboard");
    await expect(title(page)).toHaveText("Home");
    for (const prefix of ["", "/", "//other.invalid", "/a/b", "/snugboard?x=", "snugboard", 7]) {
      await page.evaluate((value) => {
        const panel = document.querySelector("snugboard-panel") as unknown as { route: unknown };
        panel.route = { prefix: value, path: "" };
      }, prefix);
      const before = await page.evaluate(() => history.length);
      await nav(page, "lamps").click();
      expect(new URL(page.url()).pathname + new URL(page.url()).search).toBe("/snugboard");
      expect(await page.evaluate(() => history.length)).toBe(before);
    }
    expect(failed).toEqual([]);
  });

  test("a tap, back, forward, a link and a replaced element all show the page of the address", async ({
    page,
  }) => {
    const failed = await openPanel(page, "/snugboard?kiosk");
    await expect(title(page)).toHaveText("Home");
    await page.locator("snugboard-room-tile .main").click({ position: { x: 12, y: 12 } });
    await expect(page).toHaveURL(/\/snugboard\/room\/room\?kiosk$/);
    await expect(title(page)).toHaveText("Room");
    await expect(page.locator("snugboard-room-page snugboard-lamp-card")).toBeVisible();
    await nav(page, "security").click();
    await expect(page).toHaveURL(/\/snugboard\/security\?kiosk$/);
    await expect(page.locator("snugboard-security-page snugboard-lock-card")).toBeVisible();
    await page.goBack();
    await expect(title(page)).toHaveText("Room");
    await page.goForward();
    await expect(title(page)).toHaveText("Security");
    await page.evaluate(() => (window as never as { replacePanel(): void }).replacePanel());
    await expect(title(page)).toHaveText("Security");
    await expect(page.locator("snugboard-security-page snugboard-lock-card")).toBeVisible();
    // The lock through its card, as the live test does it in a real Home Assistant.
    await page
      .locator('snugboard-lock-card[item-id="lock.front"]')
      .getByRole("button", { name: "Unlock", exact: true })
      .click();
    const dialog = page.locator("snugboard-deliberate-dialog dialog");
    await dialog.locator("snugboard-code-field input").fill("invented-code-1");
    await dialog.locator(".confirm").click();
    await expect(dialog).toHaveCount(0);
    expect(await page.evaluate(() => (window as never as { calls: unknown[][] }).calls)).toEqual([
      expect.arrayContaining(["lock", "unlock"]),
    ]);
    expect(failed).toEqual([]);
    // A link from outside.
    await openPanel(page, "/snugboard/lamps");
    await expect(title(page)).toHaveText("Lamps");
    await expect(page.locator("snugboard-lamp-card")).toBeVisible();
    await axe(page);
    await openPanel(page, "/snugboard/%E0%A4%A");
    await expect(title(page)).toHaveText("Page not found");
  });
});
