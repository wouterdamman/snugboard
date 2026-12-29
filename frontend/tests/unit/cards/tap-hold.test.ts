// Tap and hold (contract 1.3, section 5): a hold only clicks a visible control, never anything
// else, and no file of the base lets an info control call a service.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { mock, test } from "node:test";
import { fileURLToPath } from "node:url";
import { createTapHold, HOLD_MOVE_PX, HOLD_MS } from "../../../src/cards/base/tap-hold.ts";

interface FakeControl {
  clicks: number;
  isConnected: boolean;
  attributes: Map<string, string>;
  getAttribute(name: string): string | null;
  hasAttribute(name: string): boolean;
  click(): void;
}

function control(over: Partial<FakeControl> = {}): FakeControl & HTMLElement {
  const attributes = new Map<string, string>();
  const fake: FakeControl = {
    clicks: 0,
    isConnected: true,
    attributes,
    getAttribute: (name) => attributes.get(name) ?? null,
    hasAttribute: (name) => attributes.has(name),
    click() {
      this.clicks += 1;
    },
    ...over,
  };
  return fake as FakeControl & HTMLElement;
}

/** What a click event says about itself: 1 or more by a pointer, 0 by a key, a switch or a script. */
const BY_POINTER = { detail: 1 };
const BY_KEY = { detail: 0 };
const down = (x = 10, y = 10) => ({ clientX: x, clientY: y, button: 0, isPrimary: true });

test("a press that stays down clicks the visible control, once, and the click that ends it is swallowed", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const visible = control();
  const hold = createTapHold({ control: () => visible });
  hold.onPointerDown(down());
  t.mock.timers.tick(HOLD_MS - 1);
  assert.equal(visible.clicks, 0, "not yet");
  t.mock.timers.tick(1);
  assert.equal(visible.clicks, 1);
  t.mock.timers.tick(10_000);
  assert.equal(visible.clicks, 1, "once, however long the finger stays down");
  hold.onPointerUp();
  assert.equal(hold.swallowClick(BY_POINTER), true, "the click at the end of the hold is ignored");
  assert.equal(hold.swallowClick(BY_POINTER), false, "only once");
});

test("a short press is a tap: nothing is held, nothing is swallowed", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const visible = control();
  const hold = createTapHold({ control: () => visible });
  hold.onPointerDown(down());
  t.mock.timers.tick(HOLD_MS - 10);
  hold.onPointerUp();
  t.mock.timers.tick(5_000);
  assert.equal(visible.clicks, 0);
  assert.equal(hold.swallowClick(BY_POINTER), false);
});

test("the click of the hold itself is not swallowed, when the card and the control are one", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let handled = 0;
  const visible = control();
  const hold = createTapHold({ control: () => visible });
  // the click handler of the card asks first, as a card must
  visible.click = () => {
    if (!hold.swallowClick(BY_KEY)) handled += 1;
  };
  hold.onPointerDown(down());
  t.mock.timers.tick(HOLD_MS);
  assert.equal(handled, 1, "the hold did its action");
  assert.equal(
    hold.swallowClick(BY_POINTER),
    true,
    "and the click at the end does not do it again",
  );
});

test("a hold needs a visible control: none, one that is gone and one that is disabled do nothing", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  for (const make of [
    () => null,
    () => control({ isConnected: false }),
    () => {
      const c = control();
      c.attributes.set("aria-disabled", "true");
      return c;
    },
    () => {
      const c = control();
      c.attributes.set("disabled", "");
      return c;
    },
  ]) {
    const visible = make();
    const hold = createTapHold({ control: () => visible });
    hold.onPointerDown(down());
    t.mock.timers.tick(HOLD_MS * 4);
    assert.equal(visible?.clicks ?? 0, 0);
    assert.equal(
      hold.swallowClick(BY_POINTER),
      false,
      "nothing happened, so the tap that follows works",
    );
  }
});

