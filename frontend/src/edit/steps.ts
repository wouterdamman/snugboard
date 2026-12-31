// The way back of the browser and the phone in the setup: one question back, as a person expects there
// (decision 0043). Each question after the first is an entry in the history with the same address, as
// Home Assistant does for its dialogs. Its router sees the same page, so nothing of it moves. The entries
// are taken away again when the questions are over, and an entry of somebody else is never touched.
import { keptEditor } from "../app/kept-editor.ts";
import type { Editor } from "./editor.ts";

/** Of this load of the page: after a reload the old entries say nothing. */
const MARK = `${Date.now()}`;
const KEY = "snugboard_step";

/** Our entries under the one that is shown, and the address that they are for. */
let depth = 0;
let place = "";
/** We asked the browser to go back, and it has not said that it did. */
let moving = false;

const here = () => `${location.pathname}${location.search}`;

function onPop({ state }: PopStateEvent): void {
  // On its way to or from a dialog of Home Assistant.
  if (state?.dialog) return;
  const [mark, step] = (state?.[KEY] ?? []) as readonly unknown[];
  const was = depth;
  depth = mark === MARK && typeof step === "number" && here() === place ? step : 0;
  // Another page: the draft waits on the page where it was made.
  if (here() !== place) {
    moving = false;
    return;
  }
  const editor = keptEditor();
  if (!moving && depth < was) editor?.back();
  moving = false;
  keepSteps(editor);
}

/** Called after every change of the editor. */
export function keepSteps(editor: Editor | null): void {
  if (moving) return;
  const wanted = editor?.step ?? 0;
  if (depth === 0) {
    if (wanted === 0) {
      place = here();
      window.removeEventListener("popstate", onPop);
      return;
    }
    if (place !== here()) return;
    window.addEventListener("popstate", onPop);
  }
  for (; depth < wanted; depth += 1)
    // `from` is where Home Assistant came from: its own way back reads it.
    history.pushState({ from: history.state?.from, [KEY]: [MARK, depth + 1] }, "");
  if (depth > wanted && here() === place) {
    moving = true;
    history.go(wanted - depth);
  }
}
