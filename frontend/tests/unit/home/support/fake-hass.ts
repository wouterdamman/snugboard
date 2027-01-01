// A fake Home Assistant `hass` object that behaves like the real one, for the tests of the real
// source. What it copies, and where that is read (pinned frontend tag 20261125.7, library
// home-assistant-js-websocket 9.9.0):
//
// - `hass.states` is a record of `{ entity_id, state, attributes, context, last_changed (ISO text),
//   last_updated }`. A change of one state makes a NEW `states` object that holds the same record
//   objects for every other entity (js-websocket `lib/states.ts`, `processEvent`: `{ ...store.state }`).
// - After a reconnect (`ready`) the first message replaces everything: a new `states` object with
//   a new record for EVERY entity, also for the ones that did not change (`replace` in the same file).
// - The registries (`hass.entities`, `devices`, `areas`, `floors`) are records keyed by id, and keep
//   the record object of every entry that did not change (frontend `src/state/connection-mixin.ts`,
//   `preserveUnchangedRecord`). Before they are loaded they are null (`initializeHass`).
// - `hass.connected` turns false on `disconnected` and true on `ready` (same file). A call while the
//   connection is down is rejected with `{ error: { code: 3 } }` (`ERR_CONNECTION_LOST`,
//   js-websocket `lib/connection.ts`, `connectionLost`). A refused service call is rejected with the
//   error object of Home Assistant, `{ code, message }`.
// - `hass.auth` and `hass.connection` exist and hold the login. Here they are traps: reading one is
//   recorded, so a test can prove that the source never touches them.
// - `ping` answers with a pong, and any unknown message type is an error result.
import type { DemoHouse } from "../../../../demo/types.ts";
import { SETTINGS_VERSION } from "../../../../src/data/settings.ts";
import type { Hass, WsMessage } from "../../../../src/types.ts";

type Records = Record<string, Record<string, unknown>>;

export interface ServiceCall {
  readonly domain: string;
  readonly service: string;
  readonly data: unknown;
  readonly target: unknown;
  readonly notifyOnError: unknown;
}

const HOUR = 3_600_000;

/** The value of the sample of an hour: a function of the absolute time only. */
function sample(entityId: string, hour: number): number {
  return 20 + 5 * Math.sin(hour / 7) + (entityId.length % 3);
}

function isoOf(time: number): string {
  return new Date(time).toISOString();
}

/** The state after a service, or null when the service does not apply (Home Assistant refuses). */
function nextValue(domain: string, service: string, value: string): string | null {
  if (["light", "switch", "fan", "input_boolean"].includes(domain)) {
    if (service === "turn_on") return "on";
    if (service === "turn_off") return "off";
    if (service === "toggle") return value === "on" ? "off" : "on";
  }
  if (domain === "media_player" && service === "turn_off") return "off";
  if (domain === "webostv" && service === "button") return value;
  if (domain === "lock") {
    if (service === "lock") return "locked";
    if (service === "unlock") return "unlocked";
  }
  if (domain === "cover") {
    if (service === "open_cover") return "open";
    if (service === "close_cover") return "closed";
    if (service === "toggle") return value === "open" ? "closed" : "open";
  }
  if (domain === "alarm_control_panel") {
    if (service === "alarm_disarm") return "disarmed";
    if (service === "alarm_arm_home") return "armed_home";
  }
  if (domain === "scene" && service === "turn_on") return value;
  return null;
}