test("moving more than the limit, or a cancel, is not a hold", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const visible = control();
  const hold = createTapHold({ control: () => visible });
  hold.onPointerDown(down(100, 100));
  hold.onPointerMove({ clientX: 100 + HOLD_MOVE_PX, clientY: 100 });
  t.mock.timers.tick(HOLD_MS);
  assert.equal(visible.clicks, 1, "a small shake is still a hold");
  const far = control();
  const hold2 = createTapHold({ control: () => far });
  hold2.onPointerDown(down(100, 100));
  hold2.onPointerMove({ clientX: 100, clientY: 100 + HOLD_MOVE_PX + 1 });
  t.mock.timers.tick(HOLD_MS * 2);
  assert.equal(far.clicks, 0);
  const cancelled = control();
  const hold3 = createTapHold({ control: () => cancelled });
  hold3.onPointerDown(down());
  hold3.onPointerCancel();
  t.mock.timers.tick(HOLD_MS * 2);
  assert.equal(cancelled.clicks, 0);
});

test("a second finger or another mouse button is not a hold", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  for (const event of [
    { clientX: 1, clientY: 1, isPrimary: false },
    { clientX: 1, clientY: 1, button: 2, isPrimary: true },
    { clientX: 1, clientY: 1, button: 1 },
  ]) {
    const visible = control();
    createTapHold({ control: () => visible }).onPointerDown(event);
    t.mock.timers.tick(HOLD_MS * 2);
    assert.equal(visible.clicks, 0);
  }
});

test("a new press forgets the end of the last hold, and the swallow runs out", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const visible = control();
  const hold = createTapHold({ control: () => visible });
  hold.onPointerDown(down());
  t.mock.timers.tick(HOLD_MS);
  // the finger slid away: no click ever comes. A tap a moment later must still work.
  hold.onPointerDown(down());
  hold.onPointerUp();
  assert.equal(hold.swallowClick(BY_POINTER), false);
  hold.onPointerDown(down());
  t.mock.timers.tick(HOLD_MS);
  hold.onPointerUp();
  t.mock.timers.tick(2_000);
  assert.equal(hold.swallowClick(BY_POINTER), false, "it expired");
});

// Fable's review of wave A, L4.
test("a hold that ends outside the card does not swallow a later activation", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const page = new EventTarget();
  const visible = control();
  const hold = createTapHold({ control: () => visible, page });
  for (const end of ["pointerup", "pointercancel"]) {
    hold.onPointerDown(down());
    t.mock.timers.tick(HOLD_MS);
    // The card sees no pointerup: the page does.
    page.dispatchEvent(new Event(end));
    assert.equal(hold.swallowClick(BY_KEY), false, "a key works at once");
    t.mock.timers.tick(1_000);
    assert.equal(hold.swallowClick(BY_POINTER), false, `${end}: nothing is left to swallow`);
  }
  assert.equal(visible.clicks, 2);
});

test("a key or a switch is never swallowed, and does not use up the click that ends the hold", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const visible = control();
  const hold = createTapHold({ control: () => visible });
  hold.onPointerDown(down());
  t.mock.timers.tick(HOLD_MS);
  assert.equal(hold.swallowClick(BY_KEY), false);
  hold.onPointerUp();
  assert.equal(hold.swallowClick(BY_KEY), false);
  assert.equal(hold.swallowClick(BY_POINTER), true);
});

test("the menu of the browser is cancelled for a hold and only for a hold", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const hold = createTapHold({ control: () => control() });
  let prevented = 0;
  const event = { preventDefault: () => (prevented += 1) };
  hold.onContextMenu(event);
  assert.equal(prevented, 0, "no press, the menu is the browser's");
  hold.onPointerDown(down());
  hold.onContextMenu(event);
  assert.equal(prevented, 1, "while the press is going");
  t.mock.timers.tick(HOLD_MS);
  hold.onContextMenu(event);
  assert.equal(prevented, 2, "after the hold");
});

test("dispose stops everything", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const visible = control();
  const hold = createTapHold({ control: () => visible });
  hold.onPointerDown(down());
  hold.dispose();
  t.mock.timers.tick(HOLD_MS * 3);
  assert.equal(visible.clicks, 0);
  mock.timers.reset();
});

