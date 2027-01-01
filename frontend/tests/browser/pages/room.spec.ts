// The pencil of a room (docs/contracts/2.5a-room.md), in the demo and with ordinary buttons.
import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { openDemo, problems } from "../demo-page.ts";
import { expect, test } from "../fixtures.ts";

const editor = (page: Page) => page.locator("snugboard-edit-room");
const thing = (page: Page, id: string) => editor(page).locator(`.thing[data-id="${id}"]`);
const bar = (page: Page) => page.locator("snugboard-edit-bar");
const status = (page: Page) => bar(page).getByRole("status");
const roomPage = (page: Page) => page.locator("snugboard-room-page");
const title = (page: Page) => page.locator(".page-title");
const lights = (page: Page) =>
  editor(page)
    .locator('[data-group="lights"] .thing')
    .evaluateAll((all) => all.map((one) => (one as HTMLElement).dataset.id));

const CEILING = "light.living_room_ceiling";

async function open(page: Page, room: string, search = "") {
  const seen = await openDemo(page, `?house=default&room=${room}${search}`);
  await expect(roomPage(page)).toBeVisible();
  return seen;
}
async function edit(page: Page, room: string, search = "") {
  const seen = await open(page, room, search);
  await page.locator(".pencil").click();
  await expect(editor(page).locator(".thing").first()).toBeVisible();
  return seen;
}
async function done(page: Page) {
  await bar(page).locator(".main").click();
  await expect(bar(page)).toHaveCount(0);
}
/** Without a reload: the demo forgets its settings then. */
async function walkTo(page: Page, name: string) {
  await toHome(page);
  await page.locator("snugboard-room-tile").filter({ hasText: name }).locator(".main").click();
  await expect(title(page)).toHaveText(name);
}
const toHome = (page: Page) => page.locator('.nav-item[data-page="home"]').click();

test("who changes the home does not download the pencil of a room", async ({ page }) => {
  const files: string[] = [];
  page.on("response", async (response) => {
    if (response.url().endsWith(".js")) files.push(await response.text());
  });
  await openDemo(page, "?house=default");
  await page.locator(".pencil").click();
  await expect(page.locator("snugboard-edit-home")).toBeVisible();
  await page.waitForLoadState("networkidle");
  expect(files.filter((text) => text.includes("What lights this room up"))).toEqual([]);
});

test("another order with the arrows: said, kept after Done, and gone after Cancel", async ({
  page,
}) => {
  await edit(page, "living-room");
  const before = await lights(page);
  expect(before).toHaveLength(2);
  const [first] = before as [string];
  await thing(page, first).locator(".later").click();
  expect(await lights(page)).toEqual([...before].reverse());
  await expect(status(page)).toContainText("is now 2 of 2.");
  await expect(thing(page, first).locator(".later")).toHaveAttribute("aria-disabled", "true");
  await bar(page).locator(".cancel").click();
  await expect(bar(page)).toHaveCount(0);
  await expect(page.locator(".pencil")).toBeFocused();
  await page.locator(".pencil").click();
  await expect.poll(() => lights(page)).toEqual(before);
  await thing(page, first).locator(".later").click();
  await done(page);
  await page.locator(".pencil").click();
  await expect.poll(() => lights(page)).toEqual([...before].reverse());
});

test("dragging with a mouse gives the same", async ({ page }) => {
  await edit(page, "living-room");
  const before = (await lights(page)) as string[];
  const box = async (id: string) => {
    const at = await thing(page, id).boundingBox();
    if (at === null) throw new Error("no thing");
    return at;
  };
  await thing(page, before[0] as string).evaluate((one) => one.scrollIntoView({ block: "center" }));
  const [from, to] = [await box(before[0] as string), await box(before[1] as string)];
  await page.mouse.move(from.x + 8, from.y + 8);
  await page.mouse.down();
  await page.mouse.move(to.x + 8, to.y + to.height / 2 + 8, { steps: 8 });
  await page.mouse.up();
  await expect.poll(() => lights(page)).toEqual([...before].reverse());
});

