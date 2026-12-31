// One person who changes one layer of the settings: read, draft, save (docs/contracts/2.3a-edit-base.md).
// Nothing is sent before `done`. No Lit and no page in here. It lives longer than the element that
// shows it: Home Assistant can build that again at any moment (decision 0031), and then the new
// element takes over with `attach`.
import { type Address, HOME } from "../app/address.ts";
import { keepEditor, keptEditor } from "../app/kept-editor.ts";
import { modelOf } from "../data/cache.ts";
import { mergeSettings, SETTINGS_VERSION, withSettings } from "../data/settings.ts";
import type { Look } from "../design/look.ts";
import type {
  HomeSettings,
  HomeSnapshot,
  HomeSource,
  SettingsCommand,
  SettingsLayer,
  SettingsPart,
  SetupOpen,
} from "../home/types.ts";
import { editWords } from "../i18n/edit.ts";
import { firstMessagesFor } from "../i18n/first.ts";
import { deepActiveElement } from "../pages/keep-place.ts";
import {
  isLayer,
  type Layer,
  type OtherChange,
  otherChanges,
  put,
  rebase,
  same,
} from "./layers.ts";

export type EditProblem =
  /** Somebody else saved first. The draft is now on top of that, and the person looks again. */
  | "conflict"
  /** Sent, and no answer: it may have been saved. */
  | "unsure"
  | "offline"
  | "tooFast"
  | "readOnly"
  | "disk"
  | "notAllowed"
  /** This page and the integration are not of the same version. */
  | "outdated"
  | "refused"
  | "failed";

/** The codes of our own source and of the integration (contract 2.1, section 4). */
const PROBLEMS: ReadonlyMap<unknown, EditProblem> = new Map<unknown, EditProblem>([
  ["conflict", "conflict"],
  ["no_answer", "unsure"],
  // Home Assistant's own code for a connection that was lost after the message was sent.
  [3, "unsure"],
  // The page stopped waiting, because its element was built again.
  ["aborted", "unsure"],
  ["not_connected", "offline"],
  ["too_fast", "tooFast"],
  ["read_only", "readOnly"],
  ["write_failed", "disk"],
  ["unauthorized", "notAllowed"],
  ["unknown_command", "outdated"],
  ["invalid_format", "outdated"],
  ["invalid_settings", "refused"],
]);

/** `asking`: the change makes the house less safe, and nothing is saved until the person says yes. */
export type EditPhase = "opening" | "editing" | "asking" | "saving" | "closed";

/** The element that shows the editor now. */
export interface EditHost {
  source(): HomeSource | undefined;
  /** Something of the editor is different: draw again. */
  redraw(): void;
  /** The element itself, to give the focus back. A test has none. */
  readonly page?: HTMLElement;
}

/** What the integration said the last time. */
interface Known {
  readonly revisions: Layer;
  readonly house: Layer;
  readonly user: Layer;
  /** Null: the answer did not have it. That is not an empty list. */
  readonly safety: Layer | null;
  /** They were damaged: empty is only where the person starts, and every save asks. */
  readonly lost: boolean;
  /** They came back from a copy of this moment, and nobody saved them since. */
  readonly from: number | null;
  readonly mayEditHouse: boolean;
}

/** What a person changes: the things of a page, how the dashboard looks, or what protects the house. */
export type EditView = "pencil" | "gear" | "safety" | "setup" | "file";

/** Whether the questions of the setup were answered or skipped (decision 0040). In a layer, per layer. */
export const SETUP_DONE = "setup_done";

/** The questions of the setup, in their order (contract 2.2). */
export type Question = "easy" | "language" | "house" | "safety";
/** Of the setup's last question: only with one of these in the home there is something to ask. */
const SWITCH = /^(?:switch|button|input_button|input_boolean|script|automation|scene)\./;

