// The code field of the deliberate dialog in a real browser (contract 1.4 to 1.7, section 4,
// "The code (T04)"; contract 1.3, section 4; threat T04). A canary code is typed, and it is
// searched for in the whole page (shadow roots, attributes, the properties of the elements), in
// the events, the console, the storage and the address, after every way the dialog can close. It
// may be found only in the one call.
import { expect, test } from "../fixtures.ts";
import { CANARY, openCodeCard, THEMES } from "./code-page.ts";

const LOCK = {
  id: "lock.door",
  state: "locked",
  name: "Front door",
  attributes: { code_format: "^\\d{4}$" },
} as const;
const PANEL = {
  id: "alarm_control_panel.home",
  state: "disarmed",
  name: "Home alarm",
  attributes: { code_format: "number", code_arm_required: true, supported_features: 7 },
} as const;

async function openWithCode(
  page: Parameters<typeof openCodeCard>[0],
  baseURL: string | undefined,
  spec: Parameters<typeof openCodeCard>[2] = LOCK,
  options: Parameters<typeof openCodeCard>[3] = {},
) {
  const card = await openCodeCard(page, baseURL, spec, options);
  const names = { en: ["Unlock", "Arm, away"], nl: ["Ontgrendel", "Aan, weg"] };
  const [unlock, arm] = names[(options.language ?? "en") as "en" | "nl"];
  await card.press(spec.id.startsWith("lock") ? (unlock as string) : (arm as string));
  await expect(card.field).toBeVisible();
  return card;
}

/** Types the canary like a person, and keeps a way to read the input later. */
async function typeCanary(card: Awaited<ReturnType<typeof openWithCode>>) {
  await card.field.click();
  await card.page.keyboard.type(CANARY);
  await expect(card.field).toHaveValue(CANARY);
  await card.page.evaluate(() => {
    (window as unknown as { held: HTMLInputElement }).held = window.__code
      .dialog()
      ?.shadowRoot?.querySelector("snugboard-code-field")
      ?.shadowRoot?.querySelector("input") as HTMLInputElement;
  });
}

/** After any way of closing: the field is empty, and the canary is nowhere but in a call. */
async function expectGone(card: Awaited<ReturnType<typeof openWithCode>>) {
  await expect.poll(() => card.isOpen()).toBe(false);
  expect(
    await card.page.evaluate(() => (window as unknown as { held: HTMLInputElement }).held.value),
  ).toBe("");
  expect(await card.find(CANARY)).toEqual([]);
  expect(card.console.join("\n")).not.toContain(CANARY);
}

test("the field is masked, has no autofill, a label, and the focus stays on Cancel", async ({
  page,
  baseURL,
}) => {
  const card = await openWithCode(page, baseURL);
  await expect(card.field).toHaveAttribute("type", "password");
  await expect(card.field).toHaveAttribute("autocomplete", "off");
  await expect(card.field).toHaveAttribute("maxlength", "64");
  await expect(card.field).toHaveAttribute("inputmode", "text");
  await expect(card.field).not.toHaveAttribute("name", /.+/);
  const label = card.dialog.locator("snugboard-code-field label");
  await expect(label).toHaveText("Code");
  await expect(label).toBeVisible();
  expect(await card.field.evaluate((el) => (el as HTMLInputElement).labels?.length)).toBe(1);
  expect(await card.dialog.locator("form").count()).toBe(0);
  // contract 1.3: the first focus is on Cancel, never in the field and never on confirm
  const focus = await card.page.evaluate(() => {
    let active: Element | null = document.activeElement;
    while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
    return (active as HTMLElement | null)?.className;
  });
  expect(focus).toBe("cancel");
  await expect(card.dialog).toContainText("Leave empty to use a saved code");
});

test("a panel with a number code gets a numeric keyboard", async ({ page, baseURL }) => {
  const card = await openWithCode(page, baseURL, PANEL);
  await expect(card.field).toHaveAttribute("inputmode", "numeric");
  await expect(card.field).toHaveAttribute("type", "password");
});

test("no code field when the house does not ask for a code", async ({ page, baseURL }) => {
  const card = await openCodeCard(page, baseURL, { id: "lock.door", state: "locked" });
  await card.press("Unlock");
  await expect(card.dialog).toBeVisible();
  expect(await card.dialog.locator("input").count()).toBe(0);
  expect(await card.dialog.locator("snugboard-code-field").count()).toBe(0);
});

