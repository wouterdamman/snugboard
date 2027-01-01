// What stands in the block "Controls" of Home (docs/contracts/3.3a-controls.md, section 7): what somebody chose, in
// that order, each in its short form, and a line that turns all the lamps off. Pure, but for the templates.
import type { CardForm } from "../cards/base/item-card.ts";
import { countedLights } from "../data/groups.ts";
import { meaning } from "../data/meaning.ts";
import type { HomeModel, Item } from "../data/types.ts";
import type { HomeSnapshot } from "../home/types.ts";
import { shownItems } from "./facts.ts";

/** What has more than one control gets a card of its own. Everything else is one line. */
const FORMS: Readonly<Partial<Record<Item["kind"], CardForm>>> = {
  climate: "brief",
  media: "brief",
  control: "row",
  switch: "row",
  cover: "row",
  garage_door: "row",
  gate: "row",
  door: "row",
  window: "row",
};
export const formOf = (item: Item): CardForm => FORMS[item.kind] ?? "row";

const canStand = ({ kind, entity }: Item) =>
  kind in FORMS && (!/^(garage_door|gate|door|window)$/.test(kind) || entity.domain === "cover");

/** What was chosen and can be operated now. What is hidden is hidden here too. */
export function controlsOf(
  home: HomeSnapshot,
  model: HomeModel,
  ids: readonly string[],
): readonly Item[] {
  return Array.from(new Set(ids))
    .map((id) => model.items.get(id))
    .filter(
      (item): item is Item =>
        item !== undefined && canStand(item) && home.settings?.hiddenItems.has(item.id) !== true,
    );
}

/** The lamps of the whole house: how many there are, how many are on, and which of those a press may turn off. */
export function lampsOf(home: HomeSnapshot, model: HomeModel) {
  const all = countedLights(shownItems(model), model);
  const on = all.filter((item) => meaning(item) === "on");
  return {
    some: all.length > 0,
    on: on.length,
    // As on the tile of a room: one that asks first is not for this, and none until we know which those are.
    ids:
      home.settings?.safety === null
        ? []
        : on.filter(({ id, deliberate }) => !deliberate && /^light\./.test(id)).map(({ id }) => id),
  };
}