export class Editor {
  phase: EditPhase = "opening";
  problem: EditProblem | null = null;
  layer: SettingsPart;
  private host: EditHost;
  private known: Known = {
    revisions: {},
    house: {},
    user: {},
    safety: null,
    lost: false,
    from: null,
    mayEditHouse: false,
  };
  /** The layer as it was read, and as the person wants it. */
  private base: Layer = {};
  private draft: Layer = {};
  private merged: HomeSettings | null = null;
  /** Kept here, so that a panel that is built again shows the same screen. */
  view: EditView;
  /** The page that it was opened on. */
  readonly address: Address;
  /** What makes the house less safe, as the integration says it: "deliberate/switch.gate". */
  weaker: readonly string[] = [];
  /** What the person just did, in words, for the bar. Whoever changes the draft says it. */
  said: string | null = null;
  /** What somebody else saved in between, after a conflict. */
  theirs: readonly OtherChange[] = [];
  /** The question of the setup that is on the screen, and the ones after it. */
  question: Question | null = null;
  private next: readonly Question[] = [];
  /** The question about the language got one beforehand: once, also when the page is built again. */
  filled = false;
  private total = 1;
  /** What had the focus when it started. */
  from: HTMLElement | null = null;
  private shown: { readonly from: HomeSnapshot; readonly to: HomeSnapshot } | null = null;

  /** There is no default layer: whoever starts the editor says whose dashboard it is about. */
  constructor(
    layer: SettingsPart | "all",
    host: EditHost,
    view: EditView = "pencil",
    address: Address = HOME,
  ) {
    this.layer = layer === "all" ? "user" : layer;
    this.host = host;
    this.view = view;
    this.address = address;
    if (view === "setup") this.setup(layer as SetupOpen);
  }

  /** The title of the page while it is open. Null: the page keeps its own. */
  title(language: unknown): string | null {
    if (this.view === "pencil") return null;
    return this.view === "gear"
      ? firstMessagesFor(language).shell.look
      : editWords(language)[this.view];
  }

  attach(host: EditHost): void {
    this.host = host;
  }

  /** The draft of the layer. */
  get settings(): Layer {
    return this.draft;
  }

  /** The layer as it is kept now. */
  get stored(): Layer {
    return this.base;
  }

  /** What the layer under this one says. */
  get below(): Layer {
    return this.layer === "user" ? this.known.house : {};
  }

  /** What this person chose for themselves, as it was read. */
  get own(): Layer {
    return this.known.user;
  }

  get mayEditHouse(): boolean {
    return this.known.mayEditHouse;
  }

  /** Nobody knows the safety settings any more, and these are the first ones after that. */
  get lost(): boolean {
    return this.known.lost && this.layer === "safety";
  }

  /** The moment of the copy that the safety settings came back from. Null: they are nobody's copy. */
  get copyFrom(): number | null {
    return this.layer === "safety" ? this.known.from : null;
  }

  /** Done also saves without a change: that says that somebody looked. Not in the question of the setup. */
  private get again(): boolean {
    return this.lost || (this.view === "safety" && this.copyFrom !== null);
  }

  get dirty(): boolean {
    return !same(this.base, this.draft);
  }

  /** Reads the settings as they are now. Called again by "Try again". */
  async open(): Promise<void> {
    this.step("opening");
    const known = await this.read();
    if (this.phase === "closed") return;
    if (known === null) return this.host.redraw();
    this.known = known;
    this.base = known[this.layer] ?? {};
    this.setDraft(this.base);
    this.step("editing");
  }

  /** Changes the draft. Nothing is sent. */
  change(next: (settings: Layer, below: Layer) => Layer): void {
    if (this.phase !== "editing") return;
    this.setDraft(next(this.draft, this.below));
    this.host.redraw();
  }

  /** Says what just happened: on the screen, and to a screen reader. */
  say(said: string | null): void {
    this.said = said;
    this.host.redraw();
  }

  /** Whether a room is hidden, as the page will be. */
  isHidden(roomId: string): boolean {
    return this.settingsNow().hiddenRooms.has(roomId);
  }