test("the code goes into the one call and nowhere else", async ({ page, baseURL }) => {
  const card = await openWithCode(page, baseURL);
  await typeCanary(card);
  expect(await card.calls()).toEqual([]);
  await card.confirm();
  await expect.poll(async () => (await card.calls()).length).toBe(1);
  const [call] = await card.calls();
  expect(call?.entityId).toBe("lock.door");
  expect(call?.service).toBe("unlock");
  expect(call?.data).toEqual({ code: CANARY });
  // the confirmation is for exactly what was sent, code included
  expect(call?.deliberate?.entityId).toBe("lock.door");
  expect(call?.deliberate?.service).toBe("unlock");
  expect(call?.deliberate?.data).toEqual({ code: CANARY });
  // one call has it, and only the calls
  expect((await card.callsText()).split(CANARY).length - 1).toBe(2); // data and its confirmation
  await expectGone(card);
  await expect(card.surface.getByRole("status")).toHaveText("");
});

test("an empty field sends no code at all", async ({ page, baseURL }) => {
  const card = await openWithCode(page, baseURL);
  await card.confirm();
  await expect.poll(async () => (await card.calls()).length).toBe(1);
  const [call] = await card.calls();
  expect(Object.keys(call ?? {}).sort()).toEqual(["deliberate", "entityId", "service"]);
  expect("data" in (call?.deliberate ?? {})).toBe(false);
});

test("a code of 64 characters goes; more than the field takes is cut by the field", async ({
  page,
  baseURL,
}) => {
  const card = await openWithCode(page, baseURL);
  await card.field.click();
  await card.page.keyboard.type("1".repeat(70));
  await expect(card.field).toHaveValue("1".repeat(64));
  await card.confirm();
  await expect.poll(async () => (await card.calls()).length).toBe(1);
  expect((await card.calls())[0]?.data).toEqual({ code: "1".repeat(64) });
});

test("a longer code made by a script is never cut and never sent", async ({ page, baseURL }) => {
  const card = await openWithCode(page, baseURL);
  await card.field.evaluate(
    (el, value) => {
      (el as HTMLInputElement).value = value;
    },
    `${CANARY}${"x".repeat(80)}`,
  );
  await card.page.evaluate(() => {
    (window as unknown as { held: HTMLInputElement }).held = window.__code
      .dialog()
      ?.shadowRoot?.querySelector("snugboard-code-field")
      ?.shadowRoot?.querySelector("input") as HTMLInputElement;
  });
  await card.confirm();
  await expect.poll(() => card.isOpen()).toBe(false);
  expect(await card.calls()).toEqual([]);
  await expectGone(card);
  await expect(card.surface.getByRole("status")).toHaveText("Not possible now");
});

test.describe("every way the dialog closes empties the field", () => {
  test("cancel", async ({ page, baseURL }) => {
    const card = await openWithCode(page, baseURL);
    await typeCanary(card);
    await card.page.waitForTimeout(100);
    await card.cancel();
    await expectGone(card);
    expect(await card.calls()).toEqual([]);
  });

  test("Escape", async ({ page, baseURL }) => {
    const card = await openWithCode(page, baseURL);
    await typeCanary(card);
    await page.keyboard.press("Escape");
    await expectGone(card);
    expect(await card.calls()).toEqual([]);
  });

  test("the backdrop", async ({ page, baseURL }) => {
    const card = await openWithCode(page, baseURL);
    await typeCanary(card);
    await card.armed();
    await page.mouse.click(2, 2);
    await expectGone(card);
    expect(await card.calls()).toEqual([]);
  });

  test("the data changed while it was open", async ({ page, baseURL }) => {
    const card = await openWithCode(page, baseURL);
    await typeCanary(card);
    await card.show({ ...LOCK, state: "unlocked" });
    await expectGone(card);
    expect(await card.calls()).toEqual([]);
    await expect(card.surface.getByRole("status")).toHaveText("It changed, check and try again");
  });

  test("the source was replaced", async ({ page, baseURL }) => {
    const card = await openWithCode(page, baseURL);
    await typeCanary(card);
    await page.evaluate(() => {
      const dialog = window.__code.dialog();
      if (dialog) dialog.source = { ...(dialog.source as object) } as typeof dialog.source;
    });
    await expectGone(card);
    expect(await card.calls()).toEqual([]);
  });

  test("the dialog left the page", async ({ page, baseURL }) => {
    const card = await openWithCode(page, baseURL);
    await typeCanary(card);
    await page.evaluate(() => window.__code.dialog()?.remove());
    await expect.poll(async () => await card.find(CANARY)).toEqual([]);
    expect(
      await page.evaluate(() => (window as unknown as { held: HTMLInputElement }).held.value),
    ).toBe("");
    expect(await card.calls()).toEqual([]);
  });

  test("the data grew old (the device slept) at the press: nothing is sent", async ({
    page,
    baseURL,
  }) => {
    const card = await openWithCode(page, baseURL);
    await typeCanary(card);
    await card.armed();
    await card.late(true);
    await card.dialog.locator(".confirm").click();
    await expectGone(card);
    expect(await card.calls()).toEqual([]);
  });

  for (const answer of ["rejected", "no_answer"] as const) {
    test(`confirmed, and the call is ${answer}: the code is in the call only`, async ({
      page,
      baseURL,
    }) => {
      const card = await openWithCode(page, baseURL);
      await card.answer(answer);
      await typeCanary(card);
      await card.confirm();
      await expect.poll(async () => (await card.calls()).length).toBe(1);
      await expectGone(card);
      await expect(card.surface.getByRole("status")).toHaveText(
        answer === "rejected" ? "Did not work" : "No answer",
      );
      expect(await card.callsText()).toContain(CANARY);
    });
  }

  test("confirmed, and the call has no answer yet: the field is already empty", async ({
    page,
    baseURL,
  }) => {
    const card = await openWithCode(page, baseURL);
    await card.answer("hang");
    await typeCanary(card);
    await card.confirm();
    await expect.poll(async () => (await card.calls()).length).toBe(1);
    expect(await card.find(CANARY)).toEqual([]);
    expect(
      await page.evaluate(() => (window as unknown as { held: HTMLInputElement }).held.value),
    ).toBe("");
    await card.release();
    await expect(card.surface).toHaveAttribute("aria-busy", "false");
    expect(await card.find(CANARY)).toEqual([]);
  });

  test("the next dialog starts with an empty field", async ({ page, baseURL }) => {
    const card = await openWithCode(page, baseURL);
    await typeCanary(card);
    await card.cancel();
    await expect.poll(() => card.isOpen()).toBe(false);
    await card.press("Unlock");
    await expect(card.field).toBeVisible();
    await expect(card.field).toHaveValue("");
  });
});

