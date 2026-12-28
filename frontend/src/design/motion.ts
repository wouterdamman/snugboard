// Motion tokens (contract of sub-phase 0.6, sections 1 and 4). Durations are milliseconds.
import { type CSSResult, unsafeCSS } from "lit";
import type { MotionTokens } from "./tokens.ts";

export const motion = {
  duration: { fast: 120, normal: 200, slow: 320 },
  easing: { standard: "cubic-bezier(0.2, 0, 0, 1)" },
} satisfies MotionTokens;

/**
 * The only media query that may hold motion. Old browsers (Chrome 67 and older) do not know
 * `prefers-reduced-motion`, so they never match this guard and show no motion at all. Motion is
 * opt-in: it appears only where the device asks for no reduction.
 */
export const REDUCED_MOTION_GUARD = "@media (prefers-reduced-motion: no-preference)";

/** Wraps plain CSS text in the motion guard. Every transition, animation and keyframes goes here. */
export function motionOnlyText(css: string): string {
  return `${REDUCED_MOTION_GUARD} {\n${css}\n}`;
}

/** The Lit form of `motionOnlyText`: use it for a css`...` block that holds motion. */
export function motionOnly(inner: CSSResult): CSSResult {
  return unsafeCSS(motionOnlyText(inner.cssText));
}
