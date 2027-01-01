// What a media player can do and how loud it is, for its card and for the remote of a TV. Not in features.ts:
// that one comes with every page.
import { numberAttr } from "./features.ts";
import type { Item } from "./types.ts";

export const MEDIA_FEATURES = {
  pause: 1,
  volumeSet: 4,
  volumeMute: 8,
  previousTrack: 16,
  nextTrack: 32,
  turnOn: 128,
  turnOff: 256,
  volumeStep: 1024,
  selectSource: 2048,
  play: 16384,
} as const;

/** The volume as a whole percentage, or null when it is not reported as 0 to 1. */
export function volumeOf(item: Item): number | null {
  const level = numberAttr(item, "volume_level", { min: 0, max: 1 });
  return level === null ? null : Math.round(level * 100);
}
