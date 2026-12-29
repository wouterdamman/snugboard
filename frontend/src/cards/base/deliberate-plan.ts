// The rules of the deliberate dialog, without a page (contract 1.3, section 4). The element in
// `deliberate-dialog.ts` only wires these to events, so every decision can be tested in node.
// The step prevents a wrong tap. It is not a security border (threat T06).
import { kindOf } from "../../data/kinds.ts";
import { dataProblem, domainOf } from "../../home/deliberate.ts";
import type { ActionData, Entity, HomeSnapshot } from "../../home/types.ts";
import { type DeliberateActionKey, deliberateActionKey } from "./deliberate-actions.ts";

/** The confirm control accepts a press only this long after the dialog showed. */
export const CONFIRM_DELAY_MS = 800;

/** When the first tap was within this distance of the confirm control, the buttons swap places. */
export const NEAR_TAP_PX = 24;

export interface DeliberateOpen {
  readonly entityId: string;
  readonly service: string;
  readonly data?: ActionData;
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
 * the connection is not up, the entity is gone, or the entity is another object than the one
 * the person was shown. The data layer keeps the object of an entity whose content did not
 * change, so a change of state or of attributes is a different object.
 */
export function isStillValid(
  opened: { readonly entityId: string; readonly entity: Entity },
  home: HomeSnapshot | null | undefined,
): boolean {
  if (!home) return false;
  if (home.freshness !== "live" || home.connection !== "connected") return false;
  return home.entities.get(opened.entityId) === opened.entity;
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
 * the click. A click with no such press before it (a script, a key held from before the dialog)
 * does nothing, and the first press that counts uses the gate up, so a double tap does nothing.
 */
export interface ConfirmGate {
  armed(now: number): boolean;
  pointerDown(now: number): void;
  keyDown(now: number, key: string, repeat: boolean): void;
  /** Cancels the press that was started, for example by a `pointercancel`. */
  cancel(): void;
  /** True once, for the click that counts. */
  click(now: number): boolean;
}

export function createConfirmGate(shownAt: number, delay: number = CONFIRM_DELAY_MS): ConfirmGate {
  let used = false;
  let pressed = false;
  const armed = (now: number) => Number.isFinite(now) && now - shownAt >= delay;
  return {
    armed,
    pointerDown(now) {
      pressed = !used && armed(now);
    },
    keyDown(now, key, repeat) {
      // A key held since before the dialog showed arrives here as a repeat, and never counts.
      if (repeat) {
        pressed = false;
        return;
      }
      if (key === "Enter" || key === " " || key === "Spacebar") pressed = !used && armed(now);
    },
    cancel() {
      pressed = false;
    },
    click(now) {
      const counts = pressed && !used && armed(now);
      pressed = false;
      if (counts) used = true;
      return counts;
    },
  };
}
