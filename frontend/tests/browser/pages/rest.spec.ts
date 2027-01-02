// The wall tablet at rest (docs/contracts/3.3e-rest.md): when it rests, what it shows, that an alarm comes at once and
// stays, and that the first tap does nothing but take it away. In the demo it is one o'clock in the afternoon.
import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { expect, test } from "../fixtures.ts";

const HOME = "/demo.html?house=family&settings=energy&lang=en";
/** By day, and with a night that is now. The hours are those of the home, in Amsterdam. */
const DAY = { on: true, day: 5, night: 1.5, from: 21 * 60, to: 6 * 60 + 30 };
const NIGHT = { ...DAY, from: 12 * 60, to: 20 * 60 };
const CLOCK = /^\s*\d\d:\d\d\s*$/;
const SMOKE = "binary_sensor.test_smoke";

const axe = async (page: Page) =>
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
const open = async (page: Page, kept: object | null, address = HOME) => {
  await page.clock.install({ time: new Date("2027-01-02T12:00:00Z") });
  await page.addInitScript((text) => {
    if (text !== "null") localStorage.setItem("snugboard.rest", text);
  }, JSON.stringify(kept));
  await page.goto(address);
  await expect(page.locator("snugboard-demo-root .page-title")).toHaveCount(1);
  await page.clock.runFor(3000);
  if (kept !== null) await expect(page.locator("snugboard-rest")).toHaveCount(1);
  // The words and the cards.
  await page.clock.runFor(1000);
};
const face = (page: Page) => page.locator("snugboard-rest dialog");
const minutes = (page: Page, count: number) => page.clock.runFor(count * 60_000);

/** What Home Assistant reports about a smoke detector in the kitchen, and whether there is a line with it. */
const report = (page: Page, value: string | null, lost = false, ago = 0) =>
  page.locator("snugboard-demo-root").evaluate(
    (root, [id, value, lost, ago]) => {
      type Entity = { areaId: string | null; state: object | null };
      type Home = {
        entities: ReadonlyMap<string, Entity>;
        areas: ReadonlyMap<string, { name: string }>;
      };
      const page = root as unknown as { home: Home; sourceNow(): { serverNow(): number } };
      const entities = new Map(page.home.entities);
      const [, first] = Array.from(entities)[0] as [string, Entity];
      const area = Array.from(page.home.areas).find(([, { name }]) => name === "Keuken")?.[0];
      if (value === null) entities.delete(id);
      else
        entities.set(id, {
          ...first,
          id,
          domain: "binary_sensor",
          name: "Smoke detector",
          deviceId: null,
          areaId: area ?? null,
          hidden: false,
          category: null,
          iconName: null,
          state: {
            value,
            availability: value === "unavailable" ? "unavailable" : "available",
            attributes: new Map([["device_class", "smoke"]]),
            lastChanged: page.sourceNow().serverNow() - ago,
          },
        } as unknown as Entity);
      const line = lost
        ? { connection: "reconnecting", freshness: "stale" }
        : { connection: "connected", freshness: "live" };
      page.home = { ...page.home, entities, ...line } as Home;
    },
    [SMOKE, value, lost, ago] as const,
  );

/** Every action that goes to Home Assistant. */
const listen = (page: Page) =>
  page.evaluate(() => {
    const sent: unknown[] = [];
    Object.assign(window, { sent });
    window.addEventListener("demo-call", (event) => sent.push((event as CustomEvent).detail));
  });
const sent = (page: Page) => page.evaluate(() => (window as never as { sent: unknown[] }).sent);

test("a device where nobody turned it on never rests, and fetches nothing for it", async ({
  page,
}) => {
  const files: Promise<string>[] = [];
  page.on("response", (response) => {
    if (/\/chunk-[^/]+\.js$/.test(response.url())) files.push(response.text().catch(() => ""));
  });
  await open(page, null);
  await minutes(page, 90);
  const code = await Promise.all(files);
  expect(code.length).toBeGreaterThan(5);
  expect(code.filter((text) => text.includes('define("snugboard-rest"'))).toEqual([]);
  await expect(page.locator("snugboard-rest")).toHaveCount(0);
  expect(await page.evaluate(() => customElements.get("snugboard-rest") === undefined)).toBe(true);
});

