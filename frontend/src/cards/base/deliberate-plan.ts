// The rules of the deliberate dialog, without a page (contract 1.3, section 4). The element in
// `deliberate-dialog.ts` only wires these to events, so every decision can be tested in node.
// The step prevents a wrong tap. It is not a security border (threat T06).
import { kindOf } from "../../data/kinds.ts";
import { dataProblem, domainOf } from "../../home/deliberate.ts";
import type { ActionData, Entity, HomeSnapshot } from "../../home/types.ts";
import { type DeliberateActionKey, deliberateActionKey } from "./deliberate-actions.ts";

/** The confirm control accepts a press only this long after the dialog showed. */
export const CONFIRM_DELAY_MS = 800;

/**
 * A press that started too early spoils its own click. The spoil ends when the press is over: this
 * long after the release (the click of the same press follows at once), a click without a press
 * counts again, so a switch or a screen reader is not ignored for ever.
 */
export const SPOIL_FORGET_MS = 300;

/** When the first tap was within this distance of the confirm control, the buttons swap places. */
export const NEAR_TAP_PX = 24;

export interface DeliberateOpen {
  readonly entityId: string;
  readonly service: string;
  readonly data?: ActionData;
}

/**
 * The request as the dialog keeps it: each field read exactly once, then frozen, and the data
 * copied one level (the rules of the data only let plain values through). Everything after this,
 * the plan, the words, the confirmation and the call, goes from the copy and never from the
 * caller's object again, so a getter cannot show one action and send another. Data that is not a
 * plain object, or has a key or value the rules refuse, is kept as it is: the plan refuses it.
 */
export function copyOpen(request: DeliberateOpen): DeliberateOpen {
  const { entityId, service, data } = request;
  if (data === undefined) return Object.freeze({ entityId, service });
  const plain =
    typeof entityId === "string" &&
    typeof service === "string" &&
    dataProblem(data, entityId, service) === null;
  return Object.freeze({ entityId, service, data: plain ? Object.freeze({ ...data }) : data });
}

export type Refusal =
  | "no_home"
  | "not_live"
  | "unknown_entity"
  | "no_state"
  | "unavailable"
  | "toggle"
  | "action"
  | "data";

export type Plan =
  | {
      readonly ok: true;
      readonly entity: Entity;
      readonly key: DeliberateActionKey;
      readonly kind: ReturnType<typeof kindOf>;
    }
  | { readonly ok: false; readonly reason: Refusal };

/**
 * Whether a dialog may open for this request, and what it needs to say. Refuses, in this order:
 * no data, data that is not live (a confirmation is never asked on old data), an unknown entity,
 * an entity with no state or one that is unavailable, `toggle` in any spelling, an action that
 * has no words of ours, and service data with a problem.
 */
export function planDeliberate(
  home: HomeSnapshot | null | undefined,
  request: DeliberateOpen,
): Plan {
  if (!home) return { ok: false, reason: "no_home" };
  if (home.freshness !== "live" || home.connection !== "connected") {
    return { ok: false, reason: "not_live" };
  }
  const entity = home.entities.get(request.entityId);
  if (entity === undefined) return { ok: false, reason: "unknown_entity" };
  if (entity.state === null) return { ok: false, reason: "no_state" };
  if (entity.state.availability === "unavailable") return { ok: false, reason: "unavailable" };
  if (typeof request.service !== "string") return { ok: false, reason: "action" };
  if (request.service.trim().toLowerCase() === "toggle") return { ok: false, reason: "toggle" };
  const key = deliberateActionKey(domainOf(request.entityId), request.service);
  if (key === null) return { ok: false, reason: "action" };
  if (dataProblem(request.data, request.entityId, request.service) !== null) {
    return { ok: false, reason: "data" };
  }
  return { ok: true, entity, key, kind: kindOf(entity) };
}

/**
 * Whether an open dialog may stay open on a new snapshot. It closes when the data is not live,
 * the connection is not up, the entity is gone, or anything changed that the person was shown or
 * that the rule looks at: the state, since when, the name, or what kind of thing it is. Another
 * attribute may change: a garage door that moves reports its position all the time, and the
 * person must still be able to stop it.
 */