test("Enter in the field: nothing before the delay, then one call with the code", async ({
  page,
  baseURL,
}) => {
  const card = await openWithCode(page, baseURL);
  await card.field.click();
  await page.keyboard.type(CANARY);
  await page.keyboard.press("Enter"); // far inside the 800 ms
  expect(await card.calls()).toEqual([]);
  expect(await card.isOpen()).toBe(true);
  await expect(card.field).toHaveValue(CANARY);
  await card.armed();
  await page.keyboard.press("Enter");
  await expect.poll(async () => (await card.calls()).length).toBe(1);
  expect((await card.calls())[0]?.data).toEqual({ code: CANARY });
  await page.keyboard.press("Enter");
  await page.waitForTimeout(100);
  expect(await card.calls()).toHaveLength(1);
});

test("Enter twice at once is one call", async ({ page, baseURL }) => {
  const card = await openWithCode(page, baseURL);
  await card.field.click();
  await page.keyboard.type("1234");
  await card.armed();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await page.waitForTimeout(200);
  expect(await card.calls()).toHaveLength(1);
});

test("Enter that is held does nothing, also after the delay, until the key is let go", async ({
  page,
  baseURL,
}) => {
  const card = await openWithCode(page, baseURL);
  await card.field.click();
  await page.keyboard.type("1234");
  await page.keyboard.down("Enter"); // too early: nothing
  await card.armed();
  await page.keyboard.down("Enter"); // the key repeats
  await page.keyboard.down("Enter");
  expect(await card.calls()).toEqual([]);
  await page.keyboard.up("Enter");
  await page.waitForTimeout(100);
  // pressed again in the moment after the release: still the same press
  await page.keyboard.press("Enter");
  expect(await card.calls()).toEqual([]);
  await page.waitForTimeout(400);
  await page.keyboard.press("Enter");
  await expect.poll(async () => (await card.calls()).length).toBe(1);
});

test("an Enter that a script made does not count", async ({ page, baseURL }) => {
  const card = await openWithCode(page, baseURL);
  await card.field.click();
  await page.keyboard.type("1234");
  await card.armed();
  await card.field.evaluate((el) => {
    for (const type of ["keydown", "keyup"]) {
      el.dispatchEvent(
        new KeyboardEvent(type, { key: "Enter", bubbles: true, composed: true, cancelable: true }),
      );
    }
  });
  await page.waitForTimeout(100);
  expect(await card.calls()).toEqual([]);
  expect(await card.isOpen()).toBe(true);
});

test("an Enter that ends a composition of an input method does not count", async ({
  page,
  baseURL,
}) => {
  const card = await openWithCode(page, baseURL);
  await card.field.click();
  await card.armed();
  const cancelled = await card.field.evaluate((el) => {
    const event = new KeyboardEvent("keydown", {
      key: "Enter",
      isComposing: true,
      bubbles: true,
      composed: true,
      cancelable: true,
    });
    el.dispatchEvent(event);
    return event.defaultPrevented;
  });
  expect(cancelled).toBe(true);
  expect(await card.calls()).toEqual([]);
});