  /** The settings as the page will have them. */
  settingsNow(): HomeSettings {
    this.merged ??= mergeSettings(this.below, this.draft);
    return this.merged;
  }

  /** The same changes, for somebody else: from "for me" to "for everybody" and back. */
  setLayer(layer: SettingsLayer): void {
    if (this.phase !== "editing" || layer === this.layer) return;
    if (layer === "house" && !this.known.mayEditHouse) return;
    const next = this.known[layer];
    this.layer = layer;
    this.said = null;
    this.setDraft(rebase(this.base, this.draft, next));
    this.base = next;
    this.host.redraw();
  }

  /**
   * The home as it will be after `done`. The house alone when the change is for everybody. The safety
   * settings are in no page of it, so there it is the home as it is.
   */
  preview(home: HomeSnapshot): HomeSnapshot {
    if (this.phase === "opening" || this.layer === "safety") return home;
    if (this.shown?.from !== home) {
      const next = this.settingsNow();
      this.shown = { from: home, to: withSettings(home, { ...next, look: this.look(next.look) }) };
    }
    return this.shown.to;
  }

  /** The screen shows the look for everybody, and not what this person needs to read it. */
  get everybodysLook(): boolean {
    return this.view === "gear" && this.layer === "house";
  }

  /**
   * How a person reads stays theirs while they change something for everybody. Only the gear shows all of
   * the look for everybody, because that is what it is for, and the bar says so.
   */
  private look(next: Look): Look {
    if (this.layer === "user" || this.everybodysLook) return next;
    const own = mergeSettings(this.known.house, this.known.user).look;
    if (this.view === "pencil") return own;
    // In the setup they chose their language a moment ago.
    const spoken = this.view === "setup" && this.own.language !== undefined;
    return {
      ...next,
      language: (spoken ? own : next).language,
      textScale: own.textScale,
      wishes: own.wishes,
    };
  }

  /** The questions of the setup: about the person, and then about the house. `open` reads and starts. */
  setup(open: SetupOpen): void {
    this.view = "setup";
    const { home } = (this.host.page ?? {}) as { readonly home?: HomeSnapshot };
    // Without a switch nothing can open a door in silence. It stays reachable under Security.
    const doors =
      home === undefined ||
      home.settings?.safetyLost === true ||
      Array.from(modelOf(home).items.keys()).some((id) => SWITCH.test(id));
    const questions: Question[] = open === "house" ? [] : ["easy", "language"];
    if (open !== "user") questions.push("house", ...(doors ? (["safety"] as const) : []));
    this.total = questions.length;
    this.ask(questions);
  }

  private ask(questions: readonly Question[]): void {
    const [question = "easy", ...rest] = questions;
    this.question = question;
    this.next = rest;
    this.layer = question === "house" || question === "safety" ? question : "user";
  }

  /** The page with the files, from the gear menu. */
  files(): void {
    this.view = "file";
    void this.open();
  }

  /** The place of this question, and how many there are. */
  get place(): readonly [number, number] {
    return [this.total - this.next.length, this.total];
  }

  /** The next question without an answer to this one. When something is wrong it is over. */
  async skip(): Promise<void> {
    if (this.phase === "saving") return;
    if (this.phase === "opening" || this.problem !== null) {
      this.next = [];
      return this.close();
    }
    // Skipping is no answer to what protects the house: nothing is saved.
    this.setDraft(this.base);
    if (this.layer === "safety") return this.over(false);
    this.phase = "editing";
    await this.done();
  }

  /** Saves, and closes when it is certain that it was saved. */
  async done(): Promise<void> {
    if (this.phase !== "editing") return;
    // The last question about the person, or about the house. The one about doors has no place for it.
    const more = this.next[0] === "language" || this.next[0] === "safety";
    if (this.view === "setup" && this.layer !== "safety" && !more)
      this.setDraft(put(this.draft, SETUP_DONE, true));
    if (!this.dirty && !this.again) return this.over(false);
    await this.save([]);
  }

