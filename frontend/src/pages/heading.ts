// The heading of a group of rooms, the same on every page (contract 1.9): the name of the floor, and
// for the rooms without a floor "Rooms" when they are the only group, "Other rooms" when floors
// exist too. Pure.
import type { FloorGroup, HomeModel } from "../data/types.ts";

export interface HeadingWords {
  readonly rooms: string;
  readonly otherRooms: string;
}

export function floorHeading(floor: FloorGroup, model: HomeModel, words: HeadingWords): string {
  if (floor.name !== "") return floor.name;
  const groups = model.floors.filter((group) => group.roomIds.length > 0).length;
  return groups === 1 ? words.rooms : words.otherRooms;
}
