// Which file holds which card (cards/card-parts.ts). A card that is in no file would wait for ever.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { PART_ENTRIES } from "../../../../scripts/build-lib.mjs";
import { cardTagFor } from "../../../src/cards/card-for.ts";
import { CARD_PARTS, partOf } from "../../../src/cards/card-parts.ts";
import { ITEM_KINDS } from "../../../src/data/kinds.ts";
import { entity } from "../data/support/snapshots.ts";

const src = new URL("../../../src/cards/", import.meta.url);
const read = (name: string) => readFileSync(new URL(name, src), "utf8");

test("every card is in the file that is fetched for its kind", () => {
  for (const kind of ITEM_KINDS) {
    for (const id of ["cover.a", "binary_sensor.a", "sensor.a"]) {
      const item = { kind, entity: entity(id) };
      const part = partOf(item);
      const file = part === null ? "card-for.ts" : `parts/${part}.ts`;
      const card = cardTagFor(item).replace("snugboard-", "");
      assert.ok(
        read(file).includes(`items/${card}.ts"`),
        `${kind} as ${id}: ${card} is not in ${file}`,
      );
    }
  }
});

test("the build has a list of files for every part, and the tests of the cards have every part", () => {
  assert.deepEqual(
    Object.keys(PART_ENTRIES).sort(),
    ["rest", "controls", "energy", "extras", "group", "remote", "speakers", ...CARD_PARTS].sort(),
  );
  for (const path of Object.values(PART_ENTRIES)) assert.ok(existsSync(path), path);
  for (const part of CARD_PARTS)
    assert.ok(read("../../tests/browser/cards/all-parts.ts").includes(`/${part}.ts`), part);
});