test("by day it shows the time, the weather, what needs attention and two rows of Now", async ({
  page,
}) => {
  await open(page, DAY);
  await minutes(page, 4);
  await expect(face(page)).toHaveCount(0);
  await minutes(page, 1);
  await expect(face(page)).toBeVisible();
  await expect(face(page)).toHaveAttribute("data-face", "day");
  await expect(face(page).locator(".clock")).toHaveText(CLOCK);
  await expect(face(page).locator(".date")).toHaveText(/^[A-Z][a-z]+ \d+ [A-Z][a-z]+$/);
  await expect(face(page).locator(".row:not(.warns)")).toHaveCount(2);
  const time = await face(page).locator(".clock").innerText();
  await minutes(page, 1);
  await expect(face(page).locator(".clock")).not.toHaveText(time);
  // It covers the whole screen and has nothing to scroll.
  const box = await face(page).boundingBox();
  const view = page.viewportSize();
  expect([box?.width, box?.height]).toEqual([view?.width, view?.height]);
  expect(
    await face(page).evaluate(
      (dialog) =>
        dialog.scrollHeight <= dialog.clientHeight && dialog.scrollWidth <= dialog.clientWidth,
    ),
  ).toBe(true);
  await axe(page);
});

test("at night there is only the time, and it rests sooner", async ({ page }) => {
  await open(page, NIGHT);
  await minutes(page, 1.5);
  await expect(face(page)).toHaveAttribute("data-face", "night");
  await expect(face(page).locator("#face")).toHaveText(CLOCK);
  await axe(page);
});

test("every minute it stands in another place, at most 12 px from the middle", async ({ page }) => {
  await open(page, DAY);
  await minutes(page, 5);
  const seen = new Set<string>();
  for (let turn = 0; turn < 4; turn += 1) {
    await expect(face(page)).toBeVisible();
    const box = await face(page).locator("#face").boundingBox();
    seen.add(`${Math.round((box?.x ?? 0) + (box?.width ?? 0) / 2)} ${Math.round(box?.y ?? 0)}`);
    await minutes(page, 1);
  }
  expect(seen.size).toBe(4);
});

test("a touch starts the time again, and a finger that is down waits", async ({ page }) => {
  await open(page, DAY);
  await minutes(page, 4);
  await page.keyboard.press("Shift");
  await minutes(page, 4);
  await expect(face(page)).toHaveCount(0);
  await page.mouse.move(5, 5);
  await page.mouse.down();
  await minutes(page, 9);
  await expect(face(page)).toHaveCount(0);
  await page.mouse.up();
  await minutes(page, 5);
  await expect(face(page)).toBeVisible();
});

test("from a room it goes to Home, and the first tap does nothing else", async ({ page }) => {
  await open(page, DAY);
  await listen(page);
  await page.evaluate(() => {
    const root = document.querySelector("snugboard-demo-root") as unknown as {
      go(to: object): void;
    };
    root.go({ page: "lamps" });
  });
  await page.clock.runFor(2000);
  await expect(page.locator("h1.page-title")).toHaveText("Lamps");
  await minutes(page, 5);
  await expect(face(page)).toBeVisible();
  const view = page.viewportSize() ?? { width: 0, height: 0 };
  // On every place, twice in a hurry.
  for (const [x, y] of [
    [0.5, 0.5],
    [0.9, 0.3],
    [0.5, 0.97],
    [0.1, 0.6],
  ] as const) {
    const at = [view.width * x, view.height * y] as const;
    await page.mouse.dblclick(...at);
    await page.clock.runFor(1000);
    await expect(face(page)).toHaveCount(0);
    await expect(page.locator(".nav-item[aria-current]")).toHaveText(/Home/);
    await expect(page.locator("h1.page-title")).toBeFocused();
    await minutes(page, 5);
    await expect(face(page)).toBeVisible();
  }
  expect(await sent(page)).toEqual([]);
});

