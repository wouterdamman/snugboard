// The data of speakers that play together (docs/contracts/3.3c-media.md, section 7). It comes with the Media page and
// with a speaker of a group on Home. Until then a source refuses `join`: the files before this one do not know it.
import { MEDIA_FEATURES } from "../data/media.ts";
import { setFit } from "./deliberate.ts";
import { keyProblem } from "./remote-check.ts";
import type { ActionData, Entity } from "./types.ts";

const canGroup = ({ domain, state }: Entity) => {
  const features = state?.attributes.get("supported_features");
  return (
    domain === "media_player" &&
    Number.isInteger(features) &&
    Math.floor((features as number) / MEDIA_FEATURES.grouping) % 2 === 1
  );
};

/** Two different speakers of one integration that can play along with others. */
export const belongTogether = (one: Entity, other: Entity): boolean =>
  one.id !== other.id &&
  typeof one.platform === "string" &&
  one.platform === other.platform &&
  canGroup(one) &&
  canGroup(other);

/** What is wrong with the data for this entity as it is now, or null. */
export function speakerProblem(
  data: ActionData,
  entity: Entity,
  lookup: (id: string) => Entity | undefined,
): string | null {
  if (!("group_members" in data)) return keyProblem(data, entity);
  const ids = data.group_members;
  const other = Array.isArray(ids) && ids.length === 1 ? lookup(ids[0]) : undefined;
  return other !== undefined && belongTogether(entity, other)
    ? null
    : "is not one speaker that can play along";
}

setFit(speakerProblem);
