// An honest history pop-up in a real browser (second repair, M2, M4 and L2): a door that never
// changed says 0 changes, a stretch without data is said in words, a clock of Home Assistant that
// is not known is said and the periods still end somewhere sensible, and days follow the time zone
// of Home Assistant and not the one of the tablet.
import { expect, test } from "../fixtures.ts";
import { HOUR, numericReply, openHistoryPage, spansReply } from "./history-page.ts";

const DAY = 24 * HOUR;
const TEMP = "sensor.hall_temperature";

test("a door that never changed in the period says 0 changes", async ({ page, baseURL }) => {
  const history = await openHistoryPage(page, baseURL);
  await history.reply(spansReply(history.clock, [{ fromAgo: 3 * 24, toAgo: 0, value: "off" }]));
  await history.open("binary_sensor.hall_motion");
  await expect(history.dialog).toContainText("0 changes");
  await expect(history.dialog.locator("tbody tr")).toHaveCount(1);
});

test("a change inside the period is counted, the state from before is not", async ({
  page,
  baseURL,
}) => {
  const history = await openHistoryPage(page, baseURL);
  await history.reply(
    spansReply(history.clock, [
      { fromAgo: 3 * 24, toAgo: 10, value: "off" },
      { fromAgo: 10, toAgo: 0, value: "on" },
    ]),
  );
  await history.open("binary_sensor.hall_motion");
  await expect(history.dialog).toContainText("1 change");
});

test("a stretch without data is said, with its times, and the line breaks there", async ({
  page,
  baseURL,
}) => {
  const history = await openHistoryPage(page, baseURL);
  await history.reply(numericReply(history.clock, DAY, { holes: [8, 9, 10] }));
  await history.open(TEMP);
  const notes = history.dialog.locator("[data-hole]");
  await expect(notes).toHaveCount(1);
  await expect(notes.first()).toContainText(/^No data from .+ to .+/);
  expect(await history.dialog.locator(".graph svg.line .stroke").count()).toBe(2);
});

test("at most three stretches are listed, and the rest is counted", async ({ page, baseURL }) => {
  const history = await openHistoryPage(page, baseURL);
  await history.reply(numericReply(history.clock, DAY, { holes: [2, 4, 6, 8, 10, 12], count: 24 }));
  await history.open(TEMP);
  await expect(history.dialog.locator("[data-hole]")).toHaveCount(3);
  await expect(history.dialog).toContainText("3 more stretches without data");
});

test("without a hole in the data nothing about holes is said", async ({ page, baseURL }) => {
  const history = await openHistoryPage(page, baseURL);
  await history.reply(numericReply(history.clock, DAY));
  await history.open(TEMP);
  await expect(history.dialog.locator("[data-hole]")).toHaveCount(0);
  await expect(history.dialog).not.toContainText("No data from");
});

test("the words are Dutch in Dutch", async ({ page, baseURL }) => {
  const history = await openHistoryPage(page, baseURL, { language: "nl" });
  await history.reply(numericReply(history.clock, DAY, { holes: [8, 9, 10] }));
  await history.open(TEMP);
  await expect(history.dialog.locator("[data-hole]").first()).toContainText(/^Geen gegevens van /);
  await history.reply(spansReply(history.clock, [{ fromAgo: 72, toAgo: 0, value: "off" }]));
  await history.dialog.getByRole("button", { name: "Sluiten" }).click();
  await history.open("binary_sensor.hall_motion");
  await expect(history.dialog).toContainText("0 wijzigingen");
});

test("when the time of Home Assistant is not known the pop-up says so and the period still ends now", async ({
  page,
  baseURL,
}) => {
  const history = await openHistoryPage(page, baseURL);
  await page.evaluate(() => {
    window.__history.clockKnown = false;
  });
  await history.reply(numericReply(history.clock, DAY));
  const before = Date.now();
  await history.open(TEMP);
  await expect(history.dialog).toContainText("The time of Home Assistant is not known");
  const [asked] = await history.requests();
  expect(asked?.end).toBeGreaterThanOrEqual(before - 5_000);
  expect(asked?.end).toBeLessThanOrEqual(Date.now() + 5_000);
  expect((asked?.end ?? 0) - (asked?.start ?? 0)).toBe(DAY);
});

