// The deliberate dialog (contract 1.3, section 4, threat T01): one shared element on the native
// <dialog>, and the only place that makes a confirmation (`createDeliberateIntent`). It prevents
// a wrong tap. It is not a security border, and its text never says so (T06).
//
// Floor: <dialog> and showModal() are Chrome 37 and Safari 15.4. No `min()`, `inset` or
// `gap`; the buttons use margins.
import { css, html, LitElement, nothing, type PropertyValues, type TemplateResult } from "lit";
import { modelOf } from "../../data/cache.ts";
import type { ItemKind } from "../../data/kinds.ts";
import { baseStyles, focusStyles } from "../../design/styles.ts";
import { listedIn, requiresDeliberateAction } from "../../home/deliberate.ts";
import { createDeliberateIntent } from "../../home/deliberate-intent.ts";
import { cleanName } from "../../home/text.ts";
import type { ActionData, Entity, HomeSnapshot, HomeSource } from "../../home/types.ts";
import { formatNumber } from "../../i18n/format.ts";
import { messagesFor } from "../../i18n/index.ts";
import { type ActionOutcome, runAction } from "./action.ts";
import { CODE_MAX_LENGTH, type CodeField } from "./code-field.ts";
import "./code-field.ts";
import type { DeliberateActionKey } from "./deliberate-actions.ts";
import {
  CONFIRM_DELAY_MS,
  type CodeKind,
  type ConfirmGate,
  copyOpen,
  createConfirmGate,
  type DeliberateOpen,
  isNear,
  isStillValid,
  planDeliberate,
} from "./deliberate-plan.ts";
import { nameStyles, renderName } from "./text.ts";

export type DeliberateResult = ActionOutcome | "cancelled" | "changed" | "refused";

/**
 * Where the first tap was, so that the confirm control is not under it. A card always gives it,
 * with the point when there is one: a key or a switch has none.
 */
export interface DeliberateOrigin {
  /** Gets the focus back. Default: the element that had the focus when the dialog opened. */
  readonly trigger?: HTMLElement | null;
  /** Client coordinates of the first tap. */
  readonly x?: number;
  readonly y?: number;
  /** Aborts when the card that asked is gone or shows another item: the question closes with it. */
  readonly signal?: AbortSignal;
}

export type { DeliberateOpen };

interface Session {
  readonly request: DeliberateOpen;
  readonly key: DeliberateActionKey;
  readonly kind: ItemKind;
  readonly entity: Entity;
  /** The kind of code the field asks for. Never the code: that is only in the input. */
  readonly code: CodeKind | undefined;
  readonly trigger: HTMLElement | null;
  readonly origin: DeliberateOrigin;
  readonly resolve: (result: DeliberateResult) => void;
  /** Called once, at the moment the call is sent. */
  readonly onSending: (() => void) | undefined;
  gate: ConfirmGate | null;
  /** The press that goes on now started on the backdrop. */
  backdropPress: boolean;
  /** The confirm control was pressed: the dialog is gone and the call is on its way. */
  confirmed: boolean;
}

/** The element that has the focus, also inside shadow roots. */
function deepActiveElement(): HTMLElement | null {
  let active: Element | null = document.activeElement;
  while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
  return active instanceof HTMLElement ? active : null;
}

/** A monotonic clock for the confirm delay, never the clock of the house. */
const monotonic = (): number => performance.now();

export class DeliberateDialog extends LitElement {
  static override properties = {
    home: { attribute: false },
    source: { attribute: false },
    language: {},
    now: { attribute: false },
    armed: { state: true },
    swapped: { state: true },
    session: { state: true },
  };

  declare home: HomeSnapshot | undefined;
  declare source: HomeSource | undefined;
  declare language: string;
  /** The clock of the source: the time of a confirmation must be on it. Default: the real clock. */
  declare now: () => number;
  declare private armed: boolean;
  declare private swapped: boolean;
  declare private session: Session | null;
  private armTimer: ReturnType<typeof setTimeout> | undefined;
  /** Takes the listeners of the release off the window. Set while a dialog is open. */
  private stopReleases: (() => void) | undefined;

  constructor() {
    super();
    this.language = "en";
    this.now = () => Date.now();
    this.armed = false;
    this.swapped = false;
    this.session = null;
  }

