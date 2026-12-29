// The words of the room tile live in `src/i18n/` (contract 1.3, section 10): one typed object per
// language. This file only gives the tile the part it needs.
import { firstMessagesFor } from "../i18n/first.ts";
import type { Language, TileMessages } from "../i18n/messages.ts";

export type { Language };
export type TileStrings = TileMessages;

export function stringsFor(language: string | undefined): TileStrings {
  return firstMessagesFor(language).tile;
}
