import assert from "node:assert/strict";
import { test } from "node:test";
import { type PanelRegistry, registerPanel } from "../../src/register.ts";

class Ours {
  static readonly snugboardPanel = true;
}
class Stranger {}

function fakeRegistry(taken?: unknown): PanelRegistry & { defined: string[] } {
  const defined: string[] = [];
  return {
    defined,
    get: () => taken as CustomElementConstructor | undefined,
    define: (name) => {
      defined.push(name);
    },
  };
}
const ctor = (c: unknown) => c as CustomElementConstructor;

test("a free name is defined", () => {
  const registry = fakeRegistry();
  registerPanel(registry, "snugboard-panel", ctor(Ours));
  assert.deepEqual(registry.defined, ["snugboard-panel"]);
});

test("the same class twice, or another copy of our bundle, is not an error", () => {
  const same = fakeRegistry(Ours);
  registerPanel(same, "snugboard-panel", ctor(Ours));
  const copy = fakeRegistry(
    class OtherCopy {
      static readonly snugboardPanel = true;
    },
  );
  registerPanel(copy, "snugboard-panel", ctor(Ours));
  assert.deepEqual([...same.defined, ...copy.defined], []);
});

test("a name taken by something else fails loudly and names the element", () => {
  const registry = fakeRegistry(Stranger);
  assert.throws(
    () => registerPanel(registry, "snugboard-panel", ctor(Ours)),
    /Snugboard cannot start: the custom element "snugboard-panel" is already defined by something else/,
  );
  assert.deepEqual(registry.defined, []);
});