  static override styles = [
    baseStyles,
    focusStyles,
    nameStyles,
    css`
      :host {
        display: contents;
      }
      dialog {
        box-sizing: border-box;
        width: 100%;
        max-width: calc(var(--sb-height-row-large) * 5);
        margin: auto;
        padding: var(--sb-space-5);
        background: var(--sb-surface-sheet);
        color: var(--sb-text-primary);
        border: var(--sb-line-hairline) solid var(--sb-line);
        border-radius: var(--sb-radius-card);
        font-family: var(--sb-font-family);
        font-size: var(--sb-font-size-body);
      }
      dialog::backdrop {
        background: var(--sb-scrim);
      }
      p,
      h2 {
        margin: 0;
      }
      .kind {
        color: var(--sb-text-secondary);
        font-size: var(--sb-font-size-label);
        letter-spacing: var(--sb-tracking-label);
        text-transform: uppercase;
      }
      h2 {
        margin-top: var(--sb-space-1);
        font-size: var(--sb-font-size-page-title);
        font-weight: var(--sb-font-weight-light);
        letter-spacing: var(--sb-tracking-number);
      }
      .name {
        display: block;
        margin-top: var(--sb-space-2);
        font-size: var(--sb-font-size-row-title);
        font-weight: var(--sb-font-weight-strong);
      }
      .detail {
        margin-top: var(--sb-space-2);
        color: var(--sb-text-soft);
      }
      .note {
        margin-top: var(--sb-space-4);
        color: var(--sb-text-soft);
        font-size: var(--sb-font-size-meta);
      }
      .buttons {
        display: flex;
        margin-top: var(--sb-space-5);
      }
      button {
        flex: 1 1 0;
        min-width: 0;
        min-height: var(--sb-height-control);
        margin: 0;
        padding: 0 var(--sb-space-3);
        border: 0;
        border-radius: var(--sb-radius-control);
        font: inherit;
        font-weight: var(--sb-font-weight-strong);
        cursor: pointer;
      }
      button + button {
        margin-left: var(--sb-space-3);
      }
      .cancel {
        background: var(--sb-surface-control);
        color: var(--sb-text-primary);
      }
      /* Before it is armed the confirm control looks like a plain control, then it fills. */
      .confirm {
        background: var(--sb-surface-control);
        color: var(--sb-text-primary);
        cursor: default;
      }
      .confirm[aria-disabled="false"] {
        background: var(--sb-accent);
        color: var(--sb-on-accent);
        cursor: pointer;
      }
    `,
  ];

  /**
   * Asks the person to confirm one action. Resolves with `done`, `failed` or `unknown` after a
   * confirmation, with `cancelled` (no, Escape, the backdrop, the element left the page), with
   * `changed` (the data changed while it was open) or with `refused` (it did not open, see
   * `planDeliberate`). Nothing is sent unless the person confirms.
   */
  open(
    request: DeliberateOpen,
    origin: DeliberateOrigin,
    onSending?: () => void,
  ): Promise<DeliberateResult> {
    if (this.session !== null || !this.source || !this.isConnected) {
      return Promise.resolve("refused");
    }
    // The snapshot can say "live" for hours of old data after a sleep: ask the source itself.
    if (!this.sourceIsLive()) return Promise.resolve("refused");
    // What is judged, shown, confirmed and sent is this copy, made first and read once: the
    // caller can change its own object, or give a getter that answers differently each time.
    let copy: DeliberateOpen;
    try {
      copy = copyOpen(request);
    } catch {
      return Promise.resolve("refused");
    }
    const plan = planDeliberate(this.home, copy);
    if (!plan.ok) return Promise.resolve("refused");
    if (origin.signal?.aborted) return Promise.resolve("cancelled");
    // A field that is still there from an earlier dialog starts empty.
    this.codeField()?.clear();
    return new Promise<DeliberateResult>((resolve) => {
      const session: Session = {
        request: copy,
        key: plan.key,
        kind: plan.kind,
        entity: plan.entity,
        code: plan.code,
        trigger: origin.trigger ?? deepActiveElement(),
        origin,
        resolve,
        onSending,
        gate: null,
        backdropPress: false,
        confirmed: false,
      };
      this.session = session;
      origin.signal?.addEventListener("abort", () => {
        if (this.session === session && !session.confirmed) this.end("cancelled");
      });
      this.armed = false;
      this.swapped = false;
      void this.show();
    });
  }