export interface FakeHass {
  /** The current `hass` object. A new object after every change, like Home Assistant's. */
  hass(): Hass;
  /** Called with the new `hass` after every change. The panel sets `hass` on the source then. */
  onChange: (hass: Hass) => void;
  /** Property names of `auth` and `connection` that were read: it must stay empty. */
  readonly touched: string[];
  /** Every callWS message, as it arrived. */
  readonly messages: WsMessage[];
  readonly calls: ServiceCall[];
  /** A state changes: a new `states` object that keeps every other record. */
  setState(id: string, value: string, attributes?: Record<string, unknown>): void;
  /** The connection drops: `connected` false. */
  disconnect(): void;
  /** `ready` without data yet: `connected` true, the old `states` object. */
  reconnect(): void;
  /** The data after a reconnect: a new `states` object with a new record for every entity. */
  replaceStates(): void;
  /** True between `reconnect()` and `replaceStates()`. */
  readonly awaitingStates: boolean;
  /** Answers to ping: by default a pong at once. A test can make it wait or fail. */
  pingAnswer: () => Promise<void>;
  /** What the next history message answers with, by default a series made from the entity id. */
  historyAnswer: ((message: WsMessage) => Promise<unknown>) | null;
  /** What a save of the settings answers with. By default the integration is not there. */
  saveAnswer: ((message: WsMessage) => Promise<unknown>) | null;
  /** What the next question for the settings answers with. By default a house without any settings. */
  settingsAnswer: ((message: WsMessage) => Promise<unknown>) | null;
  /** Every request of `fetchWithAuth`: the path and what the source asked for. */
  readonly fetches: { readonly path: string; readonly init: RequestInit | undefined }[];
  /** How far the time of Home Assistant is ahead of the time of the test. */
  serverSkew: number;
  /** The `Date` header of the next answer, or null for none. By default the true time, as a whole second. */
  dateHeader: () => string | null;
  /** The answer to a request for the time. By default an answer at once, with the header above. */
  fetchAnswer: (() => Promise<unknown>) | null;
  /** The time of Home Assistant now, as the source should know it (a whole second less than the truth). */
  serverTime(): number;
}

/** The answer of the integration in a house where nobody changed anything. */
export const noSettings = () => ({
  version: SETTINGS_VERSION,
  revisions: { house: 0, user: 0, safety: 0 },
  house: {},
  user: {},
  safety: {},
  may_save_house: false,
  problem: null,
});

