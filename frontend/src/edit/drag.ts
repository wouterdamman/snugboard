// Dragging a thing to another place in its own group, with a finger, a mouse or a pen (contract 2.4).
//
// - A normal swipe always scrolls. A finger has to rest on a thing for a moment first; then the thing
//   comes up and follows. A mouse and a pen drag at once.
// - Nothing in the page changes while somebody drags: the things only look moved (`transform`), and
//   the group makes room. The new order is told once, at the end. So the element under the finger stays the same one.
// - A thing stays in its own group. Over another group it goes back to where it came from, and the
//   owner is told, so that it can say why.
import type { ReactiveController, ReactiveControllerHost } from "lit";
import { scrollerOf } from "../layout/frame.ts";

/** How long a finger rests before a thing comes up. Shorter than the menu of a browser (500 ms). */
export const HOLD_MS = 250;
/** A finger that moves more than this in that time wants to scroll. In pixels. */
const SLOP = 10;
/** A mouse that moves this far drags; less is a press. */
const MOUSE_SLOP = 4;
/** Near the top or bottom of the screen the page scrolls along. */
const EDGE = 90;
const SCROLL_STEP = 14;

export interface DragOwner extends ReactiveControllerHost {
  /** The things of the group of `thing`, in order, `thing` included. */
  group(thing: HTMLElement): readonly HTMLElement[];
  /** The element around every group. */
  readonly groups: readonly HTMLElement[];
  /** `thing` was put down. `strayed`: over another group, so it stays where it was. */
  dropped(thing: HTMLElement, from: number, to: number, strayed: boolean): void;
}

interface Point {
  readonly x: number;
  readonly y: number;
}

interface Held {
  readonly thing: HTMLElement;
  readonly pointer: number;
  readonly start: Point;
  at: Point;
  /** Null until the thing comes up. */
  up: {
    readonly things: readonly HTMLElement[];
    readonly slots: readonly DOMRect[];
    readonly from: number;
    to: number;
    strayed: boolean;
    readonly scroller: Element;
    readonly scrolled: number;
  } | null;
}

const middle = (box: DOMRect): Point => ({
  x: box.left + box.width / 2,
  y: box.top + box.height / 2,
});
const far = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y);
const shift = (thing: HTMLElement, x: number, y: number): void => {
  thing.style.transform = x === 0 && y === 0 ? "" : `translate(${x}px, ${y}px)`;
};

export class Drag implements ReactiveController {
  private held: Held | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private frame = 0;
  private readonly owner: DragOwner & HTMLElement;

  constructor(owner: DragOwner & HTMLElement) {
    this.owner = owner;
    owner.addController(this);
  }

  hostConnected(): void {
    // Not passive: once a thing is up, the finger must not scroll the page as well.
    this.owner.addEventListener("touchmove", this.onTouchMove, { passive: false });
  }

  hostDisconnected(): void {
    this.owner.removeEventListener("touchmove", this.onTouchMove);
    this.stop();
  }

  hostUpdated(): void {
    // Home Assistant can take a room away while somebody holds it.
    const up = this.held?.up;
    if (up && up.things.some((thing) => !thing.isConnected)) this.stop();
  }

  /** The start of a press on a thing. */
  readonly press = (event: PointerEvent): void => {
    const thing = event.currentTarget as HTMLElement;
    if (this.held !== null || event.button !== 0 || !event.isPrimary) return;
    // A button in a thing is a button.
    if (event.composedPath().some((node) => node instanceof HTMLButtonElement)) return;
    const start = { x: event.clientX, y: event.clientY };
    this.held = { thing, pointer: event.pointerId, start, at: start, up: null };
    if (event.pointerType === "touch") this.timer = setTimeout(this.lift, HOLD_MS);
    // Otherwise a mouse selects the text that it passes.
    else event.preventDefault();
    window.addEventListener("pointermove", this.onMove);
    window.addEventListener("pointerup", this.onUp);
    window.addEventListener("pointercancel", this.onCancel);
    window.addEventListener("keydown", this.onKey, true);
  };

  /** A long press on a phone opens a menu: not here. */
  readonly noMenu = (event: Event): void => event.preventDefault();

  private readonly lift = (): void => {
    const held = this.held;
    if (held === null || held.up !== null) return;
    const things = this.owner.group(held.thing);
    const from = things.indexOf(held.thing);
    if (from < 0) {
      this.stop();
      return;
    }
    const scroller = scrollerOf(this.owner);
    held.up = {
      things,
      slots: things.map((thing) => thing.getBoundingClientRect()),
      from,
      to: from,
      strayed: false,
      scroller,
      scrolled: scroller.scrollTop,
    };
    held.thing.setAttribute("data-held", "");
    this.owner.setAttribute("data-dragging", "");
    this.owner.requestUpdate();
    this.frame = requestAnimationFrame(this.follow);
  };

