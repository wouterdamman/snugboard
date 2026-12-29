// The security page (contract 1.9, section 6): what it says in each state, in both languages, that
// nothing jumps while a person looks (except an alarm), and that hostile text stays text.
import { expect, test } from "../fixtures.ts";
import { CALM_HOUSE, openSecurity, THEMES, type ThingSpec } from "./security-page.ts";

const MIXED: readonly ThingSpec[] = [
  ...CALM_HOUSE.filter((t) => t.id !== "lock.front"),
  { id: "lock.front", state: "unlocked", name: "Front lock" },
  { id: "lock.side", state: "unavailable", name: "Side lock" },
  {
    id: "binary_sensor.leak",
    state: "on",
    attributes: { device_class: "moisture" },
    name: "Cellar leak",
  },
];

const CALM_WORDS = /nothing needs attention|niets vraagt aandacht/;

test("a calm house says how many report, with a group for each kind of thing", async ({
  page,
  baseURL,
}) => {
  const security = await openSecurity(page, baseURL, CALM_HOUSE);
  await expect(security.summary).toHaveText("All 6 report, and nothing needs attention.");
  await expect(security.summary).toHaveAttribute("role", "status");
  expect(await security.sections()).toEqual([
    "Locks and alarm panels",
    "Garage doors and gates",
    "Doors and windows",
    "Detectors and sirens",
    "Valves",
  ]);
  // The shell draws the title: the page has no h1 of its own.
  await expect(page.locator("snugboard-security-page h1")).toHaveCount(0);
  await security.axe();
});

test("what needs attention comes first, then the groups", async ({ page, baseURL }) => {
  const security = await openSecurity(page, baseURL, MIXED);
  await security.drawAll();
  expect((await security.sections())[0]).toBe("Needs attention");
  expect(await security.cards("attention")).toEqual([
    "binary_sensor.leak",
    "lock.front",
    "lock.side",
  ]);
  await expect(security.summary).toHaveText(
    "Alarm: 1 thing needs you now. 1 thing is open, unlocked or active. 1 thing is not reporting.",
  );
  await expect(security.summary).not.toHaveText(CALM_WORDS);
});

test("one silent item is never calm, and its card says it does not report", async ({
  page,
  baseURL,
}) => {
  const security = await openSecurity(page, baseURL, [
    ...CALM_HOUSE,
    { id: "lock.side", state: "unavailable", name: "Side lock" },
  ]);
  await security.drawAll();
  await expect(security.summary).toHaveText("1 thing is not reporting.");
  await expect(
    page.locator("snugboard-security-page section[data-section=attention] .pill", {
      hasText: "Not reporting",
    }),
  ).toBeVisible();
});

test("an alarm on a hidden detector is drawn and said, a calm hidden one is only counted", async ({
  page,
  baseURL,
}) => {
  const hidden: ThingSpec = {
    id: "binary_sensor.attic_smoke",
    state: "off",
    attributes: { device_class: "smoke" },
    hidden: true,
  };
  const security = await openSecurity(page, baseURL, [...CALM_HOUSE, hidden]);
  await security.drawAll();
  await expect(security.summary).toHaveText("All 7 report, and nothing needs attention.");
  expect(await security.cards("detectors")).toEqual(["binary_sensor.smoke"]);
  await expect(page.locator("snugboard-security-page p.plain")).toHaveText(
    "1 hidden or technical thing is counted above, not shown.",
  );
  await security.show([...CALM_HOUSE, { ...hidden, state: "on" }]);
  await security.drawAll();
  await expect(security.summary).toHaveText("Alarm: 1 thing needs you now.");
  expect(await security.cards("attention")).toEqual(["binary_sensor.attic_smoke"]);
  await expect(page.locator("snugboard-security-page p.plain")).toHaveCount(0);
});

test("a hidden thing that does not report is drawn", async ({ page, baseURL }) => {
  const security = await openSecurity(page, baseURL, [
    ...CALM_HOUSE,
    { id: "lock.cellar", state: "unavailable", hidden: true },
  ]);
  await security.drawAll();
  await expect(security.summary).toHaveText("1 thing is not reporting.");
  expect(await security.cards("attention")).toEqual(["lock.cellar"]);
  await expect(page.locator("snugboard-security-page p.plain")).toHaveCount(0);
});

test("a tamper sensor is on the page", async ({ page, baseURL }) => {
  const tamper = (state: string): ThingSpec => ({
    id: "binary_sensor.case",
    state,
    attributes: { device_class: "tamper" },
  });
  const security = await openSecurity(page, baseURL, [tamper("off")]);
  await security.drawAll();
  expect(await security.cards("detectors")).toEqual(["binary_sensor.case"]);
  await security.show([tamper("on")]);
  await expect(security.summary).toHaveText("Alarm: 1 thing needs you now.");
});