test("a hidden lamp is gone from the pages and does not count, and can come back", async ({
  page,
}) => {
  await edit(page, "living-room");
  const button = thing(page, CEILING).locator(".hide");
  await button.click();
  await expect(status(page)).toContainText("That only tidies the screen");
  await expect(status(page)).toContainText("Security still shows it");
  await expect(button).toHaveAccessibleName("Show Living room ceiling");
  await expect(button).toBeFocused();
  await expect(thing(page, CEILING)).toContainText("Hidden");
  await done(page);
  await expect(roomPage(page)).not.toContainText("Living room ceiling");
  await page.locator('.nav-item[data-page="lamps"]').click();
  await expect(page.locator("snugboard-kind-page")).toBeVisible();
  await expect(page.locator("snugboard-kind-page")).not.toContainText("Living room ceiling");
  await walkTo(page, "Living room");
  await page.locator(".pencil").click();
  await thing(page, CEILING).locator(".hide").click();
  await done(page);
  await expect(roomPage(page)).toContainText("Living room ceiling");
});

test("names: of the room and of a thing, everywhere, as text only", async ({ page }) => {
  await edit(page, "kitchen");
  await editor(page).getByRole("textbox", { name: "Name of the room" }).fill("<b>Cook</b> ing");
  await editor(page).getByRole("textbox", { name: "Name of the room" }).press("Tab");
  await expect(title(page)).toHaveText("<b>Cook</b> ing");
  const lamp = thing(page, "light.kitchen_counter");
  await lamp.locator(".rename").click();
  const box = lamp.getByRole("textbox");
  await expect(box).toBeFocused();
  await box.fill("  Worktop\u202e  ");
  await box.press("Tab");
  await expect(box).toHaveValue("Worktop");
  await expect(lamp.locator(".words")).toHaveText("Worktop");
  await expect(lamp).toContainText("the name in Home Assistant: Kitchen counter.");
  await done(page);
  await expect(roomPage(page)).toContainText("Worktop");
  await toHome(page);
  const tile = page.locator("snugboard-room-tile").filter({ hasText: "<b>Cook</b> ing" });
  await expect(tile).toHaveCount(1);
  await tile.locator(".main").click();
  // Empty again is the name of Home Assistant.
  await page.locator(".pencil").click();
  await editor(page).getByRole("textbox", { name: "Name of the room" }).fill("");
  await editor(page).getByRole("textbox", { name: "Name of the room" }).press("Tab");
  await expect(title(page)).toHaveText("Kitchen");
});

test("a lock with another name says in the question what it is in Home Assistant", async ({
  page,
}) => {
  await edit(page, "hall");
  const lock = thing(page, "lock.front_door");
  await lock.locator(".rename").click();
  await lock.getByRole("textbox").fill("Garage light");
  await lock.getByRole("textbox").press("Tab");
  await done(page);
  await roomPage(page)
    .getByRole("button", { name: /Unlock/ })
    .first()
    .click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Garage light");
  await expect(dialog).toContainText("In Home Assistant: Front door");
  await expect(dialog).toHaveAccessibleName(/In Home Assistant: Front door/);
});

test("something from another room: on this page too, and still in its own", async ({ page }) => {
  await edit(page, "kitchen");
  const part = editor(page).getByRole("button", { name: /^Also show from another room/ });
  await part.click();
  const list = editor(page).locator('[data-part="extra"] snugboard-pick-list');
  await list.getByRole("searchbox").fill("hall light");
  await list.getByRole("checkbox", { name: /Hall light/ }).click();
  await expect(part).toContainText("1 chosen");
  await expect(thing(page, "light.hall")).toContainText("From Hall");
  await done(page);
  await expect(roomPage(page)).toContainText("Hall light");
  await page.locator(".pencil").click();
  await thing(page, "light.hall").getByRole("button", { name: "Take away Hall light" }).click();
  await expect(thing(page, "light.hall")).toHaveCount(0);
  await expect(status(page)).toContainText("You still find it in Hall.");
  await done(page);
  await walkTo(page, "Hall");
  await expect(roomPage(page)).toContainText("Hall light");
});

