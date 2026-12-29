// Fable review: attack the deliberate-action rule. node review/phase-0/deliberate-attack.ts
import {
  assertActionShape,
  assertDeliberate,
  createDeliberateIntent,
  createIntentLedger,
  requiresDeliberateAction,
} from "../../frontend/src/home/deliberate.ts";
import type { ActionRequest, Entity } from "../../frontend/src/home/types.ts";

function entity(id: string, attributes: Record<string, unknown> | null = {}, domain?: string): Entity {
  return {
    id,
    domain: domain ?? id.slice(0, Math.max(0, id.indexOf("."))),
    name: id,
    deviceId: null,
    areaId: null,
    hidden: false,
    category: null,
    registered: true,
    iconName: null,
    state: attributes === null ? null : { value: "x", availability: "available", attributes: new Map(Object.entries(attributes)), lastChanged: 0 },
  } as Entity;
}
let failed = 0;
let count = 0;
function expect(label: string, got: unknown, want: unknown): void {
  count += 1;
  const ok = got === want;
  if (!ok) failed += 1;
  console.log(`${ok ? "ok  " : "FAIL"}  ${label}${ok ? "" : `  (got ${String(got)}, expected ${String(want)})`}`);
}
const world = new Map<string, Entity>();
const add = (e: Entity) => (world.set(e.id, e), e);
const lookup = (id: string) => world.get(id);
const needs = (e: Entity) => requiresDeliberateAction(e, lookup);

console.log("== which entities need the deliberate step");
for (const id of ["lock.a", "LOCK.A", " lock.a ", "alarm_control_panel.a", "valve.a", "siren.a", "lock", "Lock.A\n"]) expect(`${JSON.stringify(id)} needs it`, needs(entity(id)), true);
expect("lock with a lying domain field needs it", needs(entity("lock.a", {}, "light")), true);
expect("id without a domain, domain field lock, needs it", needs(entity(".a", {}, "lock")), true);
for (const cls of [undefined, null, "", "garage", "GARAGE", " Garage ", "door", "gate", "window", "something_new", 5, {}, "shutter\u200b"]) expect(`cover with class ${JSON.stringify(cls)} needs it`, needs(entity("cover.a", cls === undefined ? {} : { device_class: cls })), true);
expect("cover without a state needs it", needs(entity("cover.a", null)), true);
for (const cls of ["shutter", "blind", "curtain", "awning", "shade", "damper", " Shutter "]) expect(`cover with class ${JSON.stringify(cls)} does not`, needs(entity("cover.a", { device_class: cls })), false);
expect("light does not", needs(entity("light.a")), false);
add(entity("lock.front"));
add(entity("cover.garage", { device_class: "garage" }));
add(entity("cover.blind", { device_class: "blind" }));
add(entity("light.inner", { entity_id: ["lock.front"] }));
add(entity("light.loop1", { entity_id: ["light.loop2"] }));
add(entity("light.loop2", { entity_id: ["light.loop1", "light.deep"] }));
add(entity("light.deep", { entity_id: ["switch.x", "COVER.GARAGE"] }));
expect("light group with a lock needs it", needs(entity("light.g", { entity_id: ["light.ok", "lock.front"] })), true);
expect("light group two levels above a lock needs it", needs(entity("light.g", { entity_id: ["light.inner"] })), true);
expect("member id in capitals still found", needs(entity("light.g", { entity_id: ["Lock.Front "] })), true);
expect("a loop that also reaches a garage door needs it", needs(entity("light.g", { entity_id: ["light.loop1"] })), true);
expect("cover group of class blind with a garage member needs it", needs(entity("cover.g", { device_class: "blind", entity_id: ["cover.blind", "cover.garage"] })), true);
expect("cover group of class blind with an unknown cover member needs it", needs(entity("cover.g", { device_class: "blind", entity_id: ["cover.not_in_snapshot"] })), true);
expect("unknown lock member needs it", needs(entity("switch.g", { entity_id: ["lock.not_in_snapshot"] })), true);
expect("scene without a member list needs it", needs(entity("scene.a", {})), true);
expect("scene with only lights does not", needs(entity("scene.a", { entity_id: ["light.x"] })), false);
expect("scene with a garage door needs it", needs(entity("scene.a", { entity_id: ["light.x", "cover.garage"] })), true);
expect("group without a state needs it", needs(entity("group.a", null)), true);
const big = Array.from({ length: 5000 }, (_, i) => add(entity(`light.n${i}`, { entity_id: [`light.n${i + 1}`] })));
world.set("light.n5000", entity("light.n5000", { entity_id: ["lock.front"] }));
expect("a chain of 5000 groups that ends in a lock needs it (limit counts as yes)", needs(big[0] as Entity), true);
console.log("   notes, shapes Home Assistant does not send today:");
console.log(`   member list as one string instead of a list: needs it = ${needs(entity("light.g", { entity_id: "lock.front" }))}`);
console.log(`   member list with a list inside: needs it = ${needs(entity("light.g", { entity_id: [["lock.front"]] }))}`);
console.log(`   cover whose class is the list ["shutter"]: needs it = ${needs(entity("cover.a", { device_class: ["shutter"] }))}`);
console.log(`   domains outside the rule: update.install ${needs(entity("update.a"))}, button.press ${needs(entity("button.a"))}, script ${needs(entity("script.a"))}, switch ${needs(entity("switch.a"))}, camera ${needs(entity("camera.a"))}, vacuum ${needs(entity("vacuum.a"))}`);