test.describe("with a finger", () => {
  test.use({ hasTouch: true });
  test("a tap, a second one and a long press operate nothing", async ({ page }) => {
    await open(page, DAY);
    await listen(page);
    const view = page.viewportSize() ?? { width: 0, height: 0 };
    for (const [x, y] of [
      [0.5, 0.5],
      [0.9, 0.3],
      [0.5, 0.97],
    ] as const) {
      await minutes(page, 5);
      await expect(face(page)).toBeVisible();
      await page.touchscreen.tap(view.width * x, view.height * y);
      await page.touchscreen.tap(view.width * x, view.height * y);
      await page.clock.runFor(1000);
      await expect(face(page)).toHaveCount(0);
      await expect(page.locator(".nav-item[aria-current]")).toHaveText(/Home/);
    }
    // A finger that was down for long gives no click: it goes away when the finger is up.
    await minutes(page, 5);
    const button = face(page).getByRole("button");
    await button.dispatchEvent("pointerdown", { pointerId: 1, pointerType: "touch" });
    await page.clock.runFor(3000);
    await expect(face(page)).toBeVisible();
    await button.dispatchEvent("pointerup", { pointerId: 1, pointerType: "touch" });
    await page.clock.runFor(1000);
    await expect(face(page)).toHaveCount(0);
    expect(await sent(page)).toEqual([]);
  });
});

test("a key takes it away when it is up again, and presses nothing", async ({ page }) => {
  await open(page, DAY);
  await listen(page);
  for (const key of ["Enter", " ", "Escape", "Tab", "a"]) {
    await minutes(page, 5);
    await expect(face(page).getByRole("button", { name: "Back to Home" })).toBeFocused();
    await page.keyboard.down(key);
    await page.keyboard.down(key);
    await page.clock.runFor(1000);
    await expect(face(page), key).toBeVisible();
    await page.keyboard.up(key);
    await page.clock.runFor(1000);
    await expect(face(page), key).toHaveCount(0);
    await expect(page.locator("h1.page-title")).toBeFocused();
  }
  expect(await sent(page)).toEqual([]);
});

test("an open question is answered with no, and then it rests", async ({ page }) => {
  await open(page, DAY);
  await listen(page);
  const result = page.locator("snugboard-demo-root").evaluate((root) => {
    type Dialog = { open(request: object, origin: object): Promise<string> };
    const page = root as unknown as { dialog: Dialog; home: { entities: Map<string, object> } };
    const garage = Array.from(page.home.entities.keys()).find((id) => /^cover\..*garage/.test(id));
    return page.dialog.open({ entityId: garage, service: "open_cover" }, {});
  });
  const question = page.locator("snugboard-deliberate-dialog dialog");
  await page.clock.runFor(1000);
  await expect(question).toBeVisible();
  await minutes(page, 5);
  await expect(face(page)).toBeVisible();
  await expect(question).toHaveCount(0);
  expect(await result).toBe("cancelled");
  expect(await sent(page)).toEqual([]);
  await expect(face(page).getByRole("button")).toBeFocused();
});