  /** Done with this page. The house is only set up after the question about doors was answered or skipped. */
  private async over(saved: boolean): Promise<void> {
    if (this.question === "safety" && this.known.house[SETUP_DONE] !== true) {
      this.step("saving");
      const problem = await this.houseIsDone();
      // When the answer was kept there is nothing to repair here: the invitation comes back later.
      if (problem !== null && !saved) return this.step("editing", problem);
    }
    this.close();
  }

  /** Stores only that, in the settings of the house as they are now. */
  private async houseIsDone(): Promise<EditProblem | null> {
    const known = await this.read();
    if (known === null) return this.problem;
    if (known.house[SETUP_DONE] === true) return null;
    try {
      await this.send("save_house", {
        settings: put(known.house, SETUP_DONE, true),
        base_revision: known.revisions.house,
      });
      // floor-ok: settings and use are our own HomeSource, not the browser one
      this.host.source()?.settings?.use(await this.send("get"));
      return null;
    } catch (error) {
      return problemOf(error) === "unsure" ? "unsure" : "failed";
    }
  }

  /** The answer to "this makes the house less safe". Yes: save it, with the list that was on the screen. */
  async agree(yes: boolean): Promise<void> {
    if (this.phase !== "asking") return;
    if (yes) await this.save(this.weaker);
    else this.step("editing");
  }

  private async save(weaker: readonly string[]): Promise<void> {
    this.step("saving");
    try {
      const answer = await this.send(`save_${this.layer}`, {
        settings: this.draft,
        base_revision: this.known.revisions[this.layer],
        ...(weaker.length > 0 ? { weaker } : {}),
      });
      this.saved(isLayer(answer) ? answer.revision : undefined);
    } catch (error) {
      const list = weakerOf(error);
      if (list !== null) {
        this.weaker = list;
        this.step("asking");
        return;
      }
      const problem = problemOf(error);
      if (problem === "conflict" || problem === "unsure") await this.lookAgain(problem);
      else this.step("editing", problem);
    }
  }

  /** Forgets the draft. Not while it is being saved: that cannot be taken back. */
  cancel(): void {
    if (this.phase !== "saving") this.close();
  }

  private step(phase: EditPhase, problem: EditProblem | null = null): void {
    this.phase = phase;
    this.problem = problem;
    this.host.redraw();
  }

  private close(): void {
    if (this.next.length > 0) {
      this.ask(this.next);
      this.said = null;
      void this.open();
      return;
    }
    keepEditor(null);
    this.step("closed");
    void this.focusBack();
  }

  /** The button that started it was away in the meantime: often it is a new one now. */
  private async focusBack(): Promise<void> {
    const { page } = this.host;
    await (page as { updateComplete?: Promise<unknown> } | undefined)?.updateComplete;
    // The setup and the files are behind the gear.
    const button = `.${this.view === "setup" || this.view === "file" ? "gear" : this.view}`;
    const back = this.from?.isConnected
      ? this.from
      : (page?.shadowRoot?.querySelector<HTMLElement>(button) ??
        page?.shadowRoot?.querySelector<HTMLElement>(".page-title"));
    back?.focus({ preventScroll: true });
  }

  private setDraft(draft: Layer): void {
    this.draft = draft;
    this.merged = null;
    this.shown = null;
  }

  /** Sends one command. A page uses it only for what stores nothing: a file out, and a look at one. */
  send(command: SettingsCommand, data?: object): Promise<unknown> {
    const route = this.host.source()?.settings;
    return route === undefined
      ? Promise.reject({ code: "not_connected" })
      : route.send(command, data);
  }