export function createFakeHass(house: DemoHouse, now: () => number): FakeHass {
  const touched: string[] = [];
  const messages: WsMessage[] = [];
  const calls: ServiceCall[] = [];
  let connected = true;
  let awaiting = false;
  let states: Records = {};
  const registry: Records = {};
  const devices: Records = {};
  const areas: Records = {};
  const floors: Records = {};

  const stateRecord = (id: string, value: string, attributes: Record<string, unknown>) => ({
    entity_id: id,
    state: value,
    attributes,
    context: { id: "context", parent_id: null, user_id: null },
    last_changed: isoOf(now()),
    last_updated: isoOf(now()),
  });

  for (const floor of house.floors) {
    floors[floor.id] = { floor_id: floor.id, name: floor.name, level: floor.level };
  }
  for (const area of house.areas) {
    areas[area.id] = {
      area_id: area.id,
      name: area.name,
      floor_id: area.floorId,
      temperature_entity_id: area.temperatureEntityId,
      humidity_entity_id: area.humidityEntityId,
    };
  }
  for (const device of house.devices) {
    devices[device.id] = {
      id: device.id,
      name: device.name,
      name_by_user: null,
      area_id: device.areaId,
    };
  }
  for (const entity of house.entities) {
    if (entity.registered) {
      registry[entity.id] = {
        entity_id: entity.id,
        name: entity.name,
        icon: entity.iconName ?? undefined,
        device_id: entity.deviceId ?? undefined,
        area_id: entity.areaId ?? undefined,
        hidden: entity.hidden ? true : undefined,
        entity_category: entity.category ?? undefined,
        labels: [],
        platform: entity.platform ?? "demo",
      };
    }
    if (entity.state !== null) {
      const attributes: Record<string, unknown> = { friendly_name: entity.name };
      // Like JSON.parse: a key such as `__proto__` is a plain own property, not a prototype.
      for (const [key, value] of entity.state.attributes) {
        Object.defineProperty(attributes, key, {
          value,
          enumerable: true,
          writable: true,
          configurable: true,
        });
      }
      states[entity.id] = stateRecord(entity.id, entity.state.value, attributes);
    }
  }

  const fake: FakeHass = {
    hass: () => current,
    onChange: () => {},
    touched,
    messages,
    calls,
    setState(id, value, attributes) {
      const before = states[id];
      const kept = before === undefined ? {} : (before.attributes as Record<string, unknown>);
      states = { ...states, [id]: stateRecord(id, value, attributes ?? kept) };
      emit();
    },
    disconnect() {
      connected = false;
      emit();
    },
    reconnect() {
      connected = true;
      awaiting = true;
      emit();
    },
    replaceStates() {
      const replaced: Records = {};
      for (const [id, record] of Object.entries(states)) {
        replaced[id] = { ...record, attributes: { ...(record.attributes as object) } };
      }
      states = replaced;
      awaiting = false;
      emit();
    },
    get awaitingStates() {
      return awaiting;
    },
    pingAnswer: () => Promise.resolve(),
    historyAnswer: null,
    settingsAnswer: () => Promise.resolve(noSettings()),
    saveAnswer: null,
    fetches: [],
    serverSkew: 0,
    dateHeader: () => new Date(Math.floor(fake.serverTime() / 1000) * 1000).toUTCString(),
    fetchAnswer: null,
    serverTime: () => now() + fake.serverSkew,
  };

  function lost(): Promise<never> {
    return Promise.reject({ type: "result", success: false, error: { code: 3, message: "lost" } });
  }

  function historyRows(message: WsMessage): Record<string, unknown[]> {
    const start = Date.parse(String(message.start_time));
    const end = Date.parse(String(message.end_time));
    const result: Record<string, unknown[]> = {};
    for (const id of message.entity_ids as string[]) {
      const rows: unknown[] = [];
      const numeric = id.startsWith("sensor.");
      const firstHour = Math.floor(start / HOUR);
      // include_start_time_state: the row at the start holds the state of that moment.
      for (let hour = firstHour; hour * HOUR < end; hour += 1) {
        const at = Math.max(start, hour * HOUR);
        const value = numeric ? String(sample(id, hour)) : hour % 3 === 0 ? "on" : "off";
        rows.push({ s: value, lu: at / 1000 });
      }
      result[id] = rows;
    }
    return result;
  }

  const callWS = (message: WsMessage): Promise<unknown> => {
    messages.push(message);
    if (!connected) return lost();
    if (message.type === "ping") return fake.pingAnswer();
    if (message.type === "history/history_during_period") {
      return fake.historyAnswer === null
        ? Promise.resolve(historyRows(message))
        : fake.historyAnswer(message);
    }
    if (message.type === "snugboard/settings/get" && fake.settingsAnswer !== null) {
      return fake.settingsAnswer(message);
    }
    if (message.type.startsWith("snugboard/settings/save_") && fake.saveAnswer !== null) {
      return fake.saveAnswer(message);
    }
    return Promise.reject({ code: "unknown_command", message: "Unknown command." });
  };

  const fetchWithAuth = (path: string, init?: RequestInit): Promise<unknown> => {
    fake.fetches.push({ path, init });
    if (fake.fetchAnswer !== null) return fake.fetchAnswer();
    const header = fake.dateHeader();
    return Promise.resolve({
      ok: true,
      headers: { get: (name: string) => (name === "Date" ? header : null) },
    });
  };

  const callService = (
    domain: string,
    service: string,
    data: object,
    target: { entity_id: string },
    notifyOnError: boolean,
  ): Promise<unknown> => {
    calls.push({ domain, service, data, target, notifyOnError });
    if (!connected) return lost();
    const record = states[target.entity_id];
    if (record === undefined) {
      return Promise.reject({ code: "service_validation_error", message: "no such entity" });
    }
    const value = nextValue(domain, service, String(record.state));
    if (value === null) {
      return Promise.reject({ code: "service_not_found", message: `${domain}.${service}` });
    }
    if (value !== record.state) fake.setState(target.entity_id, value);
    return Promise.resolve({ context: { id: "context" } });
  };

  let current: Hass = build();

  function build(): Hass {
    const hass: Record<string, unknown> = {
      language: "en",
      connected,
      states,
      entities: registry,
      devices,
      areas,
      floors,
      callService,
      callWS,
      fetchWithAuth,
    };
    for (const name of ["auth", "connection"]) {
      Object.defineProperty(hass, name, {
        enumerable: true,
        get() {
          touched.push(name);
          return { data: { access_token: "secret" } };
        },
      });
    }
    return hass as Hass;
  }

  function emit(): void {
    current = build();
    fake.onChange(current);
  }

  return fake;
}