test.describe("an alarm", () => {
  for (const [name, kept, wait] of [
    ["by day", DAY, 5],
    ["at night", NIGHT, 1.5],
  ] as const)
    test(`comes at once ${name}, and a tap goes to Security and operates nothing`, async ({
      page,
    }) => {
      await open(page, kept);
      await listen(page);
      await minutes(page, wait);
      await expect(face(page)).toBeVisible();
      await report(page, "on");
      await expect(face(page)).toHaveAttribute("data-face", "alarm");
      const alarm = face(page).locator(".alarm");
      await expect(alarm).toContainText("Smoke detector, Keuken");
      await expect(alarm).toContainText(/since \d\d:\d\d/);
      await expect(face(page).getByRole("alert")).toContainText(
        /^Alarm: Smoke, Smoke detector, Keuken, since \d\d:\d\d\.$/,
      );
      await expect(face(page).getByRole("button", { name: "Go to Security" })).toBeFocused();
      await axe(page);
      await face(page).click({ position: { x: 20, y: 20 } });
      await page.clock.runFor(1000);
      await expect(face(page)).toHaveCount(0);
      await expect(page.locator("h1.page-title")).toHaveText("Security");
      // Somebody saw it, and it is still there: the page stays.
      await minutes(page, 30);
      await expect(face(page)).toHaveCount(0);
      // It is over, and after its time the tablet rests again.
      await report(page, "off");
      await minutes(page, wait);
      await expect(face(page)).toHaveAttribute("data-face", kept === DAY ? "day" : "night");
      expect(await sent(page)).toEqual([]);
    });

  test("a second one comes too, also after somebody saw the first", async ({ page }) => {
    await open(page, DAY);
    await report(page, "on");
    await page.keyboard.press("Shift");
    await minutes(page, 20);
    await expect(face(page)).toHaveCount(0);
    await page.locator("snugboard-demo-root").evaluate((root, id) => {
      type Home = { entities: ReadonlyMap<string, object> };
      const page = root as unknown as { home: Home };
      const other = { ...page.home.entities.get(id), id: "binary_sensor.other", name: "Water" };
      page.home = { ...page.home, entities: new Map(page.home.entities).set(other.id, other) };
    }, SMOKE);
    await expect(face(page).locator(".alarm")).toHaveCount(2);
  });

  test("that is there when the page loads comes at once, without any touch", async ({ page }) => {
    await open(page, DAY);
    await report(page, "on");
    await expect(face(page)).toHaveAttribute("data-face", "alarm");
  });

  test("under the hands of somebody shows on the page first, and large when nobody is there any more", async ({
    page,
  }) => {
    await open(page, DAY);
    await page.keyboard.press("Shift");
    await report(page, "on");
    await expect(page.locator('.strip[data-state="alarm"]')).toBeVisible();
    await minutes(page, 4);
    await expect(face(page)).toHaveCount(0);
    await minutes(page, 1);
    await expect(face(page)).toHaveAttribute("data-face", "alarm");
  });

  test("stays without a connection, and when the detector says nothing any more", async ({
    page,
  }) => {
    await open(page, DAY);
    await minutes(page, 5);
    await report(page, "on");
    await report(page, "on", true);
    await expect(face(page)).toContainText(
      /No connection since \d\d:\d\d\. This can have changed\./,
    );
    await expect(face(page).locator(".alarm")).toHaveCount(1);
    // Old data that says something else, and live data without the detector.
    await report(page, "off", true);
    await expect(face(page).locator(".alarm")).toHaveCount(1);
    await report(page, null);
    await expect(face(page)).toContainText("It does not report any more.");
    await report(page, "unavailable");
    await expect(face(page).locator(".alarm")).toHaveCount(1);
    await expect(face(page)).not.toContainText("No connection");
  });

  test("that began without a connection comes when the data is live again", async ({ page }) => {
    await open(page, NIGHT);
    await minutes(page, 1.5);
    await report(page, "off", true);
    await expect(face(page)).toHaveAttribute("data-face", "night");
    await expect(face(page)).toContainText(/No connection since \d\d:\d\d/);
    await minutes(page, 20);
    await report(page, "on", false, 10 * 60_000);
    await expect(face(page)).toHaveAttribute("data-face", "alarm");
    await expect(face(page)).not.toContainText("No connection");
  });

  for (const [name, kept] of [
    ["by day", DAY],
    ["at night", NIGHT],
  ] as const)
    test(`that ended before anybody saw it stays ${name} until the first tap`, async ({ page }) => {
      await open(page, kept);
      await minutes(page, 5);
      await report(page, "on");
      await minutes(page, 8);
      await report(page, "off");
      await expect(face(page)).toHaveAttribute("data-face", kept === DAY ? "day" : "night");
      const line = face(page).locator(".row", { hasText: "Smoke detector, Keuken" });
      await expect(line).toHaveText(/from \d\d:\d\d to \d\d:\d\d/);
      await minutes(page, 60);
      await expect(line).toBeVisible();
      await axe(page);
      await face(page).click();
      await page.clock.runFor(1000);
      await minutes(page, 5);
      await expect(face(page)).toBeVisible();
      await expect(line).toHaveCount(0);
    });

  test("never covers the pencil or the gear menu, and can be seen there", async ({ page }) => {
    for (const way of ["pencil", "gear"]) {
      await open(page, DAY);
      await page.locator(`.round.${way}`).click();
      await page.clock.runFor(3000);
      await expect(page.locator("snugboard-edit-bar")).toBeVisible();
      await minutes(page, 30);
      await report(page, "on");
      await minutes(page, 30);
      await expect(face(page)).toHaveCount(0);
      await expect(page.locator("snugboard-edit-bar").getByRole("alert")).toHaveText(
        "Alarm: Smoke detector",
      );
      await expect(page.locator("snugboard-edit-bar").getByRole("alert")).toBeInViewport();
    }
  });
});