for (const [language, broken, moved, alarm, look] of [
  [
    "en",
    "Glass breaking",
    "Detected",
    "Alarm: 1 thing needs you now.",
    "1 thing is open, unlocked or active.",
  ],
  [
    "nl",
    "Glasbreuk",
    "Gemeld",
    "Alarm: 1 ding heeft je nu nodig.",
    "1 ding is open, ontgrendeld of actief.",
  ],
] as const) {
  test(`glass break is an alarm and a vibration asks for a look, in ${language}`, async ({
    page,
    baseURL,
  }) => {
    const sensor = (device_class: string, state: string): ThingSpec => ({
      id: `binary_sensor.${device_class}`,
      state,
      attributes: { device_class },
    });
    const security = await openSecurity(
      page,
      baseURL,
      [sensor("glass_break", "on"), sensor("vibration", "off")],
      { language },
    );
    await security.drawAll();
    await expect(security.summary).toHaveText(alarm);
    expect(await security.cards("attention")).toEqual(["binary_sensor.glass_break"]);
    expect(await security.cards("detectors")).toEqual(["binary_sensor.vibration"]);
    await expect(page.locator('snugboard-card[item-id="binary_sensor.glass_break"]')).toContainText(
      broken,
    );
    await security.show([sensor("glass_break", "off"), sensor("vibration", "on")], { language });
    await security.drawAll();
    await expect(security.summary).toHaveText(look);
    await expect(page.locator('snugboard-card[item-id="binary_sensor.vibration"]')).toContainText(
      moved,
    );
    await security.axe();
  });
}

test("an alarm that was there at opening keeps the first place when it is over", async ({
  page,
  baseURL,
}) => {
  const leak: ThingSpec = {
    id: "binary_sensor.leak",
    state: "on",
    attributes: { device_class: "moisture" },
  };
  const security = await openSecurity(page, baseURL, [
    { id: "lock.front", state: "unlocked" },
    leak,
  ]);
  await security.drawAll();
  expect(await security.cards("attention")).toEqual(["binary_sensor.leak", "lock.front"]);
  await security.change({ ...leak, state: "off" });
  await expect(security.summary).toHaveText("1 thing is open, unlocked or active.");
  expect(await security.cards("attention")).toEqual(["binary_sensor.leak", "lock.front"]);
});

test("a diagnostic item counts, and is drawn when it is not calm", async ({ page, baseURL }) => {
  const security = await openSecurity(page, baseURL, [
    { id: "lock.diag", state: "unlocked", category: "diagnostic" },
  ]);
  await security.drawAll();
  expect(await security.cards("attention")).toEqual(["lock.diag"]);
});

test("cards do not jump while a person looks, except an alarm", async ({ page, baseURL }) => {
  const doors: ThingSpec[] = [1, 2, 3].map((n) => ({
    id: `binary_sensor.door${n}`,
    state: "off",
    attributes: { device_class: "door" },
  }));
  const smoke: ThingSpec = {
    id: "binary_sensor.smoke",
    state: "off",
    attributes: { device_class: "smoke" },
  };
  const security = await openSecurity(page, baseURL, [...doors, smoke]);
  await security.drawAll();
  const before = await security.cards("doors");
  expect(before).toEqual(["binary_sensor.door1", "binary_sensor.door2", "binary_sensor.door3"]);
  // The second door opens: said at the top, marked on its card, but it stays in its place.
  await security.change({ ...(doors[1] as ThingSpec), state: "on" });
  await security.drawAll();
  await expect(security.summary).toHaveText("1 thing is open, unlocked or active.");
  expect(await security.cards("doors")).toEqual(before);
  await expect(page.locator("snugboard-security-page section[data-section=attention]")).toHaveCount(
    0,
  );
  // A detector goes off: it moves to the top at once.
  await security.change({ ...smoke, state: "on" });
  await security.drawAll();
  expect(await security.cards("attention")).toEqual(["binary_sensor.smoke"]);
  expect((await security.sections())[0]).toBe("Needs attention");
  expect(await security.cards("doors")).toEqual(before);
  // Opening the page again puts the open door where it belongs.
  await page.evaluate(() => window.__security.nothing());
  await security.show([
    { ...(doors[1] as ThingSpec), state: "on" },
    doors[0] as ThingSpec,
    doors[2] as ThingSpec,
    smoke,
  ]);
  await security.drawAll();
  expect(await security.cards("attention")).toEqual(["binary_sensor.door2"]);
});

