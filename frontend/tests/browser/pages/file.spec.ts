// Settings into a file and back (docs/contracts/2.7b-file-page.md), in the demo.
import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { expect, test } from "../fixtures.ts";

const file = (page: Page) => page.locator("snugboard-edit-file");
const done = (page: Page) => page.locator("snugboard-edit-bar .main");
const said = (page: Page) => page.locator("snugboard-edit-bar").getByRole("status");
const axe = async (page: Page) =>
  expect((await new AxeBuilder({ page }).analyze()).violations.map(({ id }) => id)).toEqual([]);

async function open(page: Page, settings = "room", more = ""): Promise<void> {
  await page.goto(`/demo.html?house=default&settings=${settings}&lang=en${more}`);
  await page.locator(".round.gear").click();
  await page.locator("snugboard-edit-look .files").click();
  await expect(file(page).locator("#save")).toBeFocused();
}
const forEverybody = (page: Page) => page.locator("snugboard-edit-bar .switch").click();

const text = (settings: object, more: object = {}) =>
  JSON.stringify({ snugboard_settings: 4, left_out: [], settings, ...more });

async function paste(page: Page, what: string): Promise<void> {
  await file(page).locator(".paste").fill(what);
  await file(page).getByRole("button", { name: "Look at the text" }).click();
}

test("a file out has no names unless somebody asks, and says what that means", async ({ page }) => {
  await open(page);
  // Nothing of your own yet.
  await expect(file(page)).toContainText("there is nothing to save");
  await expect(file(page).locator(".save")).toHaveCount(0);
  await forEverybody(page);
  const names = file(page).getByRole("checkbox", { name: "With the 2 names of rooms and things" });
  await expect(names).not.toBeChecked();
  await expect(names).toHaveAccessibleDescription(/who sleeps where/);
  await axe(page);

  const save = async () => {
    const waiting = page.waitForEvent("download");
    await file(page).getByRole("button", { name: "Save the file" }).click();
    const download = await waiting;
    expect(download.suggestedFilename()).toBe("snugboard-settings.json");
    return readFileSync(await download.path(), "utf8");
  };
  const without = await save();
  expect(JSON.parse(without)).toMatchObject({
    snugboard_settings: 4,
    left_out: ["accessibility", "names"],
  });
  expect(without).not.toContain("The big room");
  await expect(said(page)).toContainText("The file is ready.");
  // The same as text, for a device that keeps no files.
  await expect(file(page).locator(".same")).toHaveValue(without);
  await names.check();
  expect(await save()).toContain("The big room");
  await axe(page);
});

test("a file in: what it changes, before anything is kept", async ({ page }) => {
  await open(page, "none");
  const settings = {
    theme: "grey",
    rooms_order: ["bathroom", "nowhere"],
    rooms: { hall: { hidden: true }, bathroom: { name: "Spa" } },
    items: { "light.nowhere": { hidden: true } },
  };
  await file(page)
    .locator("input[type=file]")
    .setInputFiles({
      name: "mine.json",
      mimeType: "application/json",
      buffer: Buffer.from(text(settings)),
    });
  await expect(file(page).locator("#result")).toBeFocused();
  await expect(file(page).locator('[data-part="hidden-rooms"] li')).toHaveText(["Hall"]);
  await expect(file(page).locator('[data-part="renamed"] li')).toHaveText(["Bathroom becomes Spa"]);
  await expect(file(page).locator('[data-part="order"]')).toBeVisible();
  await expect(file(page).locator('[data-part="missing"] h3')).toHaveText(
    "2 things in it are not in this home:",
  );
  await expect(file(page).locator('[data-part="missing"] li')).toHaveText([
    "nowhere",
    "light.nowhere",
  ]);
  // It shows on the whole page, and the switch to everybody waits: it would be another change.
  await expect(page.locator("snugboard-demo-root")).toHaveAttribute("data-theme", "grey");
  await expect(page.locator("snugboard-edit-bar .switch")).toHaveCount(0);
  await axe(page);

  // Not this file.
  await file(page).getByRole("button", { name: "Do not use this file" }).click();
  await expect(file(page).locator("input[type=file]")).toBeFocused();
  await expect(page.locator("snugboard-demo-root")).toHaveAttribute("data-theme", "black");

  // Cancel keeps nothing.
  await paste(page, text(settings));
  await expect(file(page).locator("#result")).toBeFocused();
  await page.locator("snugboard-edit-bar .cancel").click();
  await expect(page.locator(".round.gear")).toBeFocused();
  await expect(page.locator('snugboard-room-tile[area-id="hall"]')).toHaveCount(1);

  // Done keeps it.
  await page.locator(".round.gear").click();
  await page.locator("snugboard-edit-look .files").click();
  await paste(page, text(settings));
  await expect(file(page).locator("#result")).toBeFocused();
  await done(page).click();
  await expect(page.locator(".round.gear")).toBeFocused();
  await expect(page.locator('snugboard-room-tile[area-id="hall"]')).toHaveCount(0);
  await expect(page.locator('snugboard-room-tile[area-id="bathroom"]')).toContainText("Spa");
});

