// The editor that is open, outside every element. Home Assistant can build the panel again at any
// moment (decision 0031), and then the draft of a person must still be there. In the first load.
import type { Editor } from "../edit/editor.ts";

let kept: Editor | null = null;

export const keptEditor = (): Editor | null => kept;
export function keepEditor(editor: Editor | null): void {
  kept = editor;
}
