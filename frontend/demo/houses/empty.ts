// The empty demo house: no floors, areas, devices or entities. It proves that the
// app copes with nothing at all. Every history request is refused, because there
// is no entity to read.
import { HomeSourceError } from "../../src/home/errors.ts";
import type { DemoHouse } from "../types.ts";

const SEED = 20261229;

export function createEmptyHouse(): DemoHouse {
  return {
    id: "empty",
    seed: SEED,
    floors: [],
    areas: [],
    devices: [],
    entities: [],
    history() {
      throw new HomeSourceError("unknown_entity", "the empty house has no entities");
    },
  };
}