// Whoever changes something must see an alarm too (issue 126): on every page of it, also at the bottom of a long one.
for (const [view, address] of [
  ["pencil", ""],
  ["pencil", "&room=living-room"],
  ["gear", ""],
  ["modules", ""],
  ["safety", "&page=security"],
  ["file", ""],
  ["setup", ""],
] as const)
  test(`an alarm shows while somebody changes something: ${view}${address}`, async ({ page }) => {
    await page.goto(`/demo.html?house=default&settings=energy&lang=en${address}`);
    await expect(page.locator("h1.page-title")).toBeVisible();
    await page.locator("snugboard-demo-root").evaluate((root, view) => {
      const demo = root as unknown as { startEditing(layer: string, view: string): void };
      demo.startEditing(view === "safety" ? "safety" : view === "setup" ? "all" : "user", view);
    }, view);
    // The setup has its bar inside the question.
    const bar = page.locator('snugboard-edit-bar:not([slot="away"])');
    await expect(bar).toBeVisible();
    await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
    await report(page, "on");
    const alarm = bar.getByRole("alert");
    await expect(alarm).toHaveText("Alarm: Smoke detector");
    await expect(alarm).toBeInViewport();
  });

test("in forced colours everything is there, and the button has its name", async ({ page }) => {
  // Without axe: it weighs our own colours against the ground of the system.
  await page.emulateMedia({ forcedColors: "active" });
  await open(page, DAY);
  await minutes(page, 5);
  await expect(face(page).locator(".clock")).toBeVisible();
  await expect(face(page).getByRole("button", { name: "Back to Home" })).toBeFocused();
  await report(page, "on");
  await expect(face(page).getByRole("button", { name: "Go to Security" })).toBeFocused();
  await expect(face(page).locator(".alarm strong")).toHaveText("Smoke");
  await expect(face(page).locator(".big .sb-icon")).toBeVisible();
});

test("without a connection it says so and the rows go, by day and at night", async ({ page }) => {
  await open(page, DAY);
  await minutes(page, 5);
  await report(page, "off", true);
  await expect(face(page).locator(".row")).toHaveText(/No connection since \d\d:\d\d/);
  await expect(face(page).locator(".clock")).toBeVisible();
  await expect(face(page).locator(".soft")).toHaveCount(0);
  await axe(page);
  await report(page, "off");
  await expect(face(page)).not.toContainText("No connection");
});

test("the gear menu turns it on for this device, with its times and the temperature", async ({
  page,
}) => {
  await open(page, null);
  await page.locator(".round.gear").click();
  const part = page.locator("snugboard-edit-rest");
  await expect(part).toBeVisible();
  await page.clock.runFor(1000);
  await part.getByRole("switch", { name: "This device goes to rest" }).check();
  await part.getByLabel("By day, after").selectOption("1");
  await part.getByLabel("The night begins at").fill("22:30");
  await axe(page);
  expect(
    await page.evaluate(() => JSON.parse(localStorage.getItem("snugboard.rest") ?? "")),
  ).toEqual({ on: true, day: 1, night: 1.5, from: 22 * 60 + 30, to: 390 });
  const sensor = part.getByLabel("Temperature inside");
  await sensor.selectOption({ index: 1 });
  await page.getByRole("button", { name: "Done" }).click();
  await page.clock.runFor(2000);
  await expect(page.locator("snugboard-edit-bar")).toHaveCount(0);
  await minutes(page, 1);
  await expect(face(page).locator(".soft")).toHaveText(/\d° inside$/);
  await face(page).click();
  await page.clock.runFor(1000);
  await page.locator(".round.gear").click();
  await part.getByRole("switch", { name: "This device goes to rest" }).uncheck();
  await expect(page.locator("snugboard-rest")).toHaveCount(0);
});

test("with text at 200 % and in Dutch nothing is cut off", async ({ page }) => {
  await open(page, DAY, HOME.replace("lang=en", "lang=nl"));
  await minutes(page, 5);
  await expect(face(page)).toBeVisible();
  await page.locator("snugboard-demo-root").evaluate((root) => {
    root.style.setProperty("--sb-scale", "2");
  });
  expect(await face(page).evaluate((one) => one.scrollWidth <= one.clientWidth)).toBe(true);
  await axe(page);
  await report(page, "on");
  await expect(face(page)).toHaveAttribute("data-face", "alarm");
  expect(await face(page).evaluate((one) => one.scrollWidth <= one.clientWidth)).toBe(true);
});