export function isStillValid(
  opened: { readonly entityId: string; readonly entity: Entity },
  home: HomeSnapshot | null | undefined,
): boolean {
  if (!home) return false;
  if (home.freshness !== "live" || home.connection !== "connected") return false;
  const now = home.entities.get(opened.entityId);
  const before = opened.entity;
  if (now === before) return true;
  return (
    now !== undefined &&
    now.state !== null &&
    before.state !== null &&
    now.state.value === before.state.value &&
    now.state.availability === before.state.availability &&
    now.state.lastChanged === before.state.lastChanged &&
    now.name === before.name &&
    now.state.attributes.get("device_class") === before.state.attributes.get("device_class") &&
    kindOf(now) === kindOf(before)
  );
}

/** Whether a point lies in a rectangle that is `margin` larger on every side. */
export function isNear(
  rect: {
    readonly left: number;
    readonly top: number;
    readonly right: number;
    readonly bottom: number;
  },
  x: number | undefined,
  y: number | undefined,
  margin: number = NEAR_TAP_PX,
): boolean {
  if (
    typeof x !== "number" ||
    typeof y !== "number" ||
    !Number.isFinite(x) ||
    !Number.isFinite(y)
  ) {
    return false;
  }
  return (
    x >= rect.left - margin &&
    x <= rect.right + margin &&
    y >= rect.top - margin &&
    y <= rect.bottom + margin
  );
}

/**
 * Decides which press of the confirm control counts. Time is a monotonic clock in milliseconds
 * that only this gate reads. A press counts when it is a real one on this control after the
 * delay: a `pointerdown`, or the first `keydown` of Enter or Space (not a repeat), followed by
 * the click. A screen reader, a switch or voice control can click without any press before it:
 * that click counts too after the delay. Every event says whether the browser made it for a
 * person (`isTrusted`, also for the click of an assistive tool). What a script made is ignored:
 * it confirms nothing, and it neither starts nor takes back a press. A press that started too early, or a key
 * held from before the dialog, spoils its own click, and stays spoiled until it is over: the gate
 * learns of the release (a trusted `pointerup` or `pointercancel` anywhere, or a `keyup`) and
 * forgets the spoil SPOIL_FORGET_MS after it. The first click that counts uses the gate up, so a
 * double tap does nothing.
 */
export interface ConfirmGate {
  armed(now: number): boolean;
  /** `trusted` is `isTrusted` of the event, here and below. */
  pointerDown(now: number, trusted: boolean): void;
  keyDown(now: number, key: string, repeat: boolean, trusted: boolean): void;
  /**
   * A press or a key is over, anywhere on the page: a `pointerup`, a `pointercancel` or a `keyup`.
   * It ends the spoil of a press that started too early, a moment later.
   */
  release(now: number, trusted: boolean): void;
  /** Cancels the press that was started, for example by a `pointercancel`. */
  cancel(trusted: boolean): void;
  /** True once, for the click that counts. */
  click(now: number, trusted: boolean): boolean;
}

export function createConfirmGate(shownAt: number, delay: number = CONFIRM_DELAY_MS): ConfirmGate {
  let used = false;
  // The press that the next click belongs to: none seen, one that counts, or one that does not.
  let press: "none" | "good" | "bad" = "none";
  // When the spoiled press ended, if it did.
  let overAt: number | null = null;
  const judge = (now: number) => (!used && armed(now) ? "good" : "bad");
  const armed = (now: number) => Number.isFinite(now) && now - shownAt >= delay;
  return {
    armed,
    pointerDown(now, trusted) {
      if (!trusted) return;
      press = judge(now);
      overAt = null;
    },
    keyDown(now, key, repeat, trusted) {
      if (!trusted) return;
      // A key held since before the dialog showed arrives here as a repeat, and never counts.
      if (repeat) {
        press = "bad";
        overAt = null;
        return;
      }
      if (key === "Enter" || key === " " || key === "Spacebar") {
        press = judge(now);
        overAt = null;
      }
    },
    release(now, trusted) {
      // The first release ends the press: later ones (another pointer on the page) change nothing.
      if (!trusted || press !== "bad" || overAt !== null || !Number.isFinite(now)) return;
      overAt = now;
    },
    cancel(trusted) {
      if (!trusted) return;
      press = "none";
      overAt = null;
    },
    click(now, trusted) {
      if (!trusted) return false;
      // A spoiled press that has been over for a while is no press: this click has none.
      const spoiled = press === "bad" && !(overAt !== null && now - overAt >= SPOIL_FORGET_MS);
      const counts = !spoiled && !used && armed(now);
      press = "none";
      overAt = null;
      if (counts) used = true;
      return counts;
    },
  };
}
