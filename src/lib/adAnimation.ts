export const AD_ANIMATION_TYPES = [
  "none",
  "pulse_glow",
  "cube_3d",
  "scratch_reveal",
  "glitter_ad",
  "swipe_deck",
  "drag_drop",
  "shake_reveal",
  "swipe_reveal",
  "spin_wheel",
  "tap_pop",
  "parallax_3d",
  "carousel_3d",
  "mini_game",
  "expandable_banner",
] as const;

export type AdAnimationType = (typeof AD_ANIMATION_TYPES)[number];

export type AdFormatCategory =
  | "Display"
  | "Reveal & Tactile"
  | "Gamified"
  | "3D & Motion";

export interface AdPromoCard {
  title: string;
  subtitle?: string;
}

export interface AdCreativeMeta {
  accent_color?: string;
  cta_label?: string;
  reveal_message?: string;
  secondary_image_url?: string;
  before_label?: string;
  after_label?: string;
  expanded_headline?: string;
  expanded_body?: string;
  cards?: AdPromoCard[];
  wheel_prizes?: string[];
  drag_prompt?: string;
  game_goal?: number;
  game_reward_label?: string;
  category?: string;
  context_keywords?: string[] | string;
}

export const AD_IMPRESSION_EVENT_TYPES = ["impression", "view"] as const;
export const AD_CLICK_EVENT_TYPES = ["click", "cta_click"] as const;
export const AD_ENGAGEMENT_EVENT_TYPES = [
  "scratch_reveal",
  "cube_interaction",
  "glitter_spark",
  "swipe",
  "reveal",
  "wheel_spin",
  "expand",
  "collapse",
  "game_start",
  "game_complete",
  "drag_drop",
  "tap_pop",
  "carousel_spin",
  "parallax_move",
] as const;

export type AdAnimationEngagement = (typeof AD_ENGAGEMENT_EVENT_TYPES)[number];
export type AdEventType =
  | (typeof AD_IMPRESSION_EVENT_TYPES)[number]
  | (typeof AD_CLICK_EVENT_TYPES)[number]
  | AdAnimationEngagement;

export const ALL_AD_EVENT_TYPES: readonly AdEventType[] = [
  ...AD_IMPRESSION_EVENT_TYPES,
  ...AD_CLICK_EVENT_TYPES,
  ...AD_ENGAGEMENT_EVENT_TYPES,
];

const impressionEventSet = new Set<string>(AD_IMPRESSION_EVENT_TYPES);
const clickEventSet = new Set<string>(AD_CLICK_EVENT_TYPES);
const engagementEventSet = new Set<string>(AD_ENGAGEMENT_EVENT_TYPES);
const allEventSet = new Set<string>(ALL_AD_EVENT_TYPES);
const animationTypeSet = new Set<string>(AD_ANIMATION_TYPES);

export function isImpressionEventType(value: unknown): boolean {
  return typeof value === "string" && impressionEventSet.has(value);
}

export function isClickEventType(value: unknown): boolean {
  return typeof value === "string" && clickEventSet.has(value);
}

export function isInteractionEventType(value: unknown): boolean {
  return typeof value === "string" && engagementEventSet.has(value);
}

export function isSupportedAdEventType(value: unknown): value is AdEventType {
  return typeof value === "string" && allEventSet.has(value);
}

export interface AdFormatDefinition {
  id: AdAnimationType;
  label: string;
  shortLabel: string;
  category: AdFormatCategory;
  description: string;
  interactionHint: string;
  enabled: boolean;
  supported: boolean;
  supportsRevealMessage?: boolean;
  supportsSecondaryImage?: boolean;
  supportsBeforeAfterLabels?: boolean;
  supportsCards?: boolean;
  supportsWheelPrizes?: boolean;
  supportsExpandedCopy?: boolean;
  supportsDragPrompt?: boolean;
  supportsMiniGame?: boolean;
}