test("a page that nobody touches for five minutes puts its things in order again", async ({
  page,
  baseURL,
}) => {
  await page.clock.install();
  const doors: ThingSpec[] = [1, 2].map((n) => ({
    id: `binary_sensor.door${n}`,
    state: "off",
    attributes: { device_class: "door" },
  }));
  const second = doors[1] as ThingSpec;
  const security = await openSecurity(page, baseURL, doors);
  const attention = page.locator("snugboard-security-page section[data-section=attention]");
  await security.change({ ...second, state: "on" });
  await page.clock.runFor(4 * 60_000);
  await page.mouse.move(20, 20);
  await page.clock.runFor(4 * 60_000);
  await expect(attention).toHaveCount(0);
  await page.clock.runFor(2 * 60_000);
  await expect(attention).toHaveCount(1);
  // Closed again: the heading goes too, after the same rest.
  await security.change(second);
  await page.clock.runFor(6 * 60_000);
  await expect(attention).toHaveCount(0);
});

const DOORS: readonly ThingSpec[] = [1, 2].map((n) => ({
  id: `binary_sensor.door${n}`,
  state: "off",
  attributes: { device_class: "door" },
}));
const SECOND = DOORS[1] as ThingSpec;

test("on old data the order stays, however long nobody touches the page", async ({
  page,
  baseURL,
}) => {
  await page.clock.install();
  const security = await openSecurity(page, baseURL, DOORS);
  const old = { freshness: "stale" } as const;
  await security.show([DOORS[0] as ThingSpec, { ...SECOND, state: "on" }], old);
  await page.clock.runFor(12 * 60_000);
  await expect(page.locator("snugboard-security-page section[data-section=attention]")).toHaveCount(
    0,
  );
});

test("a focus that came without a key keeps the order and is not lost", async ({
  page,
  baseURL,
}) => {
  await page.clock.install();
  const security = await openSecurity(page, baseURL, DOORS);
  await security.drawAll();
  const button = page.locator('snugboard-card[item-id="binary_sensor.door2"] button').first();
  // As a screen reader on a touch screen does it: no key, no press.
  await button.evaluate((element: HTMLElement) => element.focus());
  await security.change({ ...SECOND, state: "on" });
  await page.clock.runFor(12 * 60_000);
  await expect(button).toBeFocused();
  await expect(page.locator("snugboard-security-page section[data-section=attention]")).toHaveCount(
    0,
  );
});

test("just after cards changed places a press does nothing, and the focus stays", async ({
  page,
  baseURL,
}) => {
  await page.clock.install();
  const security = await openSecurity(page, baseURL, DOORS);
  await security.drawAll();
  // What a finger in the middle of the first card touches, through every shadow root.
  const pressed = () =>
    page
      .locator("snugboard-security-page snugboard-lazy-cell")
      .first()
      .evaluate((cell) => {
        const box = cell.getBoundingClientRect();
        const [x, y] = [box.left + box.width / 2, box.top + box.height / 2] as const;
        let at = document.elementFromPoint(x, y);
        for (;;) {
          if (at?.localName === "snugboard-lazy-cell") return true;
          const next = at?.shadowRoot?.elementFromPoint(x, y);
          if (!next || next === at) return false;
          at = next;
        }
      });
  await page.clock.runFor(1_000);
  expect(await pressed()).toBe(true);
  // A change that moves nothing stops no press.
  await security.change({ ...SECOND, state: "on" });
  await page.clock.runFor(50);
  expect(await pressed()).toBe(true);
  // The focus outside the page, as after a tap on the navigation.
  await page.evaluate(() => {
    const button = document.createElement("button");
    button.id = "outside";
    document.body.append(button);
    button.focus();
  });
  // A lock that comes and needs attention moves every card.
  await security.show([...DOORS, { id: "lock.front", state: "unlocked", name: "Front lock" }]);
  await page.clock.runFor(700);
  expect(await pressed()).toBe(false);
  await expect(page.locator("#outside")).toBeFocused();
  await page.clock.runFor(200);
  expect(await pressed()).toBe(true);
});

test("old data says that it is not known, and shows no calm words", async ({ page, baseURL }) => {
  const security = await openSecurity(page, baseURL, CALM_HOUSE, { freshness: "stale" });
  await expect(security.summary).toContainText("Old data");
  await expect(security.summary).not.toHaveText(CALM_WORDS);
  await security.axe();
});

test("no connection says offline and still no calm words", async ({ page, baseURL }) => {
  const security = await openSecurity(page, baseURL, CALM_HOUSE, {
    freshness: "stale",
    connection: "offline",
  });
  await expect(security.summary).toContainText("Old data");
  await expect(security.summary).not.toHaveText(CALM_WORDS);
  await security.axe();
});

