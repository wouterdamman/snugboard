import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { QUIET_MS, QuietOrder } from "../../../src/pages/quiet-order.ts";

const real = globalThis.document;
afterEach(() => {
  globalThis.document = real;
});

function setUp() {
  const used = new Map<string, (event: { type: string }) => void>();
  globalThis.document = {
    addEventListener: (name: string, listener: (event: { type: string }) => void) =>
      used.set(name, listener),
    removeEventListener: (name: string) => used.delete(name),
  } as unknown as Document;
  const state = { now: 0, sorted: 0, blocked: false, focus: false, dialog: false, stopped: false };
  let tick = () => {};
  const host = {
    addController() {},
    style: {},
    get shadowRoot() {
      return { activeElement: state.focus ? {} : null };
    },
    getRootNode: () => ({
      querySelectorAll: () => [
        { shadowRoot: { querySelector: () => (state.dialog ? {} : null) } },
        { shadowRoot: null },
      ],
    }),
  };
  const quiet = new QuietOrder(
    host as never,
    () => {
      state.sorted += 1;
    },
    () => state.blocked,
    {
      now: () => state.now,
      timer: {
        subscribe(listener) {
          tick = listener;
          return () => {
            state.stopped = true;
          };
        },
      },
    },
  );
  quiet.hostConnected();
  const at = (ms: number) => {
    state.now = ms;
    tick();
    return state.sorted;
  };
  return { state, used, quiet, at, use: (type: string) => used.get(type)?.({ type }) };
}

test("sorts once after five minutes without a touch, and not again a minute later", () => {
  const { at } = setUp();
  assert.equal(at(QUIET_MS - 1), 0);
  assert.equal(at(QUIET_MS), 1);
  assert.equal(at(QUIET_MS + 60_000), 1);
  assert.equal(at(QUIET_MS * 2), 2);
});

for (const type of ["pointerdown", "pointermove", "touchstart", "wheel", "keydown", "scroll"])
  test(`${type} starts the five minutes again`, () => {
    const { state, at, use } = setUp();
    state.now = QUIET_MS - 1;
    use(type);
    assert.equal(at(QUIET_MS + 1), 0);
    assert.equal(at(QUIET_MS * 2), 1);
  });

for (const why of ["blocked", "dialog"] as const)
  test(`never while ${why}, and at the next minute when that ends`, () => {
    const { state, at } = setUp();
    state[why] = true;
    assert.equal(at(QUIET_MS * 3), 0);
    state[why] = false;
    assert.equal(at(QUIET_MS * 3 + 60_000), 1);
  });

test("a focus inside the page keeps the order, however it came there", () => {
  const { state, at, use } = setUp();
  state.focus = true;
  // No key and no press: a screen reader, a switch or a voice moved it.
  assert.equal(at(QUIET_MS * 2), 0);
  use("pointerdown");
  assert.equal(at(QUIET_MS * 4), 0);
  state.focus = false;
  assert.equal(at(QUIET_MS * 4 + 60_000), 1);
});

test("a page that leaves listens to nothing any more", () => {
  const { state, used, quiet } = setUp();
  quiet.hostDisconnected();
  assert.equal(used.size, 0);
  assert.equal(state.stopped, true);
});
