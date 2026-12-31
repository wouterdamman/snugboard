// Asks the integration for the settings (docs/contracts/2.1-settings.md, section 6, and decision
// 0031). It opens no subscription: the source asks again at the moments that it checks the
// connection. No answer, a refusal or an answer in another version keeps what is known.
import { mergeSettings, SETTINGS_VERSION, safetyOf, setupOf } from "../../data/settings.ts";
import { keepOwnLook, readOwnLook } from "../../layout/device-store.ts";
import type { HomeSettings } from "../types.ts";
import { isRaw } from "./read.ts";

export interface SettingsReader {
  /** The merged settings. The same object while nothing changed. */
  current(): HomeSettings;
  ask(): void;
  /** Takes an answer that somebody else got. One that is still on its way is older. */
  use(answer: unknown): void;
}

/**
 * `first`: the layer of the house that came with the registration of the panel, or anything at all.
 * `user`: whose look this device may remember, so that the first draw already has it (decision 0039).
 * `send` waits for an answer and has its own time limit. `changed` is called when the pages differ.
 */
export function createSettingsReader(
  first: unknown,
  user: unknown,
  send: (message: { type: string; known?: unknown }) => Promise<unknown>,
  changed: () => void,
): SettingsReader {
  // The safety settings are not in the registration: until the answer is here nobody knows them.
  let settings: HomeSettings = { ...mergeSettings(first, readOwnLook(user)), safety: null };
  let safetyText: string | undefined;
  /** The last answer as text, so that one without news draws nothing. */
  let last: string | undefined;
  /** The revisions of the last answer, given back so that the next one can say "unchanged". */
  let known: unknown;
  /** Only the answer to the last question counts: an older one may be older news. */
  let asked = 0;

  function take(answer: unknown): void {
    if (!isRaw(answer) || answer.version !== SETTINGS_VERSION || answer.unchanged === true) return;
    known = answer.revisions;
    keepOwnLook(user, answer.user);
    let { safety, safetyLost, safetyFrom, admin } = settings;
    if ("may_save_house" in answer) admin = answer.may_save_house === true;
    // With a problem the integration does not know them either: that is not an empty list.
    if (answer.problem == null) {
      safetyLost = answer.safety_problem === "lost";
      const from = answer.safety_copy_from;
      safetyFrom = typeof from === "number" ? from : undefined;
    }
    if (safetyLost) {
      safety = null;
      safetyText = undefined;
    } else if (answer.problem == null && isRaw(answer.safety)) {
      const text = JSON.stringify(answer.safety);
      // The same object while nothing changed, so that the things of the house keep theirs.
      if (text !== safetyText) safety = safetyOf(answer.safety);
      safetyText = text;
    }
    // With a problem nothing can be saved, so nobody is asked anything.
    const setup = answer.problem == null ? setupOf(answer.house, answer.user, admin) : null;
    const told = [safetyText, safetyLost, safetyFrom, admin, setup];
    const text = JSON.stringify([answer.house, answer.user, told]);
    if (text === last) return;
    last = text;
    settings = {
      ...mergeSettings(answer.house, answer.user),
      safety,
      safetyLost,
      safetyFrom,
      admin,
      setup,
    };
    changed();
  }

  return {
    current: () => settings,
    use(answer) {
      asked += 1;
      take(answer);
    },
    ask() {
      asked += 1;
      const mine = asked;
      send({ type: "snugboard/settings/get", ...(isRaw(known) ? { known } : {}) }).then(
        (answer) => {
          if (mine === asked) take(answer);
        },
        () => undefined,
      );
    },
  };
}