test("the file of the hold knows no source and no action, so it cannot call a service", () => {
  const dir = fileURLToPath(new URL("../../../src/cards/base/", import.meta.url));
  const text = readFileSync(join(dir, "tap-hold.ts"), "utf8");
  const code = text.replace(/\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "");
  assert.doesNotMatch(code, /^\s*import\b/m, "no import at all");
  assert.doesNotMatch(
    code,
    /\.call\s*\(|callService|callWS|runAction|startAction|HomeSource|createDeliberateIntent/,
  );
  assert.doesNotMatch(code, /\bsource\b/i);
  assert.ok(readdirSync(dir).includes("tap-hold.ts"));
});

// ---------------------------------------------------------------------------
// Only the pointer that pressed counts: a second finger must not end a hold

const withId = (pointerId: number, x = 10, y = 10) => ({ ...down(x, y), pointerId });
/** An event of the page, with the id of its pointer. */
const pageEvent = (type: string, pointerId: number) =>
  Object.assign(new Event(type), { pointerId });

test("a second finger that goes up during a hold does not end it: the click of the first still is swallowed", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const page = new EventTarget();
  const visible = control();
  const hold = createTapHold({ control: () => visible, page });
  hold.onPointerDown(withId(1));
  t.mock.timers.tick(HOLD_MS);
  assert.equal(visible.clicks, 1);
  page.dispatchEvent(pageEvent("pointerup", 2));
  t.mock.timers.tick(5_000);
  hold.onPointerUp({ pointerId: 1 });
  assert.equal(hold.swallowClick(BY_POINTER), true, "the click that ends the hold of finger 1");
});

test("the up, the move and the cancel of another pointer on the card change nothing", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const visible = control();
  const hold = createTapHold({ control: () => visible });
  hold.onPointerDown(withId(1, 100, 100));
  hold.onPointerMove({ clientX: 400, clientY: 400, pointerId: 2 });
  hold.onPointerUp({ pointerId: 2 });
  hold.onPointerCancel({ pointerId: 2 });
  t.mock.timers.tick(HOLD_MS);
  assert.equal(visible.clicks, 1, "the press of pointer 1 is still a hold");
  hold.onPointerUp({ pointerId: 2 });
  t.mock.timers.tick(5_000);
  assert.equal(hold.swallowClick(BY_POINTER), true, "and it is not forgotten by pointer 2");
  hold.onPointerUp({ pointerId: 1 });
});

test("the cancel of another pointer on the page does not forget the hold", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const page = new EventTarget();
  const visible = control();
  const hold = createTapHold({ control: () => visible, page });
  hold.onPointerDown(withId(1));
  t.mock.timers.tick(HOLD_MS);
  page.dispatchEvent(pageEvent("pointercancel", 2));
  hold.onPointerUp({ pointerId: 1 });
  assert.equal(hold.swallowClick(BY_POINTER), true);
});

test("the pointer of the press still ends it, on the card and on the page, and a press without an id works as before", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const page = new EventTarget();
  const visible = control();
  const hold = createTapHold({ control: () => visible, page });
  hold.onPointerDown(withId(7));
  t.mock.timers.tick(HOLD_MS);
  page.dispatchEvent(pageEvent("pointerup", 7));
  t.mock.timers.tick(1_000);
  assert.equal(hold.swallowClick(BY_POINTER), false, "the page saw its own pointer go up");
  hold.onPointerDown(withId(7));
  hold.onPointerCancel({ pointerId: 7 });
  t.mock.timers.tick(HOLD_MS * 2);
  assert.equal(visible.clicks, 1, "a cancel of its own pointer is no hold");
  hold.onPointerDown(down());
  t.mock.timers.tick(HOLD_MS);
  hold.onPointerUp({ pointerId: 3 });
  assert.equal(hold.swallowClick(BY_POINTER), true, "no id on the press: any pointer ends it");
});
