export const AD_ANIMATION_TYPES = [
  "none",
  "pulse_glow",
  "cube_3d",
  "scratch_reveal",
] as const;

export type AdAnimationType = (typeof AD_ANIMATION_TYPES)[number];

export interface AdCreativeMeta {
  reveal_message?: string;
}

export type AdAnimationEngagement = "scratch_reveal" | "cube_interaction";

const animationTypeSet = new Set<string>(AD_ANIMATION_TYPES);

export function normalizeAdAnimationType(value: unknown): AdAnimationType {
  if (typeof value !== "string" || !animationTypeSet.has(value)) return "none";
  return value as AdAnimationType;
}

export function normalizeAdCreativeMeta(
  value: unknown,
  animationType: AdAnimationType,
): AdCreativeMeta {
  if (animationType !== "scratch_reveal" || !value || typeof value !== "object" || Array.isArray(value)) {
    return {};
  }

  const rawMessage = (value as Record<string, unknown>).reveal_message;
  if (typeof rawMessage !== "string") return {};

  const sanitizedMessage = Array.from(rawMessage.replace(/[<>]/g, ""), (ch) => {
    const code = ch.charCodeAt(0);
    return code <= 31 || code === 127 ? " " : ch;
  })
    .join("")
    .trim()
    .slice(0, 180);

  return {
    reveal_message: sanitizedMessage,
  };
}