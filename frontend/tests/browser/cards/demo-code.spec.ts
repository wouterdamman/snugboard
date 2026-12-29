// The whole way in the demo house: a lock and an alarm panel that ask for a code. The code of the
// demo is invented and stands on the page.
import type { Page } from "@playwright/test";
import { expect, test } from "../fixtures.ts";

const card = (page: Page, id: string) => page.locator(`snugboard-card[item-id="${id}"]`);

async function confirmWith(page: Page, code: string): Promise<void> {
  const dialog = page.locator("snugboard-deliberate-dialog dialog[open]");
  await expect(dialog).toBeVisible();
  const field = dialog.getByLabel("Code", { exact: true });
  await field.fill(code);
  await expect(dialog.locator(".confirm")).toHaveAttribute("aria-disabled", "false");
  await field.press("Enter");
  await expect(dialog).toHaveCount(0);
}

test("a lock with a code unlocks with the right code only", async ({ page }) => {
  await page.goto("/demo.html?view=cards");
  const lock = card(page, "lock.shed");
  await expect(lock).toContainText("Locked");
  await lock.getByRole("button", { name: "Unlock", exact: true }).click();
  await confirmWith(page, "9999");
  await expect(lock).toContainText("Did not work");
  await expect(lock).toContainText("Locked");
  await lock.getByRole("button", { name: "Unlock", exact: true }).click();
  await confirmWith(page, "1234");
  await expect(lock).toContainText("Unlocked", { timeout: 10_000 });
});

test("an alarm panel is never drawn as armed before it is", async ({ page }) => {
  await page.goto("/demo.html?view=cards");
  const panel = card(page, "alarm_control_panel.workshop");
  await expect(panel).toContainText("Armed, away");
  await panel.getByRole("button", { name: "Disarm", exact: true }).click();
  await confirmWith(page, "1234");
  await expect(panel).toContainText("Disarmed", { timeout: 10_000 });
  await panel.getByRole("button", { name: "Arm, away", exact: true }).click();
  await confirmWith(page, "1234");
  await expect(panel).toContainText("Arming");
  await expect(panel).toContainText("Armed, away", { timeout: 10_000 });
});
