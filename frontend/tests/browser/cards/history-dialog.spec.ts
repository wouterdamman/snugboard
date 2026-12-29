// The history pop-up in a real browser (contract 1.4 to 1.7, sections 6 and 8): when it asks and
// when it aborts, that a late answer of an old request is never drawn, each state, each period,
// numbers and spans, gaps, the focus and the keyboard, axe in four themes, 200 % text, the tree of
// a screen reader and hostile text. The same specs run at phone, tablet and desktop size.
import { expect, test } from "../fixtures.ts";
import {
  fitsSheet,
  HOUR,
  numericReply,
  openHistoryPage,
  spansReply,
  THEMES,
} from "./history-page.ts";

const DAY = 24 * HOUR;
const TEMP = "sensor.hall_temperature";

/** 24 buckets of about 20 degrees, one of them with a short peak of 31.5 and a dip of 9.5. */
const withPeak = (clock: number, period = DAY) =>
  numericReply(clock, period, {
    mean: (i) => 20 + (i % 3),
    min: (i) => (i === 10 ? 9.5 : 19),
    max: (i) => (i === 10 ? 31.5 : 23),
  });

test("nothing is asked before a tap, and then one request asks for 24 hours that end now", async ({
  page,
  baseURL,
}) => {
  const history = await openHistoryPage(page, baseURL);
  await history.reply(withPeak(history.clock));
  await page.waitForTimeout(300);
  expect(await history.requests()).toEqual([]);
  await history.open(TEMP);
  await expect.poll(async () => (await history.requests()).length).toBe(1);
  const [asked] = await history.requests();
  expect(asked).toMatchObject({
    entityId: TEMP,
    shape: "numeric",
    buckets: 96,
    end: history.clock,
    start: history.clock - DAY,
    aborted: false,
  });
  await history.dialog.getByRole("button", { name: "Close" }).click();
  await history.open("light.kitchen");
  await expect.poll(async () => (await history.requests()).length).toBe(2);
  expect((await history.requests())[1]).toMatchObject({ shape: "spans", buckets: null });
});

test("the pop-up says when the item last changed, at the top, for a lamp and for a reading", async ({
  page,
  baseURL,
}) => {
  const history = await openHistoryPage(page, baseURL);
  for (const id of ["light.kitchen", TEMP]) {
    await history.open(id);
    await expect(history.dialog.locator(".age")).toContainText("Last changed");
    await history.dialog.getByRole("button", { name: "Close" }).click();
  }
});

test("an item without a history, or one that is not in the house, opens nothing and asks nothing", async ({
  page,
  baseURL,
}) => {
  const history = await openHistoryPage(page, baseURL);
  for (const id of ["valve.garden", "light.nowhere", "__proto__"]) {
    await page.evaluate((target) => {
      window.__history.target = target;
    }, id);
    await history.trigger().click();
  }
  await page.waitForTimeout(200);
  await expect(history.dialog).toHaveCount(0);
  expect(await history.requests()).toEqual([]);
});