test("a key held from before the dialog does not confirm from the field", async ({
  page,
  baseURL,
}) => {
  const card = await openCodeCard(page, baseURL, LOCK);
  await card.button("Unlock").focus();
  await page.keyboard.down("Enter"); // opens the dialog and stays down
  await expect(card.field).toBeVisible();
  await page.waitForTimeout(900);
  await card.field.focus();
  await page.keyboard.down("Enter"); // a repeat of the held key
  await page.keyboard.down("Enter");
  expect(await card.calls()).toEqual([]);
  await page.keyboard.up("Enter");
  expect(await card.calls()).toEqual([]);
  expect(await card.isOpen()).toBe(true);
});

test("Tab stays inside the dialog and goes through the field", async ({ page, baseURL }) => {
  await openWithCode(page, baseURL);
  const where = () =>
    page.evaluate(() => {
      let active: Element | null = document.activeElement;
      while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
      return `${active?.localName}.${(active as HTMLElement | null)?.className ?? ""}`;
    });
  expect(await where()).toBe("button.cancel");
  await page.keyboard.press("Tab");
  expect(await where()).toBe("button.confirm");
  await page.keyboard.press("Tab"); // wraps to the first control: the field
  expect(await where()).toBe("input.");
  await page.keyboard.press("Shift+Tab"); // back to the last
  expect(await where()).toBe("button.confirm");
});

test("a pattern that would hang a regular expression engine changes nothing", async ({
  page,
  baseURL,
}) => {
  const hostile = { ...LOCK, attributes: { code_format: `${"(a+)+".repeat(30)}$` } };
  const card = await openWithCode(page, baseURL, hostile);
  await card.field.click();
  await page.keyboard.type(`${"a".repeat(40)}!`);
  const started = Date.now();
  await card.confirm();
  await expect.poll(async () => (await card.calls()).length).toBe(1);
  expect(Date.now() - started).toBeLessThan(3_000);
  expect((await card.calls())[0]?.data).toEqual({ code: `${"a".repeat(40)}!` });
});

test("the dialog with a field never says that it is safe, secure or protected", async ({
  page,
  baseURL,
}) => {
  for (const language of ["en", "nl"]) {
    const card = await openWithCode(page, baseURL, LOCK, { language });
    const text = (await card.dialog.innerText()).toLowerCase();
    expect(text).not.toMatch(/secur|safe|protect|veilig|beveilig|beschermd/);
    await card.cancel();
    await page.unroute(`${baseURL}/__card/code.html`);
  }
});

test("a hostile name in the dialog with a field stays text", async ({ page, baseURL }) => {
  const card = await openWithCode(page, baseURL, {
    ...LOCK,
    name: '<img src=x onerror="document.title=1"> Code\u202e',
  });
  expect(await card.dialog.locator("img").count()).toBe(0);
  expect(await page.title()).toBe("Card");
});

for (const theme of THEMES) {
  test(`axe: the dialog with a code field has no violations in ${theme}`, async ({
    page,
    baseURL,
  }) => {
    const card = await openWithCode(page, baseURL, LOCK, { theme });
    await card.axe();
  });
}

test("the dialog with a field holds at 200 % text and in a narrow window", async ({
  page,
  baseURL,
}) => {
  const card = await openWithCode(page, baseURL);
  await card.page.evaluate(() => {
    const host = document.querySelector("snugboard-code-preview") as HTMLElement;
    const style = getComputedStyle(host);
    for (const name of ["label", "meta", "body", "row-title", "page-title"]) {
      const value = Number.parseFloat(style.getPropertyValue(`--sb-font-size-${name}`));
      if (value > 0) host.style.setProperty(`--sb-font-size-${name}`, `${value * 2}px`);
    }
  });
  const box = await card.dialog.boundingBox();
  const view = page.viewportSize();
  expect(box && view && box.x >= 0 && box.x + box.width <= view.width + 1).toBe(true);
  const overflow = await card.dialog.evaluate((el) => el.scrollWidth - el.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);
  const input = await card.field.boundingBox();
  expect(input?.height).toBeGreaterThanOrEqual(43.5);
});

test("the tree of a screen reader names the field and the buttons", async ({ page, baseURL }) => {
  const card = await openWithCode(page, baseURL);
  const tree = await card.dialog.ariaSnapshot();
  expect(tree).toContain("Code");
  expect(tree).toContain("textbox");
  expect(tree).toContain('button "Cancel"');
  expect(tree).toContain('button "Unlock"');
});