  /** Whether the source judges its data live right now. A source that throws is not live. */
  private sourceIsLive(): boolean {
    try {
      return this.source?.freshness() === "live";
    } catch {
      return false;
    }
  }

  private dialogElement(): HTMLDialogElement | null {
    return this.renderRoot.querySelector("dialog");
  }

  private codeField(): CodeField | null {
    return this.renderRoot.querySelector<CodeField>("snugboard-code-field");
  }

  private async show(): Promise<void> {
    await this.updateComplete;
    const session = this.session;
    const dialog = this.dialogElement();
    if (session === null || dialog === null) return;
    // The browser has no modal dialog: never ask without one, and never send.
    if (typeof dialog.showModal !== "function") {
      this.end("refused");
      return;
    }
    try {
      dialog.showModal();
    } catch {
      this.end("refused");
      return;
    }
    // The confirm control must not lie under the first tap: swap the buttons when it would.
    const confirm = this.renderRoot.querySelector<HTMLElement>(".confirm");
    if (confirm && isNear(confirm.getBoundingClientRect(), session.origin.x, session.origin.y)) {
      this.swapped = true;
      await this.updateComplete;
    }
    this.renderRoot.querySelector<HTMLElement>(".cancel")?.focus();
    session.gate = createConfirmGate(monotonic());
    this.listenForReleases(session.gate);
    clearTimeout(this.armTimer);
    this.armTimer = setTimeout(() => {
      this.armed = true;
    }, CONFIRM_DELAY_MS);
  }

  /**
   * The gate must know when a press or a key is over wherever it ends: a press that started too
   * early and slid off the control gets no click, and must not spoil the next one for ever. Trusted
   * events only (the gate checks), and the listeners go when the dialog goes.
   */
  private listenForReleases(gate: ConfirmGate): void {
    this.stopListening();
    const onRelease = (event: Event) => gate.release(monotonic(), event.isTrusted);
    const types = ["pointerup", "pointercancel", "keyup"];
    for (const type of types) window.addEventListener(type, onRelease, true);
    this.stopReleases = () => {
      for (const type of types) window.removeEventListener(type, onRelease, true);
    };
  }

  private stopListening(): void {
    this.stopReleases?.();
    this.stopReleases = undefined;
  }

  protected override willUpdate(changed: PropertyValues): void {
    const session = this.session;
    if (session === null || session.confirmed) return;
    if (changed.has("home") || changed.has("source")) {
      const source = changed.get("source") as HomeSource | undefined;
      const replaced = changed.has("source") && source !== undefined && source !== this.source;
      if (
        replaced ||
        !isStillValid({ entityId: session.request.entityId, entity: session.entity }, this.home)
      ) {
        this.end("changed");
      }
    }
  }

  override disconnectedCallback(): void {
    if (this.session !== null && !this.session.confirmed) this.end("cancelled");
    clearTimeout(this.armTimer);
    this.stopListening();
    super.disconnectedCallback();
  }

  /** Closes the dialog and gives the result. Once. */
  private end(result: DeliberateResult): void {
    const session = this.session;
    if (session === null) return;
    // Whatever way the dialog closes, the field is empty before it goes.
    this.codeField()?.clear();
    this.session = null;
    clearTimeout(this.armTimer);
    this.stopListening();
    this.armed = false;
    const dialog = this.dialogElement();
    this.closeNative(dialog);
    const trigger = session.trigger;
    if (trigger?.isConnected) trigger.focus({ preventScroll: true });
    session.resolve(result);
  }

  private closeNative(dialog: HTMLDialogElement | null): void {
    if (dialog?.open) {
      try {
        dialog.close();
      } catch {
        // already closed
      }
    }
  }

  /**
   * The dialog went away by itself (Escape: `cancel` first, `close` after): that is a "no". The
   * `close` of a dialog that we closed ourselves arrives a moment later, when another session
   * may already be open, so it only counts for the session it was bound to.
   */
  private onNativeClose(session: Session): void {
    if (this.session === session && !session.confirmed) this.end("cancelled");
  }