test("every period ends at the moment it opened, so a longer period contains the shorter one", async ({
  page,
  baseURL,
}) => {
  const history = await openHistoryPage(page, baseURL);
  await history.reply(withPeak(history.clock));
  await history.open(TEMP);
  await history.page.evaluate(() => {
    window.__history.clock += 3 * 3_600_000; // time passes while the pop-up is open
  });
  await history.period("7 days");
  await history.period("30 days");
  await expect.poll(async () => (await history.requests()).length).toBe(3);
  const asked = await history.requests();
  for (const r of asked) expect(r.end).toBe(history.clock);
  expect(asked.map((r) => (r.end - r.start) / HOUR)).toEqual([24, 168, 720]);
  expect(asked.map((r) => r.buckets)).toEqual([96, 168, 180]);
  await expect(history.dialog.getByRole("button", { name: "30 days" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
});

test("another period aborts the request that runs, and a late answer of the old one is never drawn", async ({
  page,
  baseURL,
}) => {
  const history = await openHistoryPage(page, baseURL);
  await history.hold();
  await history.open(TEMP);
  await history.period("7 days");
  await expect.poll(async () => (await history.requests()).length).toBe(2);
  expect((await history.requests()).map((r) => r.aborted)).toEqual([true, false]);
  await expect(history.dialog).toContainText("Loading history");
  // the new answer first, then the answer of the old request, which says 99 degrees
  await history.resolve(
    1,
    numericReply(history.clock, 7 * DAY, { mean: () => 18, min: () => 17, max: () => 19 }),
  );
  await expect(history.dialog.getByRole("row", { name: /Highest/ })).toContainText("19");
  await history.resolve(
    0,
    numericReply(history.clock, DAY, { mean: () => 99, min: () => 98, max: () => 99 }),
  );
  await page.waitForTimeout(200);
  await expect(history.dialog).not.toContainText("99");
  await expect(history.dialog.getByRole("row", { name: /Highest/ })).toContainText("19");
});

test("the old answer is dropped even when it comes first and the new request has not answered", async ({
  page,
  baseURL,
}) => {
  const history = await openHistoryPage(page, baseURL);
  await history.hold();
  await history.open(TEMP);
  await history.period("30 days");
  await history.resolve(
    0,
    numericReply(history.clock, DAY, { mean: () => 99, min: () => 98, max: () => 99 }),
  );
  await page.waitForTimeout(200);
  await expect(history.dialog).toContainText("Loading history");
  await expect(history.dialog).not.toContainText("99");
});

test("closing aborts the request, and an answer after it draws nothing and breaks nothing", async ({
  page,
  baseURL,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const history = await openHistoryPage(page, baseURL);
  await history.hold();
  await history.open(TEMP);
  await page.keyboard.press("Escape");
  await expect(history.dialog).toHaveCount(0);
  await expect.poll(async () => (await history.requests())[0]?.aborted).toBe(true);
  await history.resolve(0, withPeak(history.clock));
  await page.waitForTimeout(200);
  await expect(history.dialog).toHaveCount(0);
  expect(errors).toEqual([]);
  // opening again starts a new request and shows nothing of the old one
  await history.reply(withPeak(history.clock));
  await history.open(TEMP);
  await expect(history.dialog).toContainText("31.5");
});

test("the pop-up leaving the page aborts the request", async ({ page, baseURL }) => {
  const history = await openHistoryPage(page, baseURL);
  await history.hold();
  await history.open(TEMP);
  await page.evaluate(() => {
    document
      .querySelector("snugboard-history-preview")
      ?.shadowRoot?.querySelector("snugboard-history-dialog")
      ?.remove();
  });
  await expect.poll(async () => (await history.requests())[0]?.aborted).toBe(true);
});

test("a lost connection aborts the request, says so, and 'Try again' asks anew", async ({
  page,
  baseURL,
}) => {
  const history = await openHistoryPage(page, baseURL);
  await history.hold();
  await history.open(TEMP);
  await history.setHome({ connection: "offline" });
  await expect(history.dialog).toContainText("No connection");
  await expect.poll(async () => (await history.requests())[0]?.aborted).toBe(true);
  // no request while the connection is down
  await history.dialog.getByRole("button", { name: "Try again" }).click();
  expect((await history.requests()).length).toBe(1);
  await history.setHome({ connection: "connected" });
  await history.reply(withPeak(history.clock));
  await history.dialog.getByRole("button", { name: "Try again" }).click();
  await expect(history.dialog).toContainText("31.5");
  expect((await history.requests()).length).toBe(2);
});

test("an answer without a connection, a failure and no data each have their own words", async ({
  page,
  baseURL,
}) => {
  const history = await openHistoryPage(page, baseURL);
  await history.reply({ kind: "error", code: "not_connected" });
  await history.open(TEMP);
  await expect(history.dialog).toContainText("No connection");
  await history.reply({ kind: "error", code: "failed" });
  await history.dialog.getByRole("button", { name: "Try again" }).click();
  await expect(history.dialog).toContainText("The history did not load");
  await history.reply({ kind: "wrong-shape" });
  await history.dialog.getByRole("button", { name: "Try again" }).click();
  await expect(history.dialog).toContainText("The history did not load");
  await history.reply({ kind: "numeric", buckets: [], unit: "\u00b0C" });
  await history.dialog.getByRole("button", { name: "Try again" }).click();
  await expect(history.dialog).toContainText("No data in this period");
  await expect(history.dialog.getByRole("table")).toHaveCount(0);
  await history.reply({ kind: "spans", spans: [] });
  await history.dialog.getByRole("button", { name: "Close" }).click();
  await history.open("light.kitchen");
  await expect(history.dialog).toContainText("No data in this period");
  // an answer for another item is not used
  await history.reply({
    ...spansReply(history.clock, [{ fromAgo: 5, toAgo: 0, value: "on" }]),
    entityId: "light.other",
  } as never);
  await history.dialog.getByRole("button", { name: "7 days" }).click();
  await expect(history.dialog).toContainText("The history did not load");
});

test("numbers: the table gives the real highest and lowest with their time, not the averages", async ({
  page,
  baseURL,
}) => {
  const history = await openHistoryPage(page, baseURL);
  await history.reply(withPeak(history.clock));
  await history.open(TEMP);
  const highest = history.dialog.getByRole("row", { name: /Highest/ });
  await expect(highest).toContainText("31.5 \u00b0C");
  await expect(highest).toContainText(/around /);
  const lowest = history.dialog.getByRole("row", { name: /Lowest/ });
  await expect(lowest).toContainText("9.5 \u00b0C");
  await expect(history.dialog.getByRole("row", { name: /Average/ })).toContainText("\u00b0C");
  await expect(history.dialog).toContainText("Data from");
  await expect(history.dialog).toContainText("The line shows averages");
  await expect(history.dialog).toContainText("Between 9.5 \u00b0C and 31.5 \u00b0C");
  // the line is a picture of numbers: one path, no text inside it
  const line = history.dialog.locator("svg.line");
  await expect(line.locator("path.stroke")).toHaveCount(1);
  expect(await line.locator("text").count()).toBe(0);
  const d = await line.locator("path.stroke").getAttribute("d");
  expect(d).toMatch(/^M[\d. ]+( L[\d. ]+)+$/);
});

test("a missing bucket breaks the line, and a single bucket is a dot", async ({
  page,
  baseURL,
}) => {
  const history = await openHistoryPage(page, baseURL);
  await history.reply(numericReply(history.clock, DAY, { holes: [5, 6, 7, 20, 21, 22] }));
  await history.open(TEMP);
  // three parts: two runs of buckets, and a single bucket at the end that is a dot
  await expect(history.dialog.locator("svg.line path.stroke")).toHaveCount(2);
  await expect(history.dialog.locator("svg.line circle.dot")).toHaveCount(1);
  await history.reply(numericReply(history.clock, DAY, { count: 1 }));
  await history.period("7 days");
  await expect(history.dialog.locator("svg.line circle.dot")).toHaveCount(1);
  await expect(history.dialog.locator("svg.line path.stroke")).toHaveCount(0);
});

test("a longer period never shows a lower peak than the shorter one inside it", async ({
  page,
  baseURL,
}) => {
  const history = await openHistoryPage(page, baseURL);
  await history.reply(withPeak(history.clock, DAY));
  await history.open(TEMP);
  await expect(history.dialog.getByRole("row", { name: /Highest/ })).toContainText("31.5");
  // the source keeps the real extremes of the buckets, even when a bucket is wide
  await history.reply(
    numericReply(history.clock, 30 * DAY, {
      count: 180,
      mean: () => 21,
      min: (i) => (i === 175 ? 9.5 : 20),
      max: (i) => (i === 175 ? 31.5 : 22),
    }),
  );
  await history.period("30 days");
  await expect(history.dialog.getByRole("row", { name: /Highest/ })).toContainText("31.5");
  await expect(history.dialog.getByRole("row", { name: /Lowest/ })).toContainText("9.5");
});

test("spans: our words, newest first, the duration, a gap in words and a bar per period", async ({
  page,
  baseURL,
}) => {
  const history = await openHistoryPage(page, baseURL);
  await history.reply(
    spansReply(history.clock, [
      { fromAgo: 20, toAgo: 12, value: "on" },
      { fromAgo: 12, toAgo: 8, value: "unavailable", availability: "unavailable" },
      { fromAgo: 8, toAgo: 3, value: "off" },
      { fromAgo: 3, toAgo: 0, value: "on" },
    ]),
  );
  await history.open("light.kitchen");
  const rows = history.dialog.locator("tbody tr");
  await expect(rows).toHaveCount(4);
  await expect(rows.nth(0)).toContainText("On");
  await expect(rows.nth(0)).toContainText("3 h");
  await expect(rows.nth(1)).toContainText("Off");
  await expect(rows.nth(2)).toContainText("No report");
  await expect(rows.nth(2)).toContainText("4 h");
  await expect(rows.nth(3)).toContainText("8 h");
  await expect(history.dialog).toContainText("4 changes");
  await expect(history.dialog).toContainText("Data from");
  // the gap is a piece of its own, drawn dashed, and not off or closed
  const tones = await history.dialog
    .locator("svg.bar .piece")
    .evaluateAll((nodes) => nodes.map((n) => n.getAttribute("data-tone")));
  expect(tones).toEqual(["active", "gap", "idle", "active"]);
  await expect(history.dialog.locator(".legend")).toContainText("No report");
});

test("spans: a hole between two reports is a gap too, and at most 100 changes are listed", async ({
  page,
  baseURL,
}) => {
  const history = await openHistoryPage(page, baseURL);
  await history.reply(
    spansReply(history.clock, [
      { fromAgo: 20, toAgo: 15, value: "on" },
      { fromAgo: 10, toAgo: 2, value: "off" },
    ]),
  );
  await history.open("light.kitchen");
  await expect(history.dialog.locator("tbody tr")).toHaveCount(4);
  await expect(history.dialog.locator("tbody tr").nth(2)).toContainText("No report");
  // 150 changes of 6 minutes each
  await history.reply({
    kind: "spans",
    spans: Array.from({ length: 150 }, (_, i) => ({
      from: history.clock - (150 - i) * 360_000,
      to: history.clock - (149 - i) * 360_000,
      value: i % 2 === 0 ? "on" : "off",
      availability: "available",
    })),
  });
  await history.period("7 days");
  await expect(history.dialog.locator("tbody tr")).toHaveCount(100);
  await expect(history.dialog).toContainText("50 older changes not shown");
  // a long list scrolls inside the sheet: the dialog never grows past the window
  const box = await history.dialog.boundingBox();
  const height = page.viewportSize()?.height ?? 0;
  expect(box?.height ?? 0).toBeLessThanOrEqual(height);
  expect(
    await history.dialog.locator(".sheet").evaluate((el) => el.scrollHeight > el.clientHeight),
  ).toBe(true);
});

test("spans in Dutch: our words, and a state that has no word is 'Andere status', never its text", async ({
  page,
  baseURL,
}) => {
  const history = await openHistoryPage(page, baseURL, { language: "nl" });
  await history.reply(
    spansReply(history.clock, [
      { fromAgo: 6, toAgo: 4, value: "<b>on</b>" },
      { fromAgo: 4, toAgo: 0, value: "on" },
    ]),
  );
  await history.open("light.kitchen");
  const rows = history.dialog.locator("tbody tr");
  await expect(rows.nth(0)).toContainText("Aan");
  await expect(rows.nth(1)).toContainText("Andere status");
  await expect(history.dialog).not.toContainText("<b>");
  await expect(history.dialog.getByRole("button", { name: "24 uur" })).toBeVisible();
  await expect(history.dialog.getByRole("button", { name: "Sluiten" })).toBeVisible();
});

test.describe("the days follow the calendar of the browser", () => {
  test.use({ timezoneId: "Europe/Amsterdam" });

  test("a day where the clock goes forward is 23 hours, and eight bars cover a week", async ({
    page,
    baseURL,
  }) => {
    // 29 March 2027, 12:00 in Amsterdam: the day before has only 23 hours
    const clock = new Date("2027-03-29T10:00:00Z").getTime();
    const history = await openHistoryPage(page, baseURL, { clock });
    await history.reply({
      kind: "spans",
      spans: [{ from: clock - 7 * DAY, to: clock, value: "on", availability: "available" }],
    });
    await history.open("light.kitchen");
    await history.period("7 days");
    await expect(history.dialog.locator(".day")).toHaveCount(8);
    // the day of 28 March is full, from its midnight to the next one, in 23 hours
    const widths = await history.dialog.locator(".day").evaluateAll((days) =>
      days.map((d) => {
        const piece = d.querySelector(".piece");
        return [piece?.getAttribute("x"), piece?.getAttribute("width")];
      }),
    );
    expect(widths[6]).toEqual(["0", "1000"]);
    expect(widths[0]?.[0]).not.toBe("0");
  });
});

test("focus goes into the dialog, stays there, and comes back to the trigger on Escape", async ({
  page,
  baseURL,
}) => {
  const history = await openHistoryPage(page, baseURL);
  await history.reply(withPeak(history.clock));
  await history.trigger().focus();
  await history.open(TEMP);
  expect(await history.focused()).toContain("Close");
  // Tab goes round inside the dialog, never out of it
  const seen = new Set<string>();
  for (let i = 0; i < 8; i += 1) {
    await page.keyboard.press("Tab");
    const now = await history.focused();
    seen.add(now);
    expect(now).not.toContain("Another control");
    expect(now).not.toContain("Open history");
  }
  expect(seen.size).toBeGreaterThanOrEqual(4);
  await page.keyboard.press("Shift+Tab");
  expect(await history.focused()).not.toContain("Another control");
  await page.keyboard.press("Escape");
  await expect(history.dialog).toHaveCount(0);
  expect(await history.focused()).toContain("Open history");
});

test("the periods work with the keyboard", async ({ page, baseURL }) => {
  const history = await openHistoryPage(page, baseURL);
  await history.reply(withPeak(history.clock));
  await history.open(TEMP);
  await history.dialog.getByRole("button", { name: "7 days" }).focus();
  await page.keyboard.press("Enter");
  await expect(history.dialog.getByRole("button", { name: "7 days" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.keyboard.press("Space");
  expect((await history.requests()).length).toBe(2);
  const outline = await history.dialog
    .getByRole("button", { name: "7 days" })
    .evaluate((el) => getComputedStyle(el).outlineStyle);
  expect(outline).not.toBe("none");
});

test("the backdrop closes it, and a tap inside does not", async ({ page, baseURL }) => {
  const history = await openHistoryPage(page, baseURL);
  await history.reply(withPeak(history.clock));
  await history.open(TEMP);
  await history.dialog.locator("h2").click();
  await expect(history.dialog).toBeVisible();
  await page.mouse.click(2, 2);
  await expect(history.dialog).toHaveCount(0);
  expect(await history.focused()).toContain("Open history");
});

test("when the trigger left the page, the focus goes to a sensible place and not nowhere", async ({
  page,
  baseURL,
}) => {
  const history = await openHistoryPage(page, baseURL);
  await history.reply(withPeak(history.clock));
  await history.open(TEMP);
  await page.evaluate(() => window.__history.removeTrigger());
  await page.keyboard.press("Escape");
  await expect(history.dialog).toHaveCount(0);
  expect(await history.focused()).toContain("Another control");
});

test("the item leaving the house closes it and aborts the request", async ({ page, baseURL }) => {
  const history = await openHistoryPage(page, baseURL);
  await history.hold();
  await history.open(TEMP);
  await history.setHome({ without: [TEMP] });
  await expect(history.dialog).toHaveCount(0);
  await expect.poll(async () => (await history.requests())[0]?.aborted).toBe(true);
});

for (const theme of THEMES) {
  test(`axe: no violations in ${theme}, with numbers, spans, and a failure`, async ({
    page,
    baseURL,
  }) => {
    const history = await openHistoryPage(page, baseURL, { theme });
    await history.reply(withPeak(history.clock));
    await history.open(TEMP);
    await expect(history.dialog).toContainText("31.5");
    await history.axe();
    await history.reply(
      spansReply(history.clock, [
        { fromAgo: 20, toAgo: 12, value: "on" },
        { fromAgo: 12, toAgo: 8, value: "unknown", availability: "unknown" },
        { fromAgo: 8, toAgo: 0, value: "off" },
      ]),
    );
    await history.dialog.getByRole("button", { name: "Close" }).click();
    await history.open("light.kitchen");
    await expect(history.dialog).toContainText("No report");
    await history.axe();
    await history.reply({ kind: "error", code: "failed" });
    await history.period("7 days");
    await expect(history.dialog).toContainText("The history did not load");
    await history.axe();
  });
}

test("with text at 200 % nothing is cut, in both languages", async ({ page, baseURL }) => {
  for (const language of ["en", "nl"]) {
    await page.unroute(`${baseURL}/__history/preview.html`);
    const history = await openHistoryPage(page, baseURL, { language });
    await history.reply(
      spansReply(history.clock, [
        { fromAgo: 20, toAgo: 12, value: "on" },
        { fromAgo: 12, toAgo: 8, value: "unavailable", availability: "unavailable" },
        { fromAgo: 8, toAgo: 0, value: "off" },
      ]),
    );
    await history.open("light.kitchen");
    await fitsSheet(page);
    await page.evaluate(() => {
      const host = document.querySelector("snugboard-history-preview") as HTMLElement;
      const style = getComputedStyle(host);
      for (const name of ["label", "meta", "body", "row-title", "number-small", "page-title"]) {
        const value = Number.parseFloat(style.getPropertyValue(`--sb-font-size-${name}`));
        if (value > 0) host.style.setProperty(`--sb-font-size-${name}`, `${value * 2}px`);
      }
    });
    await fitsSheet(page);
    await history.reply(withPeak(history.clock));
    await history.dialog
      .getByRole("button", { name: /7|uur|days/ })
      .nth(1)
      .click();
    await fitsSheet(page);
  }
});

test("the tree of a screen reader has the table and the list, and not the picture", async ({
  page,
  baseURL,
}) => {
  const history = await openHistoryPage(page, baseURL);
  await history.reply(withPeak(history.clock));
  await history.open(TEMP);
  await expect(history.dialog).toContainText("31.5");
  const numbers = await history.dialog.ariaSnapshot();
  expect(numbers).toContain("Hall temperature");
  expect(numbers).toContain('group "Period"');
  expect(numbers).toContain('button "24 hours" [pressed]');
  expect(numbers).toContain("rowheader");
  expect(numbers).toContain("Highest");
  expect(numbers).toContain("Between 9.5");
  expect(numbers).not.toMatch(/\bimg\b|graphics|svg/);
  await expect(history.dialog.locator(".graph")).toHaveAttribute("aria-hidden", "true");
  await history.reply(spansReply(history.clock, [{ fromAgo: 5, toAgo: 0, value: "on" }]));
  await history.dialog.getByRole("button", { name: "Close" }).click();
  await history.open("light.kitchen");
  const spans = await history.dialog.ariaSnapshot();
  expect(spans).toContain("table");
  expect(spans).toContain("columnheader");
  expect(spans).toContain("1 change");
  expect(spans).not.toMatch(/\bimg\b|graphics/);
});

test("hostile text stays text: a name with markup, a unit, a state, and no error", async ({
  page,
  baseURL,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  const history = await openHistoryPage(page, baseURL);
  await history.reply(
    numericReply(history.clock, DAY, {
      unit: '</text><script>document.title="x"</script><img src=x onerror=alert(1)>\u202e',
    }),
  );
  await history.open("sensor.garage_temperature");
  await expect(history.dialog.locator("h2")).toContainText("<img src=x onerror=document.title=1>");
  await expect(history.dialog.getByRole("row", { name: /Highest/ })).toContainText(
    "</text><scri\u2026",
  );
  expect(await history.dialog.locator("img, script").count()).toBe(0);
  expect(
    await history.dialog
      .locator("svg *")
      .evaluateAll((n) =>
        n
          .map((e) => e.localName)
          .filter((x) => !["svg", "line", "path", "circle", "rect"].includes(x)),
      ),
  ).toEqual([]);
  expect(await page.title()).toBe("History");
  expect(errors).toEqual([]);
});

test("it has no way to call a service, and the page sees none", async ({ page, baseURL }) => {
  const history = await openHistoryPage(page, baseURL);
  await history.reply(withPeak(history.clock));
  await history.open(TEMP);
  await history.period("7 days");
  await history.period("30 days");
  const errors = await page.evaluate(() => window.__history.requests.length);
  expect(errors).toBe(3);
  await history.dialog.getByRole("button", { name: "Close" }).click();
});