test("what lights a room up: nothing, or only what is chosen", async ({ page }) => {
  await openDemo(page, "?house=default");
  const tile = page.locator("snugboard-room-tile").filter({ hasText: "Bedroom 1" });
  await expect(tile.locator(".tile")).toHaveAttribute("data-in-use", "");
  await tile.locator(".main").click();
  await page.locator(".pencil").click();
  const part = editor(page).getByRole("button", { name: /^What lights this room up/ });
  await expect(part).toContainText("Automatic");
  await part.click();
  await editor(page).getByRole("radio", { name: "Only what I choose" }).click();
  await expect(part).toContainText("1 chosen");
  await editor(page)
    .getByRole("checkbox", { name: /Bedroom 1 lamp/ })
    .click();
  await expect(part).toContainText("Nothing");
  await done(page);
  await toHome(page);
  await expect(tile.locator(".tile")).not.toHaveAttribute("data-in-use", "");
});

test("for everybody: the same changes go to the layer of the house", async ({ page }) => {
  await edit(page, "living-room");
  await thing(page, CEILING).locator(".hide").click();
  await bar(page).locator(".switch").click();
  await expect(thing(page, CEILING)).toContainText("Hidden");
  await done(page);
  await page.locator(".pencil").click();
  // For this person nothing is stored: showing it again is a choice against the house.
  await expect(thing(page, CEILING)).toContainText("Hidden");
});

test("the example of the demo: every change of a room at once", async ({ page }) => {
  await openDemo(page, "?house=default&settings=room");
  await expect(page.locator("snugboard-room-tile").first()).toContainText("The big room");
  await page.locator("snugboard-room-tile").first().locator(".main").click();
  await expect(title(page)).toHaveText("The big room");
  await expect(roomPage(page)).toContainText("My favourite lamp");
});

test("things without a room: names and hiding, no order", async ({ page }) => {
  await openDemo(page, "?house=default");
  await page.locator(".loose").click();
  await page.locator(".pencil").click();
  await expect(editor(page).locator(".thing").first()).toBeVisible();
  await expect(editor(page).locator(".earlier, .part")).toHaveCount(0);
  await expect(editor(page).locator(".hide").first()).toBeVisible();
});

test("with the keyboard alone: the focus stays with the thing", async ({ page }) => {
  await open(page, "living-room");
  await page.locator(".pencil").focus();
  await page.keyboard.press("Enter");
  await expect(title(page)).toBeFocused();
  await expect(editor(page)).toBeVisible();
  const [first] = (await lights(page)) as [string];
  await thing(page, first).locator(".later").focus();
  await page.keyboard.press("Enter");
  await expect(thing(page, first).locator(".later")).toBeFocused();
  await expect(status(page)).toContainText("is now 2 of 2.");
  await page.keyboard.press("Tab");
  await expect(thing(page, first).locator(".rename")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(thing(page, first).getByRole("textbox")).toBeFocused();
});

test("a hostile and a huge house: text only, and nothing hangs", async ({ page }) => {
  const seen = await openDemo(page, "?house=hostile&settings=room");
  await page.locator("snugboard-room-tile").first().locator(".main").click();
  await page.locator(".pencil").click();
  await expect(editor(page).locator(".part")).toHaveCount(3);
  for (const at of [0, 1, 2]) await editor(page).locator(".part").nth(at).click();
  const found = await problems(page, seen, false);
  expect(found.filter((one) => !/element\(s\) built from data/.test(one))).toEqual([]);
  await openDemo(page, "?house=huge");
  await page.locator("snugboard-room-tile").first().locator(".main").click();
  await page.locator(".pencil").click();
  await editor(page)
    .getByRole("button", { name: /^Also show/ })
    .click();
  await expect(editor(page).locator("snugboard-pick-list").getByRole("checkbox")).toHaveCount(12);
});

for (const [lang, theme] of [
  ["en", "black"],
  ["nl", "white"],
] as const) {
  test(`accessible, large enough and not too wide (${lang}, ${theme})`, async ({ page }) => {
    await edit(page, "living-room", `&settings=room&lang=${lang}&theme=${theme}`);
    await editor(page).locator(".rename").first().click();
    for (const at of [0, 1]) await editor(page).locator(".part").nth(at).click();
    const results = await new AxeBuilder({ page }).analyze();
    expect(results.violations.map((violation) => violation.id)).toEqual([]);
    const small = await editor(page)
      .locator("button, input")
      .evaluateAll((all) =>
        all
          .map((one) => one.getBoundingClientRect())
          .filter((at) => at.width < 44 || at.height < 44)
          .map((at) => `${at.width} x ${at.height}`),
      );
    expect(small).toEqual([]);
    const wide = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(wide).toBeLessThanOrEqual(0);
  });
}
