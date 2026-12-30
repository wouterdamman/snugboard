// Asks the integration for the settings (docs/contracts/2.1-settings.md, section 6, and decision
// 0031). It opens no subscription: the source asks again at the moments that it checks the
// connection. No answer, a refusal or an answer in another version keeps what is known.
import { mergeSettings, SETTINGS_VERSION } from "../../data/settings.ts";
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
  let settings = mergeSettings(first, readOwnLook(user));
  /** The revisions of the last answer, given back so that the next one can say "unchanged". */
  let known: unknown;
  /** Only the answer to the last question counts: an older one may be older news. */
  let asked = 0;

  /** What the pages would draw, as text, so that an answer without news draws nothing. */
  const textOf = ({ roomsOrder, hiddenRooms, look }: HomeSettings) =>
    JSON.stringify([roomsOrder, Array.from(hiddenRooms), look]);

  function take(answer: unknown): void {
    if (!isRaw(answer) || answer.version !== SETTINGS_VERSION || answer.unchanged === true) return;
    known = answer.revisions;
    keepOwnLook(user, answer.user);
    const next = mergeSettings(answer.house, answer.user);
    if (textOf(next) === textOf(settings)) return;
    settings = next;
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
