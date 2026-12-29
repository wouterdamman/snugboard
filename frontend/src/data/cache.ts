// The model of a snapshot, made once per snapshot however many cards ask. The model of the last
// snapshot is the `previous` of the next, so items and rooms that did not change keep their object.
import type { HomeSnapshot } from "../home/types.ts";
import { buildHome } from "./model.ts";
import type { HomeModel } from "./types.ts";

const models = new WeakMap<HomeSnapshot, HomeModel>();
let latest: HomeModel | undefined;

export function modelOf(home: HomeSnapshot): HomeModel {
  let model = models.get(home);
  if (model === undefined) {
    model = buildHome(home, latest);
    models.set(home, model);
    latest = model;
  }
  return model;
}