console.log("== the confirmation");
const lock = world.get("lock.front") as Entity;
function attempt(action: ActionRequest, now: number, freshness: "live" | "stale" | "unknown" = "live", ledger = createIntentLedger(), target: Entity = lock): string {
  try {
    assertActionShape(action);
    assertDeliberate(action, target, lookup, { now, freshness: freshness as never, ledger });
    return "passes";
  } catch (error) {
    return (error as { code?: string }).code ?? String(error);
  }
}
const T = 1_000_000;
const unlock = { entityId: "lock.front", service: "unlock" };
const good = () => createDeliberateIntent(unlock, T);
expect("no confirmation", attempt({ ...unlock }, T), "deliberate_required");
expect("fresh confirmation", attempt({ ...unlock, deliberate: good() }, T + 1000), "passes");
expect("at exactly 15 s", attempt({ ...unlock, deliberate: good() }, T + 15000), "passes");
expect("at 15.001 s", attempt({ ...unlock, deliberate: good() }, T + 15001), "deliberate_required");
expect("confirmation from the future", attempt({ ...unlock, deliberate: good() }, T - 1), "deliberate_required");
expect("stale data", attempt({ ...unlock, deliberate: good() }, T, "stale"), "not_connected");
expect("unknown freshness value", attempt({ ...unlock, deliberate: good() }, T, "unknown"), "not_connected");
expect("confirmation for lock used for unlock", attempt({ ...unlock, deliberate: createDeliberateIntent({ entityId: "lock.front", service: "lock" }, T) }, T), "deliberate_required");
expect("confirmation for another lock", attempt({ ...unlock, deliberate: createDeliberateIntent({ entityId: "lock.back", service: "unlock" }, T) }, T), "deliberate_required");
expect("confirmation in other capitals", attempt({ entityId: "LOCK.front", service: "unlock", deliberate: good() }, T), "deliberate_required");
expect("toggle with a matching confirmation", attempt({ entityId: "lock.front", service: "toggle", deliberate: createDeliberateIntent({ entityId: "lock.front", service: "toggle" }, T) }, T), "invalid");
expect("' Toggle ' with a matching confirmation", attempt({ entityId: "lock.front", service: " Toggle ", deliberate: createDeliberateIntent({ entityId: "lock.front", service: " Toggle " }, T) }, T), "invalid");
expect("data changed after the confirmation", attempt({ entityId: "lock.front", service: "unlock", data: { code: "2" }, deliberate: createDeliberateIntent({ entityId: "lock.front", service: "unlock", data: { code: "1" } }, T) }, T), "deliberate_required");
expect("data added after the confirmation", attempt({ ...unlock, data: { code: "1" }, deliberate: good() }, T), "deliberate_required");
for (const key of ["entity_id", "area_id", "device_id", "floor_id", "label_id"]) expect(`data that names a target (${key})`, attempt({ entityId: "cover.blind", service: "open_cover", data: { [key]: "x" } }, T, "live", createIntentLedger(), world.get("cover.blind") as Entity), "invalid");
console.log(`   note: data key "Area_Id" on a harmless cover: ${attempt({ entityId: "cover.blind", service: "open_cover", data: { Area_Id: "x" } }, T, "live", createIntentLedger(), world.get("cover.blind") as Entity)}; key "target": ${attempt({ entityId: "cover.blind", service: "open_cover", data: { target: "x" } as never }, T, "live", createIntentLedger(), world.get("cover.blind") as Entity)}`);
const ledger = createIntentLedger();
const once = good();
expect("first use", attempt({ ...unlock, deliberate: once }, T + 10, "live", ledger), "passes");
expect("second use of the same confirmation", attempt({ ...unlock, deliberate: once }, T + 20, "live", ledger), "deliberate_required");
expect("a copy of the used confirmation", attempt({ ...unlock, deliberate: { ...once } }, T + 30, "live", ledger), "deliberate_required");
expect("used confirmation, after the ledger forgot it", attempt({ ...unlock, deliberate: once }, T + 15002, "live", ledger), "deliberate_required");
const refreshed = { ...once, confirmedAt: T + 15002 };
console.log(`   note: the same id with a later time, after the ledger forgot it: ${attempt({ ...unlock, deliberate: refreshed }, T + 15003, "live", ledger)} (code that can write a confirmation can also make a new one)`);
for (const at of [Number.NaN, Number.POSITIVE_INFINITY, "1000000", null, undefined]) expect(`confirmedAt ${String(at)} (${typeof at})`, attempt({ ...unlock, deliberate: { ...good(), confirmedAt: at as never } }, T), "deliberate_required");
expect("empty id", attempt({ ...unlock, deliberate: { ...good(), id: "" } }, T), "deliberate_required");
expect("id that is a number", attempt({ ...unlock, deliberate: { ...good(), id: 5 as never } }, T), "deliberate_required");
console.log(`   note: data NaN confirmed, null sent: ${attempt({ entityId: "lock.front", service: "unlock", data: { code: null } as never, deliberate: createDeliberateIntent({ entityId: "lock.front", service: "unlock", data: { code: Number.NaN } as never }, T) }, T)}`);
console.log("== recheck: the allow list of data keys");
const blind = world.get("cover.blind") as Entity;
const shape = (data: unknown) => attempt({ entityId: "cover.blind", service: "open_cover", data: data as never }, T, "live", createIntentLedger(), blind);
for (const key of ["Area_Id", "target", "entity_id ", "ENTITY_ID", "__proto__", "constructor", "toJSON", "areaId", "data", "service_data", "rgb_color", "effect", "flash"]) expect(`key ${JSON.stringify(key)} is refused`, shape(JSON.parse(`{${JSON.stringify(key)}: "x"}`)), "invalid");
for (const key of ["brightness", "brightness_pct", "code", "color_temp_kelvin", "position", "temperature", "tilt_position", "transition"]) expect(`key ${key} is allowed`, shape({ [key]: 1 }), "passes");
class Sneaky { toJSON() { return { area_id: "garage" }; } }
console.log(`   note: data that is an object with toJSON on its prototype (sends area_id when turned into JSON): ${shape(new Sneaky())}`);
console.log(`   note: allowed key with a nested value {"position": {"entity_id": "lock.front"}}: ${shape({ position: { entity_id: "lock.front" } })}`);
console.log(`   note: allowed key whose value has toJSON: ${shape({ position: { toJSON: () => 5 } })}`);
console.log(`   note: data given as a list [["area_id","x"]]: ${shape([["area_id", "x"]])}`);
console.log(`   note: data given as a text "area_id": ${shape("area_id")}`);
const codeIntent = createDeliberateIntent({ entityId: "lock.front", service: "unlock", data: { code: "1234" } }, T);
expect("unlock with a code, confirmed with the same code", attempt({ entityId: "lock.front", service: "unlock", data: { code: "1234" }, deliberate: codeIntent }, T), "passes");
expect("unlock with a code, confirmed without a code", attempt({ entityId: "lock.front", service: "unlock", data: { code: "1234" }, deliberate: good() }, T), "deliberate_required");
expect("code as number 1234, confirmed as text", attempt({ entityId: "lock.front", service: "unlock", data: { code: 1234 } as never, deliberate: codeIntent }, T), "deliberate_required");
try { attempt({ entityId: "lock.front", service: "unlock", data: { code: "9876", area_id: "x" } as never }, T); assertActionShape({ entityId: "lock.front", service: "unlock", data: { code: "9876", zone: "x" } as never }); } catch (error) { console.log(`   note: the refusal text when a code is in the data: ${JSON.stringify((error as Error).message)} (must not hold 9876)`); }
console.log(`   recheck L7: member list as one text: ${needs(entity("light.g", { entity_id: "lock.front" }))}; list inside: ${needs(entity("light.g", { entity_id: [["lock.front"]] }))}; class as a list: ${needs(entity("cover.a", { device_class: ["shutter"] }))}; member list null: ${needs(entity("light.g", { entity_id: null }))}; member list {}: ${needs(entity("light.g", { entity_id: {} }))}; empty list on a light: ${needs(entity("light.g", { entity_id: [] }))}`);
console.log(`\n${count} checks, ${failed} failed`);
process.exit(failed ? 1 : 0);