export const AD_FORMAT_CATALOG: readonly AdFormatDefinition[] = [
  {
    id: "none",
    label: "Static Display Banner",
    shortLabel: "Static",
    category: "Display",
    description: "Clean classic banner creative with full aspect-ratio display and direct CTA.",
    interactionHint: "Direct click-through",
    enabled: true,
    supported: true,
  },
  {
    id: "pulse_glow",
    label: "Pulse Glow Banner",
    shortLabel: "Pulse",
    category: "Display",
    description: "Subtle attention-drawing border glow with animated CTA button.",
    interactionHint: "Ambient pulse + CTA",
    enabled: true,
    supported: true,
  },
  {
    id: "cube_3d",
    label: "Interactive 3D Cube",
    shortLabel: "3D Cube",
    category: "3D & Motion",
    description: "Four-sided rotating 3D showcase users can swipe or spin manually.",
    interactionHint: "Swipe or drag to rotate",
    enabled: true,
    supported: true,
  },
  {
    id: "scratch_reveal",
    label: "Scratch to Reveal",
    shortLabel: "Scratch Foil",
    category: "Reveal & Tactile",
    description: "Metallic silver foil layer users rub away to unlock your promo message.",
    interactionHint: "Scratch or tap to reveal",
    enabled: true,
    supported: true,
    supportsRevealMessage: true,
  },
  {
    id: "glitter_ad",
    label: "Glitter Ad",
    shortLabel: "Glitter",
    category: "3D & Motion",
    description: "Iridescent shimmer particles and metallic highlights reactive to pointer movement.",
    interactionHint: "Hover or tap to shimmer",
    enabled: true,
    supported: true,
  },
  {
    id: "swipe_deck",
    label: "Swipe Deck / Card Stack",
    shortLabel: "Swipe Deck",
    category: "3D & Motion",
    description: "Stacked promo cards visitors can flick left/right or step through smoothly.",
    interactionHint: "Swipe or tap next card",
    enabled: true,
    supported: true,
    supportsCards: true,
    supportsSecondaryImage: true,
  },
  {
    id: "drag_drop",
    label: "Drag & Drop Interaction",
    shortLabel: "Drag & Drop",
    category: "Reveal & Tactile",
    description: "Tactile reward token users drag or tap into the drop zone to unlock an offer.",
    interactionHint: "Drag reward into target",
    enabled: true,
    supported: true,
    supportsRevealMessage: true,
    supportsDragPrompt: true,
  },
  {
    id: "shake_reveal",
    label: "Shake to Reveal",
    shortLabel: "Shake Reveal",
    category: "Reveal & Tactile",
    description: "Motion-triggered reveal for phones with instant tap-to-shake fallback.",
    interactionHint: "Shake device or tap button",
    enabled: true,
    supported: true,
    supportsRevealMessage: true,
  },
  {
    id: "swipe_reveal",
    label: "Swipe to Reveal / Slider",
    shortLabel: "Before / After",
    category: "Reveal & Tactile",
    description: "Interactive comparison slider comparing two visuals or states side-by-side.",
    interactionHint: "Drag slider handle",
    enabled: true,
    supported: true,
    supportsSecondaryImage: true,
    supportsBeforeAfterLabels: true,
  },
  {
    id: "spin_wheel",
    label: "Spin the Wheel",
    shortLabel: "Spin Wheel",
    category: "Gamified",
    description: "Segmented promo prize wheel with smooth physics spin and instant prize claim.",
    interactionHint: "Tap to spin & win",
    enabled: true,
    supported: true,
    supportsWheelPrizes: true,
  },
  {
    id: "tap_pop",
    label: "Tap and Pop",
    shortLabel: "Tap & Pop",
    category: "Gamified",
    description: "Interactive offer bubbles visitors pop to uncover hidden savings or perks.",
    interactionHint: "Pop bubbles to unlock",
    enabled: true,
    supported: true,
    supportsRevealMessage: true,
  },
  {
    id: "parallax_3d",
    label: "3D Parallax",
    shortLabel: "3D Parallax",
    category: "3D & Motion",
    description: "Multi-layer spatial depth card that tilts smoothly in response to pointer position.",
    interactionHint: "Move cursor or tilt card",
    enabled: true,
    supported: true,
    supportsSecondaryImage: true,
  },
  {
    id: "carousel_3d",
    label: "3D Carousel Spin",
    shortLabel: "3D Carousel",
    category: "3D & Motion",
    description: "Circular 3D multi-card showcase with drag rotation and previous/next controls.",
    interactionHint: "Spin carousel cards",
    enabled: true,
    supported: true,
    supportsCards: true,
    supportsSecondaryImage: true,
  },
  {
    id: "mini_game",
    label: "Interactive Mini-Game",
    shortLabel: "Mini-Game",
    category: "Gamified",
    description: "Quick catch-the-offer challenge inside the banner that rewards completion.",
    interactionHint: "Catch glowing tokens",
    enabled: true,
    supported: true,
    supportsMiniGame: true,
    supportsRevealMessage: true,
  },
  {
    id: "expandable_banner",
    label: "Expandable Banner",
    shortLabel: "Expandable",
    category: "Display",
    description: "Compact header strip that smoothly expands into a rich brand showcase with close button.",
    interactionHint: "Expand for full offer",
    enabled: true,
    supported: true,
    supportsExpandedCopy: true,
    supportsSecondaryImage: true,
  },
];