test("a warning on old data stays a warning", async ({ page, baseURL }) => {
  const security = await openSecurity(page, baseURL, MIXED, { freshness: "stale" });
  await expect(security.summary).toContainText("Alarm");
});

test("loading", async ({ page, baseURL }) => {
  const security = await openSecurity(page, baseURL, CALM_HOUSE, { freshness: "loading" });
  await expect(security.summary).toHaveText("Loading");
  await expect(page.locator("snugboard-security-page h2")).toHaveCount(0);
  await security.axe();
});

test("a house without such things says so", async ({ page, baseURL }) => {
  const security = await openSecurity(page, baseURL, [{ id: "light.a", state: "on" }]);
  await expect(security.summary).toHaveText("No doors, locks or detectors to watch.");
  await expect(page.locator("snugboard-security-page p.plain")).toContainText("show up here");
  await expect(page.locator("snugboard-security-page h2")).toHaveCount(0);
  await security.axe();
});

test("both languages", async ({ page, baseURL }) => {
  const security = await openSecurity(page, baseURL, CALM_HOUSE, { language: "nl" });
  await expect(security.summary).toHaveText("Alle 6 melden zich, en niets vraagt aandacht.");
  expect((await security.sections())[0]).toBe("Sloten en alarmpanelen");
  await security.show(MIXED, { language: "nl" });
  await expect(security.summary).toContainText("Alarm: 1 ding heeft je nu nodig.");
  await security.axe();
});

for (const theme of THEMES) {
  test(`axe in the ${theme} theme`, async ({ page, baseURL }) => {
    const security = await openSecurity(page, baseURL, MIXED, { theme });
    await security.drawAll();
    await security.axe();
  });
}

test("hostile names stay text", async ({ page, baseURL }) => {
  const names = [
    '<img src=x onerror="window.__pwned=1">',
    "</script><script>window.__pwned=2</script>",
    "\u202eevil\u202c",
    "x".repeat(400),
    "'; drop table--",
  ];
  const things: ThingSpec[] = names.map((name, n) => ({
    id: `lock.h${n}`,
    state: n % 2 === 0 ? "unlocked" : "locked",
    name,
  }));
  const security = await openSecurity(page, baseURL, things);
  await security.drawAll();
  await expect(page.locator("snugboard-security-page snugboard-card").first()).toBeVisible();
  expect(
    await page.evaluate(() => (window as unknown as { __pwned?: number }).__pwned),
  ).toBeUndefined();
  expect(await page.locator("snugboard-security-page img").count()).toBe(0);
  await security.fits();
  await security.axe();
});

test("a hostile class is no text and the cover is still shown", async ({ page, baseURL }) => {
  const security = await openSecurity(page, baseURL, [
    { id: "cover.a", state: "open", attributes: { device_class: { toString: 1 } } },
    { id: "cover.b", state: "closed", attributes: { device_class: "  GARAGE " } },
  ]);
  await security.drawAll();
  await expect(security.summary).toHaveText("1 thing is open, unlocked or active.");
});

test("the keyboard reaches a card on the page", async ({ page, baseURL }) => {
  const security = await openSecurity(page, baseURL, MIXED);
  await security.drawAll();
  let reached = false;
  for (let i = 0; i < 40 && !reached; i += 1) {
    await page.keyboard.press("Tab");
    reached = await page.evaluate(() => {
      let active: Element | null = document.activeElement;
      while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
      let node: Node | null = active;
      while (node !== null) {
        if (node instanceof Element && node.localName.endsWith("-card")) return true;
        node = node.parentNode instanceof ShadowRoot ? node.parentNode.host : node.parentNode;
      }
      return false;
    });
  }
  expect(reached).toBe(true);
});

test("320 px wide and text twice as large: nothing is cut and nothing scrolls sideways", async ({
  page,
  baseURL,
}) => {
  await page.setViewportSize({ width: 320, height: 700 });
  const security = await openSecurity(page, baseURL, MIXED);
  await security.drawAll();
  await security.fits();
  await page.evaluate(() => {
    const host = document.querySelector("snugboard-security-preview") as HTMLElement;
    const style = getComputedStyle(host);
    for (const name of ["label", "meta", "body", "row-title", "number-small"]) {
      const value = Number.parseFloat(style.getPropertyValue(`--sb-font-size-${name}`));
      if (value > 0) host.style.setProperty(`--sb-font-size-${name}`, `${value * 2}px`);
    }
  });
  await security.fits();
});
