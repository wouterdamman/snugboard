// One person who changes one layer of the settings: read, draft, save (docs/contracts/2.3a-edit-base.md).
// Nothing is sent before `done`. No Lit and no page in here. It lives longer than the element that
// shows it: Home Assistant can build that again at any moment (decision 0031), and then the new
// element takes over with `attach`.
import { type Address, HOME } from "../app/address.ts";
import { mergeSettings, SETTINGS_VERSION, withSettings } from "../data/settings.ts";
import type {
  HomeSettings,
  HomeSnapshot,
  HomeSource,
  SettingsLayer,
  SettingsPart,
} from "../home/types.ts";
import { editWords } from "../i18n/edit.ts";
import { firstMessagesFor } from "../i18n/first.ts";
import { isLayer, type Layer, type OtherChange, otherChanges, rebase, same } from "./layers.ts";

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
}

/** What the integration said the last time. */
interface Known {
  readonly revisions: Layer;
  readonly house: Layer;
  readonly user: Layer;
  /** Null: the answer did not have it. That is not an empty list. */
  readonly safety: Layer | null;
  readonly mayEditHouse: boolean;
}

/** What a person changes: the things of a page, how the dashboard looks, or what protects the house. */
export type EditView = "pencil" | "gear" | "safety";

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
    mayEditHouse: false,
  };
  /** The layer as it was read, and as the person wants it. */
  private base: Layer = {};
  private draft: Layer = {};
  private merged: HomeSettings | null = null;
  /** Kept here, so that a panel that is built again shows the same screen. */
  readonly view: EditView;
  /** The page that it was opened on. */
  readonly address: Address;
  /** What makes the house less safe, as the integration says it: "deliberate/switch.gate". */
  weaker: readonly string[] = [];
  /** What the person just did, in words, for the bar. Whoever changes the draft says it. */
  said: string | null = null;
  /** What somebody else saved in between, after a conflict. */
  theirs: readonly OtherChange[] = [];
  private shown: { readonly from: HomeSnapshot; readonly to: HomeSnapshot } | null = null;

  /** There is no default layer: whoever starts the editor says whose dashboard it is about. */
  constructor(
    layer: SettingsPart,
    host: EditHost,
    view: EditView = "pencil",
    address: Address = HOME,
  ) {
    this.layer = layer;
    this.host = host;
    this.view = view;
    this.address = address;
  }

  /** The title of the page while it is open. Null: the page keeps its own. */
  title(language: unknown): string | null {
    if (this.view === "safety") return editWords(language).safety;
    return this.view === "gear" ? firstMessagesFor(language).shell.look : null;
  }

  attach(host: EditHost): void {
    this.host = host;
  }

  /** The draft of the layer. */
  get settings(): Layer {
    return this.draft;
  }

  /** What the layer under this one says. */
  get below(): Layer {
    return this.layer === "user" ? this.known.house : {};
  }

  get mayEditHouse(): boolean {
    return this.known.mayEditHouse;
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

  /** The home as it will be after `done`. The house alone when the change is for everybody. */
  preview(home: HomeSnapshot): HomeSnapshot {
    if (this.phase === "opening") return home;
    if (this.shown?.from !== home) {
      this.shown = { from: home, to: withSettings(home, this.settingsNow()) };
    }
    return this.shown.to;
  }

  /** Saves, and closes when it is certain that it was saved. */
  async done(): Promise<void> {
    if (this.phase !== "editing") return;
    if (!this.dirty) return this.close();
    await this.save([]);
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
    this.step("closed");
  }

  private setDraft(draft: Layer): void {
    this.draft = draft;
    this.merged = null;
    this.shown = null;
  }

  private send(command: "get" | `save_${SettingsPart}`, data?: object): Promise<unknown> {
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
    const safety = isLayer(answer.safety) ? answer.safety : null;
    if (answer.problem != null) this.problem = "readOnly";
    else if (!isLayer(revisions) || !isLayer(house) || !isLayer(user)) this.problem = "failed";
    else if (this.layer !== "user" && answer.may_save_house !== true) this.problem = "notAllowed";
    else if (this.layer === "safety" && safety === null) this.problem = "failed";
    else return { revisions, house, user, safety, mayEditHouse: answer.may_save_house === true };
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
    if (same(theirs, this.draft)) {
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
      const { revisions, house, user, safety } = this.known;
      // floor-ok: settings and use are our own HomeSource, not the browser one
      this.host.source()?.settings?.use({
        version: SETTINGS_VERSION,
        revisions: { ...revisions, [this.layer]: revision },
        house,
        user,
        safety,
        [this.layer]: this.draft,
      });
    }
    this.close();
  }
}

/** The list of the integration when a change makes the house less safe, else null. */
function weakerOf(error: unknown): readonly string[] | null {
  if (!isLayer(error) || error.code !== "needs_confirmation" || !Array.isArray(error.weaker))
    return null;
  return error.weaker.filter((what): what is string => typeof what === "string");
}

function problemOf(error: unknown): EditProblem {
  // Hostile, or our own HomeSourceError: only the code is read, and only one that is on the list.
  // Home Assistant puts it one level deeper when the connection was lost.
  const from = isLayer(error) && isLayer(error.error) ? error.error : error;
  const code = isLayer(from) ? from.code : undefined;
  return PROBLEMS.get(code) ?? "failed";
}