export const AD_FORMAT_MAP: Record<AdAnimationType, AdFormatDefinition> = AD_FORMAT_CATALOG.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<AdAnimationType, AdFormatDefinition>,
);

export function getAdFormatDefinition(value: unknown): AdFormatDefinition {
  const normalized = normalizeAdAnimationType(value);
  return AD_FORMAT_MAP[normalized];
}

export function getAnimationLabel(value: unknown): string {
  return getAdFormatDefinition(value).shortLabel;
}

export const ENABLED_AD_FORMATS_SETTING_KEY = "enabled_ad_formats";

export const WORKING_3_AD_FORMATS: readonly AdAnimationType[] = [
  "none",
  "pulse_glow",
  "cube_3d",
];

export const DEFAULT_ENABLED_AD_FORMATS: readonly AdAnimationType[] = WORKING_3_AD_FORMATS;

export function normalizeAdAnimationType(value: unknown): AdAnimationType {
  if (typeof value !== "string" || !animationTypeSet.has(value)) return "none";
  return value as AdAnimationType;
}

export function normalizeEnabledAdFormats(raw: unknown): AdAnimationType[] {
  let parsed: unknown = raw;
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!trimmed) return [...DEFAULT_ENABLED_AD_FORMATS];
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      return [...DEFAULT_ENABLED_AD_FORMATS];
    }
  }

  if (!Array.isArray(parsed)) {
    return [...DEFAULT_ENABLED_AD_FORMATS];
  }

  const validSet = new Set<AdAnimationType>();
  for (const entry of parsed) {
    if (typeof entry === "string" && animationTypeSet.has(entry)) {
      validSet.add(entry as AdAnimationType);
    }
  }

  if (validSet.size === 0) {
    return [...DEFAULT_ENABLED_AD_FORMATS];
  }

  return AD_ANIMATION_TYPES.filter((id) => validSet.has(id));
}

export function serializeEnabledAdFormats(formats: readonly AdAnimationType[]): string {
  const validSet = new Set<AdAnimationType>();
  for (const id of formats) {
    if (animationTypeSet.has(id)) {
      validSet.add(id);
    }
  }
  const ordered = validSet.size > 0
    ? AD_ANIMATION_TYPES.filter((id) => validSet.has(id))
    : [...DEFAULT_ENABLED_AD_FORMATS];
  return JSON.stringify(ordered);
}

export function resolveSafeAdAnimationType(
  current: unknown,
  enabledFormats?: readonly AdAnimationType[],
): AdAnimationType {
  const candidate = normalizeAdAnimationType(current);
  if (!enabledFormats) {
    return candidate;
  }

  const validPool = AD_ANIMATION_TYPES.filter((id) => enabledFormats.includes(id));
  const safePool = validPool.length > 0 ? validPool : [...DEFAULT_ENABLED_AD_FORMATS];

  if (safePool.includes(candidate)) return candidate;
  if (safePool.includes("none")) return "none";
  if (safePool.includes("cube_3d")) return "cube_3d";
  if (safePool.includes("pulse_glow")) return "pulse_glow";
  return safePool[0] || "none";
}

export function sanitizePlainText(value: unknown, maxLength: number): string {
  if (typeof value !== "string") return "";
  const noAngles = value.replace(/[<>]/g, "");
  return Array.from(noAngles, (ch) => {
    const code = ch.charCodeAt(0);
    return code <= 31 || code === 127 ? " " : ch;
  })
    .join("")
    .trim()
    .slice(0, maxLength);
}

