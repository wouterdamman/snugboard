import { ALLOWED_SERVICE_DATA } from "../../../../src/home/action-data.ts";

/** Every key of every pair. */
export const ALLOWED_DATA_KEYS: readonly string[] = (() => {
  const keys = new Set<string>();
  for (const services of ALLOWED_SERVICE_DATA.values()) {
    for (const pair of services.values()) for (const key of pair.keys()) keys.add(key);
  }
  return [...keys].sort();
})();
