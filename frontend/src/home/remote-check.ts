// The data of the remote of a TV (contract 3.3b, section 3). It comes with the page of the remote. Until then a
// source refuses every key, source and app: control-data.ts alone does not know them.
import { isForTv, valueProblem } from "./control-data.ts";
import { setFit } from "./deliberate.ts";
import { commandsOf, listedBy } from "./remote-data.ts";
import type { ActionData, Entity } from "./types.ts";

/** What is wrong with the data for this entity as it is now, or null. Each can have one field only. */
export function keyProblem(data: ActionData, entity: Entity): string | null {
  if (!isForTv(data)) return valueProblem(data, entity);
  const [[name, value] = []] = Object.entries(data);
  const known =
    name === "source" || name === "activity"
      ? listedBy(entity, name === "source" ? "source_list" : "activity_list")
      : (commandsOf(entity) ?? []);
  return Object.keys(data).length === 1 && known.includes(value as string)
    ? null
    : "is not one of the keys, the sources or the apps of this TV";
}

setFit(keyProblem);
