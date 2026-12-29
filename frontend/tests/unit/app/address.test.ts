import assert from "node:assert/strict";
import { test } from "node:test";
import { type Address, parsePath, pathOf, sameAddress } from "../../../src/app/address.ts";

test("every page has an address that reads back as the same page", () => {
  const pages: Address[] = [
    { page: "home" },
    { page: "lamps" },
    { page: "climate" },
    { page: "security" },
    { page: "loose" },
    ...["kitchen", "a/b", "../x", "50%", "?q#h", " ", "\u00e9\u4e00", "__proto__", "<b>"].map(
      (areaId): Address => ({ page: "room", areaId }),
    ),
  ];
  for (const address of pages) {
    const path = pathOf(address);
    assert.match(path, /^(\/[\w.!~*'()%-]+)*$/, "nothing from the id leaves the path as it is");
    assert.deepEqual(parsePath(path), address);
    assert.ok(sameAddress(parsePath(path), address));
  }
});

test("the forms of the home and one slash at the end", () => {
  for (const path of [undefined, null, "", "/"])
    assert.deepEqual(parsePath(path), { page: "home" });
  assert.deepEqual(parsePath("/lamps/"), { page: "lamps" });
  assert.deepEqual(parsePath("/room/kitchen/"), { page: "room", areaId: "kitchen" });
});

test("anything else is unknown, and nothing throws", () => {
  const hostile: unknown[] = [
    "lamps",
    "//",
    "//evil.example",
    "/Lamps",
    "/lamps/x",
    "/home",
    "/unknown",
    "/room",
    "/room/",
    "/room//",
    "/room/%",
    "/room/%E0%A4%A",
    "/room/a/b",
    `/room/${"a".repeat(256)}`,
    "/__proto__",
    "/constructor",
    "/javascript:alert(1)",
    7,
    {},
    [],
    { toString: () => "/lamps" },
  ];
  for (const path of hostile)
    assert.deepEqual(parsePath(path), { page: "unknown" }, String(path).slice(0, 40));
  // Decoded once: a second round would turn this into a slash.
  assert.deepEqual(parsePath("/room/%252F"), { page: "room", areaId: "%2F" });
});
