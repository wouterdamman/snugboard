// The scales of the design system (contract 0.6, section 1). The same in every theme.
// Numbers are CSS pixels unless the name says otherwise. The font is the one of the device (decision 0043).
import { breakpoint, ring, widest } from "./first-scales.ts";
import type { Scales } from "./tokens.ts";

export const scales = {
  space: { 1: 4, 2: 8, 3: 12, 4: 16, 5: 20, 6: 24, 7: widest },
  radius: { card: 20, control: 14, inner: 10, round: "50%" },
  height: {
    control: 52,
    segment: 44,
    row: 48,
    "row-large": 64,
    "tap-min": 44,
    "tile-phone": 88,
    "tile-tablet": 118,
    "tile-wide": 52,
  },
  fontFamily:
    '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", Roboto, system-ui, sans-serif',
  fontSize: {
    label: 12,
    meta: 13,
    body: 15,
    "row-title": 16,
    "number-small": 24,
    "page-title": 32,
    "number-hero": 48,
  },
  fontWeight: { light: 300, regular: 400, strong: 600 },
  tracking: { number: -0.02, label: 0.04 },
  line: { hairline: 1, strong: 2, ...ring },
  iconSize: { small: 16, medium: 20, large: 24 },
  breakpoint,
} satisfies Scales;
