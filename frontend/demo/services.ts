// What the services of the cards do to the invented house (docs/contracts/1.4-1.7-cards.md,
// section 7). A service gives a list of steps. The first lands at once, and each next one lands
// after its own wait on the demo clock, so a lock is "unlocking" before it is "unlocked", a cover
// is "opening" before it is "open", an alarm panel is "arming" before it is armed. A service that
// does not apply is "rejected", like Home Assistant, and so is a wrong code. The demo code is
// invented and shown on the demo page.
import { HomeSourceError } from "../src/home/errors.ts";
import type { ActionData, ActionRequest, Entity, EntityState } from "../src/home/types.ts";

/** The code of every lock and alarm panel in the demo. Invented, and shown on the page. */
export const DEMO_CODE = "1234";

export const MOVE_MS = 3_000;
export const LOCK_MS = 1_500;
export const ARM_MS = 2_000;

export interface Step {
  /** Wait on the demo clock before this step lands. 0 for the first. */
  readonly afterMs: number;
  /** The new state, or undefined to keep it. */
  readonly value?: string;
  /** The new state is this moment, as of a scene and a button. */
  readonly now?: true;
  /** Attributes to set; `null` removes one. */
  readonly attributes?: Readonly<Record<string, unknown>>;
}

function reject(entity: Entity, service: string): never {
  throw new HomeSourceError("rejected", `service ${service} does not apply to ${entity.id}`);
}

