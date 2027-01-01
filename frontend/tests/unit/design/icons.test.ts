import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { CONTROL_ICON_PATHS } from "../../../src/icons/control-paths.ts";
import { EDIT_ICON_PATHS } from "../../../src/icons/edit-paths.ts";
import { HOME_ICON_PATHS } from "../../../src/icons/home-paths.ts";
import { FALLBACK_ICON, iconPath, isIconName } from "../../../src/icons/icons.ts";
import { ICON_PATHS } from "../../../src/icons/paths.ts";

/** Every path that ships, whichever file it comes with. */
const ALL_PATHS = { ...ICON_PATHS, ...EDIT_ICON_PATHS, ...HOME_ICON_PATHS, ...CONTROL_ICON_PATHS };
const ALL_NAMES = Object.keys(ALL_PATHS);

const dir = fileURLToPath(new URL("../../../src/icons/", import.meta.url));
const sources = JSON.parse(readFileSync(`${dir}SOURCES.json`, "utf8")) as {
  license: string;
  licenseFile: string;
  repository: string;
  commit: string;
  icons: { name: string; upstream: string; sha256: string }[];
};

test("sources list exactly the icons we ship, with the hash of each path", () => {
  assert.deepEqual(sources.icons.map((i) => i.name).sort(), [...ALL_NAMES].sort());
  for (const entry of sources.icons) {
    const d = ALL_PATHS[entry.name as keyof typeof ALL_PATHS];
    assert.equal(createHash("sha256").update(d).digest("hex"), entry.sha256, entry.name);
    assert.match(
      entry.upstream,
      /^symbols\/web\/[a-z0-9_]+\/materialsymbolsoutlined\/[a-z0-9_]+_24px\.svg$/,
      entry.name,
    );
  }
});

test("one pinned commit, one license, and the license text is present", () => {
  assert.match(sources.commit, /^[0-9a-f]{40}$/);
  assert.equal(sources.license, "Apache-2.0");
  assert.equal(sources.repository, "https://github.com/google/material-design-icons");
  const text = readFileSync(`${dir}${sources.licenseFile}`, "utf8");
  assert.match(text, /Apache License/);
  assert.match(text, /Version 2\.0, January 2004/);
});

test("paths are plain path data, nothing else", () => {
  for (const [name, d] of Object.entries(ALL_PATHS)) {
    assert.match(d, /^[MmLlHhVvCcSsQqTtAaZz0-9\s.,-]+$/, name);
  }
});

test("the lookup only accepts names in our list and falls back otherwise", () => {
  assert.ok(isIconName("light"));
  assert.ok(!isIconName("mdi:lightbulb"));
  assert.ok(!isIconName("__proto__"));
  assert.ok(!isIconName("constructor"));
  assert.equal(iconPath("mdi:lightbulb"), ICON_PATHS[FALLBACK_ICON]);
  assert.equal(iconPath("toString"), ICON_PATHS[FALLBACK_ICON]);
  assert.equal(iconPath("light"), ICON_PATHS.light);
});

test("the on and off versions of a symbol differ", () => {
  assert.notEqual(ICON_PATHS.light, ICON_PATHS["light-on"]);
});

test("every icon we ship is used by the code outside the icon list", () => {
  const src = fileURLToPath(new URL("../../../src/", import.meta.url));
  const code = readdirSync(src, { recursive: true, encoding: "utf8" })
    .filter((file) => file.endsWith(".ts") && !file.startsWith("icons/") && !file.includes("i18n/"))
    .map((file) => readFileSync(src + file, "utf8"))
    .join("\n");
  const unused = ALL_NAMES.filter((name) => !code.includes(`"${name}"`));
  assert.deepEqual(unused, []);
});