test("when the time is known it is not said", async ({ page, baseURL }) => {
  const history = await openHistoryPage(page, baseURL);
  await history.reply(numericReply(history.clock, DAY));
  await history.open(TEMP);
  await expect(history.dialog).not.toContainText("is not known");
});

test.describe("the time zone of Home Assistant", () => {
  test.use({ timezoneId: "Europe/Amsterdam" });

  test("a zone that is not the tablet's is said, and the times are in that zone", async ({
    page,
    baseURL,
  }) => {
    const history = await openHistoryPage(page, baseURL, {
      clock: Date.UTC(2026, 11, 29, 10, 0, 0),
    });
    await page.evaluate(() => {
      window.__history.timeZone = "Pacific/Auckland";
    });
    await history.setHome();
    await history.reply(
      spansReply(history.clock, [
        { fromAgo: 5, toAgo: 3, value: "off" },
        { fromAgo: 3, toAgo: 0, value: "on" },
      ]),
    );
    await history.open("binary_sensor.hall_motion");
    await expect(history.dialog).toContainText(
      "Days start at midnight in the time zone of Home Assistant (Pacific/Auckland)",
    );
    // 10:00 UTC minus 3 hours is 07:00 UTC, which is 20:00 in Auckland (UTC+13) and 08:00 in Amsterdam.
    const first = await history.dialog.locator("tbody tr").first().innerText();
    expect(first).toMatch(/08:00 PM|20:00/);
    expect(first).not.toMatch(/08:00 AM/);
  });

  test("the zone of the tablet, a missing zone and a name that is not a zone say nothing", async ({
    page,
    baseURL,
  }) => {
    const history = await openHistoryPage(page, baseURL);
    await history.reply(spansReply(history.clock, [{ fromAgo: 5, toAgo: 0, value: "on" }]));
    for (const zone of [undefined, "Europe/Amsterdam", "Not/AZone", "", "<b>x</b>"]) {
      await page.evaluate((z) => {
        window.__history.timeZone = z;
      }, zone);
      await history.setHome();
      await history.open("binary_sensor.hall_motion");
      await expect(history.dialog).not.toContainText("time zone of Home Assistant");
      await history.dialog.getByRole("button", { name: "Close" }).click();
    }
  });

  test("seven days across the change of the clock are eight bars, each day once", async ({
    page,
    baseURL,
  }) => {
    // Two days after the clock went forward in Amsterdam.
    const history = await openHistoryPage(page, baseURL, {
      clock: Date.UTC(2026, 2, 31, 10, 0, 0),
    });
    await page.evaluate(() => {
      window.__history.timeZone = "Europe/Amsterdam";
    });
    await history.setHome();
    await history.reply(spansReply(history.clock, [{ fromAgo: 24 * 8, toAgo: 0, value: "on" }]));
    await history.open("binary_sensor.hall_motion");
    await history.period("7 days");
    const labels = await history.dialog.locator(".day-label").allInnerTexts();
    expect(labels).toHaveLength(8);
    expect(new Set(labels).size).toBe(8);
  });
});

test("the labels of the table are whole words, on a phone too", async ({ page, baseURL }) => {
  for (const language of ["en", "nl"]) {
    const history = await openHistoryPage(page, baseURL, { language });
    await history.reply(numericReply(history.clock, DAY));
    await history.open(TEMP);
    const labels = history.dialog.locator("tbody th");
    await expect(labels.first()).toBeVisible();
    for (const label of await labels.all()) {
      const lines = await label.evaluate((element) => {
        const range = document.createRange();
        range.selectNodeContents(element);
        return new Set(Array.from(range.getClientRects(), (box) => Math.round(box.top))).size;
      });
      expect(lines, `${language}: ${await label.innerText()}`).toBe(1);
    }
    await page.unrouteAll();
  }
});