  /** The backdrop is outside the box of the dialog. The padding is the dialog element too. */
  private onBackdrop(event: MouseEvent): boolean {
    const dialog = this.dialogElement();
    if (dialog === null || event.target !== dialog) return false;
    return !isNear(dialog.getBoundingClientRect(), event.clientX, event.clientY, 0);
  }

  /**
   * A click on the backdrop is a "no" only when its press started there too, and not in the first
   * moment: the second tap of a double tap on the card must not make the dialog flash and go.
   */
  private onDialogDown(event: PointerEvent): void {
    const session = this.session;
    if (session === null) return;
    session.backdropPress =
      this.onBackdrop(event) && session.gate !== null && session.gate.armed(monotonic());
  }

  private onDialogClick(event: MouseEvent): void {
    const session = this.session;
    if (session === null) return;
    const started = session.backdropPress;
    session.backdropPress = false;
    if (started && this.onBackdrop(event)) this.end("cancelled");
  }

  /** The controls that take the focus: whatever is slotted (the code field of 1.5), then the buttons. */
  private focusables(): HTMLElement[] {
    const selector = "button, input, select, textarea, [tabindex]";
    const found: HTMLElement[] = [];
    const field = this.codeField()?.inputElement();
    if (field) found.push(field);
    const slot = this.renderRoot.querySelector<HTMLSlotElement>('slot[name="code"]');
    for (const element of slot?.assignedElements() ?? []) {
      if (element.matches(selector)) found.push(element as HTMLElement);
      found.push(...Array.from(element.querySelectorAll<HTMLElement>(selector)));
    }
    found.push(...Array.from(this.renderRoot.querySelectorAll<HTMLElement>("button")));
    return found.filter((element) => element.getAttribute("tabindex") !== "-1");
  }

  /**
   * The browser lets Tab leave a modal dialog for its own controls. The focus stays inside:
   * Tab on the last control goes to the first, Shift+Tab on the first goes to the last.
   */
  private onDialogKey(event: KeyboardEvent): void {
    if (event.key !== "Tab") return;
    const controls = this.focusables();
    const first = controls[0];
    const last = controls[controls.length - 1];
    if (first === undefined || last === undefined) return;
    const current = event.composedPath()[0];
    if (event.shiftKey && current === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && current === last) {
      event.preventDefault();
      first.focus();
    }
  }

  /** A key that is held down must not press anything: a person releases a key to press it. */
  private onRepeat(event: KeyboardEvent): void {
    if (event.repeat) event.preventDefault();
  }

  private onConfirmKey(event: KeyboardEvent): void {
    this.onRepeat(event);
    this.session?.gate?.keyDown(monotonic(), event.key, event.repeat, event.isTrusted);
  }

  private onConfirmClick(event: MouseEvent): void {
    const session = this.session;
    if (session === null || session.confirmed) return;
    if (!session.gate?.click(monotonic(), event.isTrusted)) return;
    this.proceed(session);
  }

  /**
   * Enter in the code field is a press of the confirm control and nothing more: the same gate
   * (delay, real key events, a first press, no key held from before the dialog). Whatever the
   * gate refuses, Enter does not do. It never submits a form, and an Enter that finishes a
   * composition (an input method) is not a press.
   */
  private onFieldKey(event: KeyboardEvent): void {
    if (event.key !== "Enter") return;
    event.preventDefault();
    const session = this.session;
    if (session === null || session.confirmed || event.isComposing) return;
    if (!session.gate?.submit(monotonic(), event.isTrusted, event.repeat)) return;
    this.proceed(session);
  }

  /** The gate said yes. The data may have grown old while the dialog was open: nothing is sent on it. */
  private proceed(session: Session): void {
    if (!this.sourceIsLive()) {
      this.end("changed");
      return;
    }
    this.confirm(session);
  }

