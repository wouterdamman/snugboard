import assert from "node:assert/strict";
import { test } from "node:test";
import { loadPart, PART_TIMEOUT_MS, type PartTimers } from "../../../src/app/load-part.ts";
import { preloadFiles } from "../../../src/app/preload.ts";

/** A clock that only moves when the test says so. */
function fakeTimers() {
  const pending = new Map<number, { at: number; callback: () => void }>();
  let now = 0;
  let next = 1;
  const timers: PartTimers = {
    set: (callback, ms) => {
      const id = next++;
      pending.set(id, { at: now + ms, callback });
      return id;
    },
    clear: (handle) => {
      pending.delete(handle as number);
    },
  };
  return {
    timers,
    count: () => pending.size,
    advance(ms: number) {
      now += ms;
      for (const [id, t] of [...pending]) {
        if (t.at <= now) {
          pending.delete(id);
          t.callback();
        }
      }
    },
  };
}
const flush = () => new Promise<void>((resolve) => setImmediate(resolve));
const right = (m: { part?: unknown }) => typeof m.part === "function";

test("a part that arrives and is right is ready, and the timer is cleared", async () => {
  const clock = fakeTimers();
  const importer = () => Promise.resolve({ part: () => 1 });
  assert.equal(await loadPart(importer, right, 1000, { timers: clock.timers }), "ready");
  assert.equal(clock.count(), 0);
});

test("a missing part (the import fails) is failed", async () => {
  const clock = fakeTimers();
  const importer = () =>
    Promise.reject(new TypeError("Failed to fetch dynamically imported module"));
  assert.equal(await loadPart(importer, right, 1000, { timers: clock.timers }), "failed");
  assert.equal(clock.count(), 0);
});

test("an importer that throws at once is failed", async () => {
  const clock = fakeTimers();
  const importer = (): Promise<{ part?: unknown }> => {
    throw new Error("boom");
  };
  assert.equal(await loadPart(importer, right, 1000, { timers: clock.timers }), "failed");
});

test("a file that is cut off or throws is broken: asking again gives the same file", async () => {
  for (const error of [new SyntaxError("Unexpected end of input"), new Error("boom"), "text"]) {
    const clock = fakeTimers();
    const importer = () => Promise.reject(error);
    assert.equal(await loadPart(importer, right, 1000, { timers: clock.timers }), "broken");
    assert.equal(clock.count(), 0);
  }
});

test("an empty module is broken", async () => {
  const clock = fakeTimers();
  assert.equal(
    await loadPart(() => Promise.resolve({}), right, 1000, { timers: clock.timers }),
    "broken",
  );
});

test("a wrong module, and a check that throws on a hostile module, are broken", async () => {
  const clock = fakeTimers();
  assert.equal(
    await loadPart(() => Promise.resolve({ part: "text" }), right, 1000, { timers: clock.timers }),
    "broken",
  );
  const throwing = () =>
    Promise.resolve({
      get part(): never {
        throw new Error("getter");
      },
    });
  assert.equal(await loadPart(throwing, right, 1000, { timers: clock.timers }), "broken");
});

test("a part that never answers offers only the reload after the limit, not before", async () => {
  const clock = fakeTimers();
  const result = loadPart(() => new Promise<{ part?: unknown }>(() => undefined), right, 1000, {
    timers: clock.timers,
  });
  let settled = false;
  void result.then(() => {
    settled = true;
  });
  clock.advance(999);
  await flush();
  assert.equal(settled, false);
  clock.advance(1);
  assert.equal(await result, "broken");
});

test("the default limit is 15 seconds, and a silly limit falls back to it", async () => {
  assert.equal(PART_TIMEOUT_MS, 15_000);
  for (const silly of [0, -5, Number.NaN, Number.POSITIVE_INFINITY]) {
    const clock = fakeTimers();
    const result = loadPart(() => new Promise<{ part?: unknown }>(() => undefined), right, silly, {
      timers: clock.timers,
    });
    clock.advance(14_999);
    await flush();
    clock.advance(1);
    assert.equal(await result, "broken", String(silly));
  }
});

