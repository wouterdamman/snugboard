// Which speakers the Media page has, and which of them play together (docs/contracts/3.3c-media.md, sections 1 and 2).
// Pure. What a speaker says about its group is hostile input: it is only ever compared with the speakers that we know.
import type { HomeModel, Item } from "../data/types.ts";
import { belongTogether } from "../home/speaker-check.ts";
import type { HomeSnapshot } from "../home/types.ts";
import { MAX_ROWS } from "./options.ts";
import { shownItems } from "./shown.ts";

const isTv = (home: HomeSnapshot, item: Item) =>
  item.entity.state?.attributes.get("device_class") === "tv" ||
  home.settings?.remotes?.has(item.id) === true;

/** The speakers and the TVs, in the order of the floors and the rooms. `chosen` null: all that are shown. */
export function playersOf(
  home: HomeSnapshot,
  model: HomeModel,
  chosen: readonly string[] | null,
): { readonly speakers: readonly Item[]; readonly tvs: readonly Item[] } {
  const all = shownItems(model).filter(
    ({ id, entity, roomId }) =>
      entity.domain === "media_player" &&
      home.settings?.hiddenItems.has(id) !== true &&
      (chosen === null ? roomId !== null : chosen.includes(id)),
  );
  return {
    speakers: all.filter((item) => !isTv(home, item)),
    tvs: all.filter((item) => isTv(home, item)),
  };
}

export interface Group {
  /** It starts the group: it gets the buttons, and the others join it. */
  readonly leader: Item;
  /** In the order of the page, the leader too. One: it plays alone. */
  readonly members: readonly Item[];
  /** So many more that are not on this page. */
  readonly others: number;
}

/** The ids that a speaker reports as its group, itself included. */
function reported(item: Item): readonly string[] {
  const list = item.report === "live" ? item.entity.state?.attributes.get("group_members") : null;
  return Array.isArray(list)
    ? Array.from(
        new Set(list.slice(0, MAX_ROWS).filter((id): id is string => typeof id === "string")),
      )
    : [];
}

/** Every speaker in one group, at the place of the first of them. Only who report each other are together. */
export function groupsOf(speakers: readonly Item[]): readonly Group[] {
  const said = new Map(speakers.map((item) => [item.id, reported(item)]));
  const placed = new Set<string>();
  const groups: Group[] = [];
  for (const item of speakers) {
    if (placed.has(item.id)) continue;
    const list = said.get(item.id) ?? [];
    const members = speakers.filter(
      ({ id }) =>
        id === item.id ||
        (!placed.has(id) && list.includes(id) && said.get(id)?.includes(item.id) === true),
    );
    for (const { id } of members) placed.add(id);
    const first = list.find((id) => members.some((member) => member.id === id));
    groups.push({
      leader: members.find(({ id }) => id === first) ?? item,
      members,
      others: list.filter((id) => !said.has(id)).length,
    });
  }
  return groups;
}

/** The other can join now: they belong together, and both report. */
export const canJoin = (one: Item, other: Item): boolean =>
  belongTogether(one.entity, other.entity) && [one, other].every((item) => item.report === "live");
