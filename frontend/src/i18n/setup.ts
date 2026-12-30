// The shape of the words of the questions of the setup. They come with that page, a file per language.
import type { SettingsLayer } from "../home/types.ts";

export type SetupWords = {
  readonly [L in SettingsLayer]: { readonly title: string; readonly text: string };
} & {
  readonly rooms: string;
  readonly roomsNote: string;
};