export function sanitizeHexColor(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) {
    return trimmed.toLowerCase();
  }
  return undefined;
}

export function sanitizeSafeMediaUrl(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 600) return undefined;
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
  } catch {
    return undefined;
  }
  return undefined;
}

function sanitizeCards(raw: unknown): AdPromoCard[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const cleaned: AdPromoCard[] = [];
  for (const item of raw.slice(0, 5)) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const record = item as Record<string, unknown>;
    const title = sanitizePlainText(record.title, 70);
    const subtitle = sanitizePlainText(record.subtitle, 120);
    if (!title) continue;
    cleaned.push(subtitle ? { title, subtitle } : { title });
  }
  return cleaned.length > 0 ? cleaned : undefined;
}

function sanitizeWheelPrizes(raw: unknown): string[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const cleaned = raw
    .slice(0, 6)
    .map((entry) => sanitizePlainText(entry, 28))
    .filter((entry) => entry.length > 0);
  return cleaned.length >= 2 ? cleaned : undefined;
}

export function normalizeAdCreativeMeta(
  value: unknown,
  animationType: AdAnimationType,
): AdCreativeMeta {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return {};
  }

  const raw = value as Record<string, unknown>;
  const def = AD_FORMAT_MAP[animationType];
  const result: AdCreativeMeta = {};

  // Preserve contextual targeting metadata if provided (used by serve-ads ranking)
  const category = sanitizePlainText(raw.category, 80);
  if (category) result.category = category;

  if (typeof raw.context_keywords === "string") {
    const kw = sanitizePlainText(raw.context_keywords, 240);
    if (kw) result.context_keywords = kw;
  } else if (Array.isArray(raw.context_keywords)) {
    const kws = raw.context_keywords
      .slice(0, 12)
      .map((k) => sanitizePlainText(k, 48))
      .filter(Boolean);
    if (kws.length > 0) result.context_keywords = kws;
  }

  // Common styling/CTA fields
  const accentColor = sanitizeHexColor(raw.accent_color);
  if (accentColor) result.accent_color = accentColor;

  const ctaLabel = sanitizePlainText(raw.cta_label, 40);
  if (ctaLabel) result.cta_label = ctaLabel;

  // Format-specific bounded plain-text creative configuration
  if (def.supportsRevealMessage) {
    const revealMessage = sanitizePlainText(raw.reveal_message, 180);
    if (revealMessage) result.reveal_message = revealMessage;
  }

  if (def.supportsSecondaryImage) {
    const secUrl = sanitizeSafeMediaUrl(raw.secondary_image_url);
    if (secUrl) result.secondary_image_url = secUrl;
  }

  if (def.supportsBeforeAfterLabels) {
    const beforeLabel = sanitizePlainText(raw.before_label, 32);
    const afterLabel = sanitizePlainText(raw.after_label, 32);
    if (beforeLabel) result.before_label = beforeLabel;
    if (afterLabel) result.after_label = afterLabel;
  }

  if (def.supportsCards) {
    const cards = sanitizeCards(raw.cards);
    if (cards) result.cards = cards;
  }

  if (def.supportsWheelPrizes) {
    const prizes = sanitizeWheelPrizes(raw.wheel_prizes);
    if (prizes) result.wheel_prizes = prizes;
  }

  if (def.supportsDragPrompt) {
    const dragPrompt = sanitizePlainText(raw.drag_prompt, 64);
    if (dragPrompt) result.drag_prompt = dragPrompt;
  }

  if (def.supportsExpandedCopy) {
    const expandedHeadline = sanitizePlainText(raw.expanded_headline, 90);
    const expandedBody = sanitizePlainText(raw.expanded_body, 280);
    if (expandedHeadline) result.expanded_headline = expandedHeadline;
    if (expandedBody) result.expanded_body = expandedBody;
  }

  if (def.supportsMiniGame) {
    if (typeof raw.game_goal === "number" && Number.isFinite(raw.game_goal)) {
      const clamped = Math.max(3, Math.min(8, Math.round(raw.game_goal)));
      result.game_goal = clamped;
    }
    const rewardLabel = sanitizePlainText(raw.game_reward_label, 80);
    if (rewardLabel) result.game_reward_label = rewardLabel;
  }

  return result;
}