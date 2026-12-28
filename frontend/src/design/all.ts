// The one object the generator reads: every token value of contract 0.6 in one place.
import { colors } from "./colors.ts";
import { motion } from "./motion.ts";
import { scales } from "./scales.ts";
import type { DesignTokens } from "./tokens.ts";

export const designTokens: DesignTokens = { colors, scales, motion };
