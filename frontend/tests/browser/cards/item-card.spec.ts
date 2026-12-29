// The shared card seen through the switch card: what the base must hold whatever the kind does.
import type { Page } from "@playwright/test";
import { expect, test } from "../fixtures.ts";
import { openCard } from "./card-page.ts";

const ON = { id: "switch.plug", state: "on", name: "Kitchen plug" } as const;
// A lock: its button needs the confirmation dialog.
const DELIBERATE = { id: "lock.door", state: "locked", name: "Door", as: "test-lock" } as const;

/** Moves the card inside the page: it is disconnected and connected again. */
const moveCard = (page: Page) =>
  page.evaluate(() => {
    const find = (root: ParentNode, selector: string): Element | null => {
      for (const element of Array.from(root.querySelectorAll("*"))) {
        if (element.matches(selector)) return element;
        if (element.shadowRoot) {
          const found = find(element.shadowRoot, selector);
          if (found) return found;
        }
      }
      return null;
    };
    const card = find(document, "snugboard-switch-card");
    const parent = card?.parentNode;
    if (!card || !parent) throw new Error("no card");
    card.remove();
    parent.append(card);
  });

test("a second finger that lifts on the head does not end the hold of the first", async ({
  page,
  baseURL,
}) => {
  const card = await openCard(page, baseURL, ON);
  await page.evaluate(() => {
    const find = (root: ParentNode): Element | null => {
      for (const element of Array.from(root.querySelectorAll("*"))) {
        if (element.matches(".head")) return element;
        if (element.shadowRoot) {
          const found = find(element.shadowRoot);
          if (found) return found;
        }
      }
      return null;
    };
    const head = find(document) as HTMLElement;
    const fire = (type: string, pointerId: number, isPrimary: boolean) =>
      head.dispatchEvent(
        new PointerEvent(type, {
          pointerId,
          isPrimary,
          button: 0,
          clientX: 20,
          clientY: 20,
          bubbles: true,
          composed: true,
        }),
      );
    fire("pointerdown", 1, true);
    setTimeout(() => {
      // A second pointer that was down before the press and lifts now.
      fire("pointerup", 2, false);
    }, 200);
  });
  await expect.poll(() => card.history(), { timeout: 3000 }).toEqual(["switch.plug"]);
});

test("a card that is moved in the page while a call runs does not stay busy", async ({
  page,
  baseURL,
}) => {
  const card = await openCard(page, baseURL, ON);
  await card.answer("hang");
  await card.surface.getByRole("switch").click();
  await expect(card.surface).toHaveAttribute("aria-busy", "true");
  await moveCard(page);
  await expect(card.surface).toHaveAttribute("aria-busy", "false");
  await expect(card.surface.getByRole("status")).toHaveText("");
  await card.release();
  await expect(card.surface).toHaveAttribute("aria-busy", "false");
});

test("a message of a card that is moved in the page does not stay for ever", async ({
  page,
  baseURL,
}) => {
  const card = await openCard(page, baseURL, ON);
  await card.answer("rejected");
  await card.surface.getByRole("switch").click();
  await expect(card.surface.getByRole("status")).toHaveText("Did not work");
  await moveCard(page);
  await expect(card.surface.getByRole("status")).toHaveText("");
});

test("with a confirmation first, the card says Sending only when the call is on its way", async ({
  page,
  baseURL,
}) => {
  const card = await openCard(page, baseURL, DELIBERATE);
  await card.answer("hang");
  await card.press("Unlock");
  const dialog = page.locator("snugboard-card-preview snugboard-deliberate-dialog dialog");
  await expect(dialog).toBeVisible();
  // The dialog is open and nothing is sent: no "Sending", and a second tap does nothing.
  await expect(card.surface.getByRole("status")).toHaveText("");
  await card.button("Unlock").click({ force: true });
  expect(await card.calls()).toEqual([]);
  const confirm = dialog.locator(".confirm");
  await expect(confirm).toHaveAttribute("aria-disabled", "false");
  await confirm.click();
  await expect(card.surface.getByRole("status")).toHaveText("Sending");
  expect(await card.calls()).toHaveLength(1);
  await card.release();
  await expect(card.surface.getByRole("status")).toHaveText("");
});

// Changed: a silent item used to show no age at all. It now says how long it has not reported, as a
// lower bound, and never "Last changed" (Home Assistant sets that time when the state went silent).
test("a silent item says how long it has not reported, never 'Last changed'", async ({
  page,
  baseURL,
}) => {
  for (const state of ["unavailable", "unknown"]) {
    const card = await openCard(page, baseURL, { ...ON, state, changedAgo: 3 * 24 * 3600 * 1000 });
    await expect(card.surface).toContainText("Not reporting");
    await expect(card.surface).toContainText("No report for at least 3 days");
    await expect(card.surface).not.toContainText("Last changed");
    await page.unroute(`${baseURL}/__card/preview.html`);
  }
  // No state at all means no time: nothing is said, and nothing is invented.
  const none = await openCard(page, baseURL, {
    ...ON,
    state: null,
    changedAgo: 3 * 24 * 3600 * 1000,
  });
  await expect(none.surface).toContainText("Not reporting");
  await expect(none.surface).not.toContainText(/No report for|Last changed/);
  await page.unroute(`${baseURL}/__card/preview.html`);
  // A switch is a kind that never shows its age on the card while it reports.
  const live = await openCard(page, baseURL, { ...ON, changedAgo: 3 * 24 * 3600 * 1000 });
  await expect(live.surface).not.toContainText("Last changed");
});

test("a door sensor shows its age at once, not only when it is old", async ({ page, baseURL }) => {
  const card = await openCard(page, baseURL, {
    id: "binary_sensor.door",
    state: "off",
    attributes: { device_class: "door" },
    name: "Door",
    changedAgo: 3600 * 1000,
  });
  await expect(card.surface).toContainText("Last changed 1 hour ago");
});

test("the history does not open on old data: not with a tap, a key or a hold", async ({
  page,
  baseURL,
}) => {
  const plug = { id: "switch.plug", state: "on", name: "Plug" };
  const card = await openCard(page, baseURL, plug);
  const button = card.surface.locator(".history");
  for (const options of [
    { freshness: "stale" },
    { freshness: "stale", connection: "offline" },
    { connection: "reconnecting" },
  ] as const) {
    await card.show(plug, options);
    await expect(button).toHaveAttribute("aria-disabled", "true");
    await button.click({ force: true });
    await button.focus();
    await page.keyboard.press("Enter");
    const box = await card.surface.locator(".name").boundingBox();
    if (box === null) throw new Error("no name");
    await page.mouse.move(box.x + 5, box.y + 5);
    await page.mouse.down();
    await page.waitForTimeout(900);
    await page.mouse.up();
    expect(await card.history()).toEqual([]);
  }
  await card.show(plug);
  await button.click();
  await expect.poll(() => card.history()).toEqual(["switch.plug"]);
});