  /** Asks for everything. Null, with `problem` set, when there is nothing to work with. */
  private async read(): Promise<Known | null> {
    let answer: unknown;
    try {
      answer = await this.send("get");
    } catch (error) {
      const problem = problemOf(error);
      // Nothing was sent that can have changed something.
      this.problem = problem === "unsure" ? "offline" : problem;
      return null;
    }
    if (!isLayer(answer) || answer.version !== SETTINGS_VERSION) {
      this.problem = "outdated";
      return null;
    }
    const { revisions, house, user } = answer;
    const lost = answer.safety_problem === "lost";
    const safety = lost ? {} : isLayer(answer.safety) ? answer.safety : null;
    const from = typeof answer.safety_copy_from === "number" ? answer.safety_copy_from : null;
    if (answer.problem != null) this.problem = "readOnly";
    else if (!isLayer(revisions) || !isLayer(house) || !isLayer(user)) this.problem = "failed";
    else if (this.layer !== "user" && answer.may_save_house !== true) this.problem = "notAllowed";
    else if (this.layer === "safety" && safety === null) this.problem = "failed";
    else {
      const mayEditHouse = answer.may_save_house === true;
      return { revisions, house, user, safety, lost, from, mayEditHouse };
    }
    return null;
  }

  /** After a conflict or no answer: what is stored now decides. */
  private async lookAgain(problem: "conflict" | "unsure"): Promise<void> {
    const known = await this.read();
    if (known === null) {
      // Not knowing whether it was saved is the thing to say, unless saving is over for good.
      const now = this.problem;
      this.step("editing", now === "offline" || now === "failed" ? problem : now);
      return;
    }
    const theirs = known[this.layer] ?? {};
    if (
      same(theirs, this.draft) &&
      !(this.layer === "safety" && (known.lost || known.from !== null))
    ) {
      // It was saved after all, or somebody else wants exactly the same.
      this.known = known;
      this.saved(known.revisions[this.layer]);
      return;
    }
    if (known.revisions[this.layer] === this.known.revisions[this.layer]) {
      this.step("editing", "unsure");
      return;
    }
    this.known = known;
    this.theirs = otherChanges(this.base, this.draft, theirs, this.below);
    this.setDraft(rebase(this.base, this.draft, theirs));
    this.base = theirs;
    this.step("editing", "conflict");
  }

  /** Shows it at once on this screen: the source gets what it would hear half a minute later. */
  private saved(revision: unknown): void {
    if (typeof revision === "number") {
      const { revisions, house, user, safety, lost, from } = this.known;
      const other = this.layer !== "safety";
      // floor-ok: settings and use are our own HomeSource, not the browser one
      this.host.source()?.settings?.use({
        version: SETTINGS_VERSION,
        revisions: { ...revisions, [this.layer]: revision },
        house,
        user,
        safety,
        safety_problem: lost && other ? "lost" : null,
        safety_copy_from: other ? from : null,
        [this.layer]: this.draft,
      });
    }
    void this.over(true);
  }
}

/** The list of the integration when a change makes the house less safe, else null. */
function weakerOf(error: unknown): readonly string[] | null {
  if (!isLayer(error) || error.code !== "needs_confirmation" || !Array.isArray(error.weaker))
    return null;
  return error.weaker.filter((what): what is string => typeof what === "string");
}

export function problemOf(error: unknown): EditProblem {
  // Hostile, or our own HomeSourceError: only the code is read, and only one that is on the list.
  // Home Assistant puts it one level deeper when the connection was lost.
  const from = isLayer(error) && isLayer(error.error) ? error.error : error;
  const code = isLayer(from) ? from.code : undefined;
  return PROBLEMS.get(code) ?? "failed";
}

/** Opens the editor on a page. The first load has only the call. */
export async function startEditor(
  host: EditHost & { readonly page: HTMLElement },
  layer: SettingsPart | "all",
  view: EditView,
  address: Address,
): Promise<void> {
  const { page } = host;
  if (!page.isConnected || keptEditor() !== null) return;
  const editor = new Editor(layer, host, view, address);
  editor.from = deepActiveElement();
  keepEditor(editor);
  void editor.open();
  // The button goes away, and what can be changed comes after the title.
  await (page as { updateComplete?: Promise<unknown> }).updateComplete;
  if (editor.from?.isConnected !== true)
    page.shadowRoot?.querySelector<HTMLElement>(".page-title")?.focus({ preventScroll: true });
}