test("a part that arrives late after all is reported, once, and only when it is right", async () => {
  const clock = fakeTimers();
  let late = 0;
  let arrive: (m: { part?: unknown }) => void = () => undefined;
  const importer = () =>
    new Promise<{ part?: unknown }>((resolve) => {
      arrive = resolve;
    });
  const result = loadPart(importer, right, 1000, {
    timers: clock.timers,
    onLate: () => (late += 1),
  });
  clock.advance(1000);
  assert.equal(await result, "broken");
  arrive({ part: () => 1 });
  await flush();
  assert.equal(late, 1);

  // A wrong module that arrives late is not reported.
  let arriveWrong: (m: { part?: unknown }) => void = () => undefined;
  const wrong = () =>
    new Promise<{ part?: unknown }>((resolve) => {
      arriveWrong = resolve;
    });
  const second = loadPart(wrong, right, 1000, { timers: clock.timers, onLate: () => (late += 1) });
  clock.advance(1000);
  await second;
  arriveWrong({});
  await flush();
  assert.equal(late, 1);
});

test("a part that arrives in time is not reported as late", async () => {
  const clock = fakeTimers();
  let late = 0;
  const result = loadPart(() => Promise.resolve({ part: () => 1 }), right, 1000, {
    timers: clock.timers,
    onLate: () => (late += 1),
  });
  assert.equal(await result, "ready");
  clock.advance(5000);
  await flush();
  assert.equal(late, 0);
});

test("two calls at the same time share one import", async () => {
  const clock = fakeTimers();
  let imports = 0;
  let arrive: (m: { part?: unknown }) => void = () => undefined;
  const importer = () => {
    imports += 1;
    return new Promise<{ part?: unknown }>((resolve) => {
      arrive = resolve;
    });
  };
  const a = loadPart(importer, right, 1000, { timers: clock.timers });
  const b = loadPart(importer, right, 1000, { timers: clock.timers });
  arrive({ part: () => 1 });
  assert.deepEqual(await Promise.all([a, b]), ["ready", "ready"]);
  assert.equal(imports, 1);
});

test("after a failure the next call imports again, and can succeed", async () => {
  const clock = fakeTimers();
  let imports = 0;
  const importer = () => {
    imports += 1;
    return imports === 1
      ? Promise.reject(new TypeError("offline"))
      : Promise.resolve({ part: () => 1 });
  };
  assert.equal(await loadPart(importer, right, 1000, { timers: clock.timers }), "failed");
  assert.equal(await loadPart(importer, right, 1000, { timers: clock.timers }), "ready");
  assert.equal(imports, 2);
});

test("after a timeout the next call imports again", async () => {
  const clock = fakeTimers();
  let imports = 0;
  const importer = () => {
    imports += 1;
    return imports === 1
      ? new Promise<{ part?: unknown }>(() => undefined)
      : Promise.resolve({ part: () => 1 });
  };
  const first = loadPart(importer, right, 1000, { timers: clock.timers });
  clock.advance(1000);
  assert.equal(await first, "broken");
  assert.equal(await loadPart(importer, right, 1000, { timers: clock.timers }), "ready");
});

test("preloadFiles asks for the files of one part, and does nothing without a list", async () => {
  // No list, an empty list, an unknown part: nothing happens and nothing throws.
  preloadFiles("rest", undefined);
  preloadFiles("rest", "");
  preloadFiles("lamps", "rest:chunk-AAAAAAAA.js", "not an address");
  // With a list the imports go to the browser; here they fail and the failure is swallowed.
  const lists = "rest:chunk-AAAAAAAA.js,chunk-BBBBBBBB.js;lamps:chunk-CCCCCCCC.js";
  preloadFiles("lamps", lists, "file:///nowhere/snugboard-panel.js");
  // The list was read: a base that is no address is only a problem when there is a file to ask for.
  assert.throws(() => preloadFiles("lamps", lists, "not an address"));
  await flush();
});