  private readonly onMove = (event: PointerEvent): void => {
    const held = this.held;
    if (held === null || event.pointerId !== held.pointer) return;
    held.at = { x: event.clientX, y: event.clientY };
    if (held.up !== null) {
      this.place();
      return;
    }
    const distance = far(held.start, held.at);
    if (event.pointerType === "touch") {
      if (distance > SLOP) this.stop();
    } else if (distance > MOUSE_SLOP) {
      this.lift();
      this.place();
    }
  };

  private readonly onTouchMove = (event: Event): void => {
    if (this.held?.up && event.cancelable) event.preventDefault();
  };

  private readonly onUp = (event: PointerEvent): void => {
    const held = this.held;
    if (held === null || event.pointerId !== held.pointer) return;
    const up = held.up;
    if (up === null) {
      this.stop();
      return;
    }
    const { from, to, strayed } = up;
    glide(this.owner, up.things, () => {
      this.stop();
      this.owner.dropped(held.thing, from, strayed ? from : to, strayed);
    });
  };

  private readonly onCancel = (event: PointerEvent): void => {
    if (event.pointerId === this.held?.pointer) this.stop();
  };

  /** Escape puts the thing back. */
  private readonly onKey = (event: KeyboardEvent): void => {
    if (event.key !== "Escape" || !this.held?.up) return;
    event.stopPropagation();
    this.stop();
  };

  /** Draws the thing under the finger, and the others around the place that it would get. */
  private place(): void {
    const held = this.held;
    const up = held?.up;
    if (!held || !up) return;
    const down = up.scroller.scrollTop - up.scrolled;
    const own = up.slots[up.from] as DOMRect;
    const x = held.at.x - held.start.x;
    const y = held.at.y - held.start.y + down;
    shift(held.thing, x, y);
    // Slots are where they were when the thing came up; the page may have scrolled since.
    const centre = { x: middle(own).x + x, y: middle(own).y + y };
    up.strayed = this.owner.groups.some((group) => {
      const box = group.getBoundingClientRect();
      const inside = held.at.y > box.top && held.at.y < box.bottom;
      return inside && held.at.x > box.left && held.at.x < box.right && !group.contains(held.thing);
    });
    let to = up.from;
    if (!up.strayed) {
      up.slots.forEach((slot, index) => {
        if (far(middle(slot), centre) < far(middle(up.slots[to] as DOMRect), centre)) to = index;
      });
    }
    up.to = to;
    if (up.strayed) this.owner.setAttribute("data-strayed", "");
    else this.owner.removeAttribute("data-strayed");
    up.things.forEach((thing, index) => {
      if (index === up.from) return;
      const next =
        index > up.from && index <= to
          ? index - 1
          : index < up.from && index >= to
            ? index + 1
            : index;
      const [is, was] = [up.slots[next] as DOMRect, up.slots[index] as DOMRect];
      shift(thing, is.left - was.left, is.top - was.top);
    });
  }

  /** Scrolls along while the thing is near an edge of the screen. */
  private readonly follow = (): void => {
    const held = this.held;
    const up = held?.up;
    if (!held || !up) return;
    const above = EDGE - held.at.y;
    const under = held.at.y - (window.innerHeight - EDGE);
    const most = Math.max(above, under);
    if (most > 0) {
      const before = up.scroller.scrollTop;
      const step = Math.ceil((Math.min(most, EDGE) / EDGE) * SCROLL_STEP);
      up.scroller.scrollTop = before + (above > under ? -step : step);
      if (up.scroller.scrollTop !== before) this.place();
    }
    this.frame = requestAnimationFrame(this.follow);
  };

  /** Puts everything back as it was drawn, and listens to nothing any more. */
  private stop(): void {
    clearTimeout(this.timer);
    cancelAnimationFrame(this.frame);
    window.removeEventListener("pointermove", this.onMove);
    window.removeEventListener("pointerup", this.onUp);
    window.removeEventListener("pointercancel", this.onCancel);
    window.removeEventListener("keydown", this.onKey, true);
    const held = this.held;
    this.held = null;
    if (!held?.up) return;
    for (const thing of held.up.things) shift(thing, 0, 0);
    held.thing.removeAttribute("data-held");
    this.owner.removeAttribute("data-dragging");
    this.owner.removeAttribute("data-strayed");
    this.owner.requestUpdate();
  }
}

/**
 * Things that go to another place in the page slide there from where a person sees them now. The
 * style says how fast, and says nothing when less movement is asked: then they are there at once.
 */
export function glide(
  owner: ReactiveControllerHost,
  things: readonly HTMLElement[],
  act: () => void,
): void {
  const seen = things.map((thing) => thing.getBoundingClientRect());
  for (const thing of things) thing.setAttribute("data-landing", "");
  act();
  void owner.updateComplete.then(() => {
    const places = things.map((thing) => thing.getBoundingClientRect());
    things.forEach((thing, index) => {
      const [was, is] = [seen[index] as DOMRect, places[index] as DOMRect];
      shift(thing, was.left - is.left, was.top - is.top);
    });
    // Reading a box makes the browser take this as the start of the movement.
    things[0]?.getBoundingClientRect();
    for (const thing of things) {
      thing.removeAttribute("data-landing");
      shift(thing, 0, 0);
    }
  });
}