test("a file that is refused says why, and changes nothing", async ({ page }) => {
  await open(page, "none");
  const wrong = file(page).getByRole("alert");
  for (const [what, words] of [
    ["", "This is not a file of Snugboard."],
    ["hello", "This is not a file of Snugboard."],
    ["{}", "This is not a file of Snugboard."],
    [text({}, { snugboard_settings: 99 }), "This file is from a newer version of Snugboard."],
    [text({ deliberate: [] }), "This file tries to change the safety settings."],
    [text({ nonsense: 1 }), "The place in the file: /nonsense"],
    [text({ ["n".repeat(200)]: 1 }), `The place in the file: /${"n".repeat(59)}\u2026`],
    ["x".repeat(300_000), "This file is too large."],
  ] as const) {
    await paste(page, what);
    await expect(wrong).toContainText(words);
    await expect(file(page).locator("#result")).toHaveCount(0);
  }
  await axe(page);
  await file(page)
    .locator("input[type=file]")
    .setInputFiles({
      name: "film.json",
      mimeType: "application/json",
      buffer: Buffer.alloc(2_000_000, "x"),
    });
  await expect(wrong).toContainText("This file is too large.");
  // One that changes nothing is no fault.
  await paste(page, text({}));
  await expect(said(page)).toContainText("This file changes nothing.");
  await expect(wrong).toBeEmpty();
});

test("what a file leaves out stays, and the words for that are there", async ({ page }) => {
  await open(page);
  await forEverybody(page);
  await paste(page, text({ theme: "white" }, { left_out: ["names"] }));
  await expect(file(page).locator("#result")).toBeFocused();
  await expect(file(page).locator('[data-part="renamed"]')).toHaveCount(0);
  // The rest of the layer goes: the lamp that was hidden comes back.
  await expect(file(page).locator('[data-part="shown-items"] li')).toHaveCount(1);
});

test("hostile names are text, a long list starts with a part, and nothing is wider than the page", async ({
  page,
}) => {
  await page.goto("/demo.html?house=huge&settings=none&lang=nl");
  await page.locator(".round.gear").click();
  await page.locator("snugboard-edit-look .files").click();
  await expect(file(page).locator("#save")).toBeFocused();
  const rooms = Object.fromEntries(
    Array.from({ length: 40 }, (_, index) => [
      `room-${index + 1}`,
      { hidden: index > 0, name: `<img src=x onerror=alert(1)>${"w".repeat(50)}` },
    ]),
  );
  await file(page).locator(".paste").fill(text({ rooms }));
  await file(page).getByRole("button", { name: "Bekijk de tekst" }).click();
  await expect(file(page).locator("#result")).toBeFocused();
  const hidden = file(page).locator('[data-part="hidden-rooms"]');
  await expect(hidden.locator("li")).toHaveCount(12);
  await hidden.getByRole("button", { name: "Toon alle 39" }).click();
  await expect(hidden.locator("li")).toHaveCount(39);
  await expect(file(page).locator("img")).toHaveCount(0);
  const wide = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(wide).toBeLessThanOrEqual(0);
});

test("without a connection it says so, and the same button works after that", async ({ page }) => {
  await open(page, "none");
  await file(page).evaluate((element) => {
    const { editor } = element as unknown as { editor: { send: (...all: unknown[]) => unknown } };
    const real = editor.send.bind(editor);
    editor.send = () => {
      editor.send = real;
      return Promise.reject({ code: "not_connected" });
    };
  });
  await paste(page, text({ theme: "grey" }));
  await expect(file(page).getByRole("alert")).toContainText("There is no connection.");
  await file(page).getByRole("button", { name: "Look at the text" }).click();
  await expect(file(page).locator("#result")).toBeFocused();
});