function numberOf(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function listOf(state: EntityState, key: string): readonly unknown[] {
  const value = state.attributes.get(key);
  return Array.isArray(value) ? value : [];
}

/** A wrong code is refused. No code at all is allowed: Home Assistant may hold a default one. */
function checkCode(state: EntityState, data: ActionData, needed: boolean): void {
  if (!needed || typeof state.attributes.get("code_format") !== "string") return;
  const code = data.code;
  if (code !== undefined && code !== DEMO_CODE) {
    throw new HomeSourceError("rejected", "the code was not accepted");
  }
}

/** On and off in one step, with the extra attributes. */
function onOff(entity: Entity, state: EntityState, service: string): Step[] {
  if (state.value !== "on" && state.value !== "off") reject(entity, service);
  if (service === "turn_on") return [{ afterMs: 0, value: "on" }];
  if (service === "turn_off") return [{ afterMs: 0, value: "off" }];
  if (service === "toggle") return [{ afterMs: 0, value: state.value === "on" ? "off" : "on" }];
  return reject(entity, service);
}

function light(entity: Entity, state: EntityState, action: ActionRequest): Step[] {
  const data = action.data ?? {};
  if (action.service === "turn_on" && (state.value === "on" || state.value === "off")) {
    const attributes: Record<string, unknown> = {};
    if (typeof data.brightness_pct === "number") {
      attributes.brightness = Math.max(1, Math.round((data.brightness_pct / 100) * 255));
    } else if (typeof data.brightness === "number") attributes.brightness = data.brightness;
    if (typeof data.color_temp_kelvin === "number") {
      attributes.color_temp_kelvin = data.color_temp_kelvin;
    }
    return [{ afterMs: 0, value: "on", attributes }];
  }
  return onOff(entity, state, action.service);
}

/** The cover states while it moves, and the one it ends in. */
function cover(entity: Entity, state: EntityState, action: ActionRequest): Step[] {
  const { service } = action;
  const data = action.data ?? {};
  const position = numberOf(
    state.attributes.get("current_position"),
    state.value === "open" ? 100 : 0,
  );
  const hasPosition = typeof state.attributes.get("current_position") === "number";
  const moving = state.value === "opening" || state.value === "closing";
  if (service === "stop_cover") {
    if (!moving) reject(entity, service);
    return [{ afterMs: 0, value: position > 0 ? "open" : "closed" }];
  }
  if (service === "open_cover" || service === "close_cover") {
    const open = service === "open_cover";
    if (state.value !== "open" && state.value !== "closed" && !moving) reject(entity, service);
    return [
      { afterMs: 0, value: open ? "opening" : "closing" },
      {
        afterMs: MOVE_MS,
        value: open ? "open" : "closed",
        ...(hasPosition ? { attributes: { current_position: open ? 100 : 0 } } : {}),
      },
    ];
  }
  if (service === "set_cover_position") {
    const target = numberOf(data.position, position);
    const up = target > position;
    return [
      { afterMs: 0, value: up ? "opening" : "closing" },
      {
        afterMs: MOVE_MS,
        value: target > 0 ? "open" : "closed",
        attributes: { current_position: target },
      },
    ];
  }
  if (service === "open_cover_tilt" || service === "close_cover_tilt") {
    return [
      {
        afterMs: 0,
        attributes: { current_tilt_position: service === "open_cover_tilt" ? 100 : 0 },
      },
    ];
  }
  if (service === "set_cover_tilt_position") {
    return [{ afterMs: 0, attributes: { current_tilt_position: numberOf(data.tilt_position, 0) } }];
  }
  return reject(entity, service);
}

function lock(entity: Entity, state: EntityState, action: ActionRequest): Step[] {
  const { service } = action;
  const known = ["locked", "unlocked", "open", "locking", "unlocking", "opening"];
  if (!known.includes(state.value)) reject(entity, service);
  checkCode(state, action.data ?? {}, true);
  if (service === "lock") {
    return [
      { afterMs: 0, value: "locking" },
      { afterMs: LOCK_MS, value: "locked" },
    ];
  }
  if (service === "unlock") {
    return [
      { afterMs: 0, value: "unlocking" },
      { afterMs: LOCK_MS, value: "unlocked" },
    ];
  }
  if (service === "open") {
    return [
      { afterMs: 0, value: "opening" },
      { afterMs: LOCK_MS, value: "open" },
    ];
  }
  return reject(entity, service);
}

const ARMED: Readonly<Record<string, string>> = {
  alarm_arm_home: "armed_home",
  alarm_arm_away: "armed_away",
  alarm_arm_night: "armed_night",
  alarm_arm_vacation: "armed_vacation",
  alarm_arm_custom_bypass: "armed_custom_bypass",
};

function alarm(entity: Entity, state: EntityState, action: ActionRequest): Step[] {
  const { service } = action;
  const data = action.data ?? {};
  if (service === "alarm_disarm") {
    checkCode(state, data, true);
    return [
      { afterMs: 0, value: "disarming" },
      { afterMs: ARM_MS / 2, value: "disarmed" },
    ];
  }
  const armed = ARMED[service];
  if (armed === undefined) return reject(entity, service);
  checkCode(state, data, state.attributes.get("code_arm_required") !== false);
  return [
    { afterMs: 0, value: "arming" },
    { afterMs: ARM_MS, value: armed },
  ];
}

function climate(entity: Entity, state: EntityState, action: ActionRequest): Step[] {
  const { service } = action;
  const data = action.data ?? {};
  const modes = listOf(state, "hvac_modes");
  if (service === "set_hvac_mode") {
    if (typeof data.hvac_mode !== "string" || !modes.includes(data.hvac_mode)) {
      reject(entity, service);
    }
    return [{ afterMs: 0, value: data.hvac_mode as string }];
  }
  if (service === "set_temperature") {
    const mode = data.hvac_mode;
    if (mode !== undefined && (typeof mode !== "string" || !modes.includes(mode))) {
      reject(entity, service);
    }
    const attributes: Record<string, unknown> = {};
    for (const key of ["temperature", "target_temp_low", "target_temp_high"] as const) {
      if (typeof data[key] === "number") attributes[key] = data[key];
    }
    return [{ afterMs: 0, ...(typeof mode === "string" ? { value: mode } : {}), attributes }];
  }
  if (service === "set_preset_mode") {
    if (
      typeof data.preset_mode !== "string" ||
      !listOf(state, "preset_modes").includes(data.preset_mode)
    ) {
      reject(entity, service);
    }
    return [{ afterMs: 0, attributes: { preset_mode: data.preset_mode } }];
  }
  if (service === "turn_off") return [{ afterMs: 0, value: "off" }];
  if (service === "turn_on") {
    const first = modes.find((mode) => mode !== "off");
    return [{ afterMs: 0, value: typeof first === "string" ? first : "heat" }];
  }
  return reject(entity, service);
}

function fan(entity: Entity, state: EntityState, action: ActionRequest): Step[] {
  const data = action.data ?? {};
  if (action.service === "set_percentage") {
    const percentage = numberOf(data.percentage, 0);
    return [{ afterMs: 0, value: percentage > 0 ? "on" : "off", attributes: { percentage } }];
  }
  if (action.service === "oscillate") {
    return [{ afterMs: 0, attributes: { oscillating: data.oscillating === true } }];
  }
  return onOff(entity, state, action.service);
}

/** The speakers that change when one joins or leaves: who plays along, and what with. The first one leads. */
export function regroup(
  entities: ReadonlyMap<string, Entity>,
  { entityId, service, data }: ActionRequest,
): ReadonlyMap<string, Readonly<Record<string, unknown>>> {
  const changes = new Map<string, Readonly<Record<string, unknown>>>();
  if (service !== "join" && service !== "unjoin") return changes;
  const moves = service === "join" ? String(data?.group_members) : entityId;
  const groupOf = (id: string) => {
    const state = entities.get(id)?.state;
    const ids = state ? listOf(state, "group_members").map(String) : [];
    return ids.length === 0 ? [id] : ids;
  };
  const left = groupOf(moves).filter((id) => id !== moves);
  for (const id of left) changes.set(id, { group_members: left });
  if (service === "unjoin") return changes.set(moves, { group_members: [moves] });
  const together = [...groupOf(entityId).filter((id) => id !== moves), moves];
  const song = entities.get(entityId)?.state?.attributes;
  for (const id of together) changes.set(id, { group_members: together });
  return changes.set(moves, {
    group_members: together,
    media_title: song?.get("media_title") ?? null,
    media_artist: song?.get("media_artist") ?? null,
    entity_picture: song?.get("entity_picture") ?? null,
  });
}

function media(entity: Entity, state: EntityState, action: ActionRequest): Step[] {
  const data = action.data ?? {};
  switch (action.service) {
    case "turn_on":
      return [{ afterMs: 0, value: "idle" }];
    case "turn_off":
      return [{ afterMs: 0, value: "off" }];
    case "media_play":
      return [{ afterMs: 0, value: "playing" }];
    case "media_pause":
      return [{ afterMs: 0, value: "paused" }];
    case "media_stop":
      return [{ afterMs: 0, value: "idle" }];
    case "media_next_track":
    case "media_previous_track":
      return [{ afterMs: 0, attributes: {} }];
    case "volume_set":
      return [{ afterMs: 0, attributes: { volume_level: numberOf(data.volume_level, 0) } }];
    case "volume_up":
    case "volume_down": {
      const level = Math.round(numberOf(state.attributes.get("volume_level"), 0) * 100);
      const next = level + (action.service === "volume_up" ? 2 : -2);
      return [{ afterMs: 0, attributes: { volume_level: Math.max(0, Math.min(100, next)) / 100 } }];
    }
    // Who plays along is the work of demo/source.ts: that changes more than one.
    case "join":
    case "unjoin":
      return [{ afterMs: 0, attributes: {} }];
    case "select_source":
      return [{ afterMs: 0, attributes: { source: data.source } }];
    // A key: a TV does not say what it did with it.
    case "button":
      return [{ afterMs: 0, attributes: {} }];
    case "volume_mute":
      return [{ afterMs: 0, attributes: { is_volume_muted: data.is_volume_muted === true } }];
    default:
      return reject(entity, `${action.service} (${state.value})`);
  }
}

function vacuum(entity: Entity, _state: EntityState, action: ActionRequest): Step[] {
  switch (action.service) {
    case "start":
      return [{ afterMs: 0, value: "cleaning" }];
    case "pause":
      return [{ afterMs: 0, value: "paused" }];
    case "stop":
      return [{ afterMs: 0, value: "idle" }];
    case "return_to_base":
      return [
        { afterMs: 0, value: "returning" },
        { afterMs: MOVE_MS, value: "docked" },
      ];
    case "locate":
      return [{ afterMs: 0, attributes: {} }];
    default:
      return reject(entity, action.service);
  }
}

function valve(entity: Entity, state: EntityState, action: ActionRequest): Step[] {
  const { service } = action;
  if (state.value !== "open" && state.value !== "closed") reject(entity, service);
  if (service === "open_valve") {
    return [
      { afterMs: 0, value: "opening" },
      { afterMs: MOVE_MS, value: "open" },
    ];
  }
  if (service === "close_valve") {
    return [
      { afterMs: 0, value: "closing" },
      { afterMs: MOVE_MS, value: "closed" },
    ];
  }
  return reject(entity, service);
}

/**
 * The steps of one service on one entity, or a `rejected` error. The state and the availability
 * were checked by the source before this is called.
 */
export function planService(entity: Entity, state: EntityState, action: ActionRequest): Step[] {
  switch (entity.domain) {
    case "light":
      return light(entity, state, action);
    case "switch":
    case "siren":
    case "input_boolean":
      return onOff(entity, state, action.service);
    case "fan":
      return fan(entity, state, action);
    case "cover":
      return cover(entity, state, action);
    case "valve":
      return valve(entity, state, action);
    case "lock":
      return lock(entity, state, action);
    case "alarm_control_panel":
      return alarm(entity, state, action);
    case "climate":
      return climate(entity, state, action);
    case "media_player":
      return media(entity, state, action);
    case "remote":
      if (action.service === "send_command") return [{ afterMs: 0, attributes: {} }];
      if (action.service === "turn_on")
        return [{ afterMs: 0, attributes: { current_activity: action.data?.activity } }];
      return reject(entity, action.service);
    case "vacuum":
      return vacuum(entity, state, action);
    case "scene":
      if (action.service === "turn_on") return [{ afterMs: 0, now: true }];
      return reject(entity, action.service);
    case "button":
    case "input_button":
      if (action.service === "press") return [{ afterMs: 0, now: true }];
      return reject(entity, action.service);
    case "automation":
      return onOff(entity, state, action.service);
    case "script":
      if (action.service === "turn_on")
        return [
          { afterMs: 0, value: "on" },
          { afterMs: MOVE_MS, value: "off" },
        ];
      return onOff(entity, state, action.service);
    case "number":
    case "input_number":
      if (action.service === "set_value")
        return [{ afterMs: 0, value: String(action.data?.value) }];
      return reject(entity, action.service);
    case "select":
    case "input_select":
      if (action.service === "select_option")
        return [{ afterMs: 0, value: String(action.data?.option) }];
      return reject(entity, action.service);
    default:
      return reject(entity, action.service);
  }
}