  private confirm(session: Session): void {
    const source = this.source;
    // The code leaves the input here and goes into the call, and the input is empty after it. It is
    // in no field of the session, and not in the request that was shown.
    const code = session.code === undefined ? "" : (this.codeField()?.drain() ?? "");
    this.codeField()?.clear();
    if (code.length > CODE_MAX_LENGTH) {
      // A script made the value longer than the field allows: never cut a code, never send it.
      this.end("refused");
      return;
    }
    session.confirmed = true;
    this.stopListening();
    const { entityId, service: name, data } = session.request;
    const sent = code === "" ? data : { ...data, code };
    const action = { entityId, service: name, ...(sent === undefined ? {} : { data: sent }) };
    // The only confirmation in the product, made at the moment of the press, on the clock of the source.
    const deliberate = createDeliberateIntent(action, this.now());
    this.closeNative(this.dialogElement());
    const trigger = session.trigger;
    if (trigger?.isConnected) trigger.focus({ preventScroll: true });
    try {
      session.onSending?.();
    } catch {
      // A card that fails here must not stop the call that the person confirmed.
    }
    void runAction(source, { ...action, deliberate }).then((outcome) => {
      if (this.session === session) {
        this.session = null;
        clearTimeout(this.armTimer);
      }
      session.resolve(outcome);
    });
  }

  /** What the question is about: the speaker that joins another one, when that is the one that asks first. */
  private about({ entity, request }: Session): Entity {
    const { entities, settings } = this.home ?? {};
    const lookup = (id: string) => entities?.get(id);
    const joins = lookup(String(Object(request.data).group_members));
    return joins && requiresDeliberateAction(joins, lookup, listedIn(settings)) ? joins : entity;
  }

  private detailLine(data: ActionData | undefined): string | null {
    if (data === undefined) return null;
    const t = messagesFor(this.language).dialog;
    if (typeof data.position === "number") {
      return t.position(`${formatNumber(this.language, data.position)}%`);
    }
    if (typeof data.tilt_position === "number") {
      return t.tilt(`${formatNumber(this.language, data.tilt_position)}%`);
    }
    // The number or the choice of a helper: an option is text of the house.
    const { value, option } = data;
    const to =
      typeof value === "number" ? formatNumber(this.language, value, 3) : cleanName(option);
    return to === null ? null : t.setTo(to);
  }

  protected override render(): TemplateResult | typeof nothing {
    const session = this.session;
    if (session === null) return nothing;
    const t = messagesFor(this.language);
    const action = t.actions[session.key];
    const kind = t.kind[session.kind];
    const detail = this.detailLine(session.request.data);
    // The name that somebody gave here, and the one of Home Assistant when that is another one.
    const entity = this.about(session);
    const there = cleanName(entity.name) ?? entity.id;
    const name = (this.home && modelOf(this.home).items.get(entity.id)?.name) ?? there;
    const cancel = html`<button class="cancel" type="button" @keydown=${this.onRepeat} @click=${() => this.end("cancelled")}>${t.dialog.cancel}</button>`;
    const confirm = html`<button
      class="confirm"
      type="button"
      aria-disabled=${this.armed ? "false" : "true"}
      @pointerdown=${(event: PointerEvent) => session.gate?.pointerDown(monotonic(), event.isTrusted)}
      @pointercancel=${(event: PointerEvent) => session.gate?.cancel(event.isTrusted)}
      @keydown=${this.onConfirmKey}
      @click=${this.onConfirmClick}
    >${action}</button>`;
    return html`<dialog
      aria-labelledby=${name === there ? "kind title name" : "kind title name there"}
      aria-describedby="note"
      @cancel=${() => this.onNativeClose(session)}
      @close=${() => this.onNativeClose(session)}
      @pointerdown=${this.onDialogDown}
      @click=${this.onDialogClick}
      @keydown=${this.onDialogKey}
    >
      <p class="kind" id="kind">${kind}</p>
      <h2 id="title">${action}</h2>
      <p class="name" id="name">${renderName(name, kind)}</p>
      ${name === there ? nothing : html`<p class="detail" id="there" dir="auto">${t.dialog.nameThere(there)}</p>`}
      ${detail === null ? nothing : html`<p class="detail">${detail}</p>`}
      <slot name="code">${
        session.code === undefined
          ? nothing
          : html`<snugboard-code-field
              .kind=${session.code}
              .language=${this.language}
              @keydown=${this.onFieldKey}
            ></snugboard-code-field>`
      }</slot>
      <p class="note" id="note">${t.dialog.note}</p>
      <div class="buttons">${this.swapped ? html`${confirm}${cancel}` : html`${cancel}${confirm}`}</div>
    </dialog>`;
  }
}

if (!customElements.get("snugboard-deliberate-dialog")) {
  customElements.define("snugboard-deliberate-dialog", DeliberateDialog);
}
