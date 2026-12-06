import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  ArrowLeftRight,
  Box,
  ChevronDown,
  GalleryHorizontalEnd,
  Gamepad2,
  Gift,
  Hand,
  Image as ImageIcon,
  Layers,
  Loader2,
  Monitor,
  MousePointerClick,
  RotateCw,
  Smartphone,
  Sparkles,
  Upload,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import {
  AD_ANIMATION_TYPES,
  AD_FORMAT_CATALOG,
  AD_FORMAT_MAP,
  AdAnimationType,
  AdCreativeMeta,
  AdFormatCategory,
  AdPromoCard,
  DEFAULT_ENABLED_AD_FORMATS,
  normalizeAdAnimationType,
  resolveSafeAdAnimationType,
} from "@/lib/adAnimation";
import AnimatedBannerCreative from "@/components/AnimatedBannerCreative";

const FORMAT_ICONS: Record<AdAnimationType, React.ComponentType<{ className?: string }>> = {
  none: ImageIcon,
  pulse_glow: Activity,
  cube_3d: Box,
  scratch_reveal: Gift,
  glitter_ad: Sparkles,
  swipe_deck: GalleryHorizontalEnd,
  drag_drop: Hand,
  shake_reveal: Smartphone,
  swipe_reveal: ArrowLeftRight,
  spin_wheel: RotateCw,
  tap_pop: MousePointerClick,
  parallax_3d: Layers,
  carousel_3d: RotateCw,
  mini_game: Gamepad2,
  expandable_banner: ChevronDown,
};

const ACCENT_PRESETS = [
  { label: "Sunset Orange", hex: "#ea580c" },
  { label: "Cobalt Blue", hex: "#0284c7" },
  { label: "Emerald", hex: "#059669" },
  { label: "Crimson", hex: "#be123c" },
  { label: "Obsidian", hex: "#0f172a" },
];

const CATEGORIES: Array<"All" | AdFormatCategory> = [
  "All",
  "Display",
  "Reveal & Tactile",
  "Gamified",
  "3D & Motion",
];

export interface RichMediaFormatConfiguratorProps {
  animationType: AdAnimationType;
  creativeMeta: AdCreativeMeta;
  previewAd: {
    id?: string;
    title: string;
    description?: string | null;
    image_url?: string | null;
  };
  onChangeAnimationType: (nextType: AdAnimationType) => void;
  onChangeCreativeMeta: (nextMeta: AdCreativeMeta) => void;
  onUploadSecondaryImage?: (file: File) => Promise<string | null>;
  uploadingSecondaryImage?: boolean;
  compact?: boolean;
  enabledFormats?: readonly AdAnimationType[];
  showDisabledFormats?: boolean;
}

const FormatMiniVisual: React.FC<{ id: AdAnimationType; active: boolean }> = ({ id, active }) => {
  const Icon = FORMAT_ICONS[id] || ImageIcon;
  return (
    <div
      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border transition-colors ${
        active
          ? "border-orange-500/40 bg-orange-500/15 text-orange-600 dark:text-orange-400"
          : "border-border bg-muted/60 text-muted-foreground"
      }`}
    >
      <Icon className="h-4 w-4" />
    </div>
  );
};

export const RichMediaFormatConfigurator: React.FC<RichMediaFormatConfiguratorProps> = ({
  animationType,
  creativeMeta,
  previewAd,
  onChangeAnimationType,
  onChangeCreativeMeta,
  onUploadSecondaryImage,
  uploadingSecondaryImage = false,
  compact = false,
  enabledFormats,
  showDisabledFormats = false,
}) => {
  const rawSelected = normalizeAdAnimationType(animationType);
  const [categoryFilter, setCategoryFilter] = useState<"All" | AdFormatCategory>("All");
  const [previewViewport, setPreviewViewport] = useState<"desktop" | "mobile">("desktop");

  const allowedKey = useMemo(() => {
    if (!enabledFormats) return "__all__";
    const valid = AD_ANIMATION_TYPES.filter((id) => enabledFormats.includes(id));
    const effective = valid.length > 0 ? valid : [...DEFAULT_ENABLED_AD_FORMATS];
    return effective.join(",");
  }, [enabledFormats]);

  const allowedList = useMemo<readonly AdAnimationType[] | null>(() => {
    if (allowedKey === "__all__") return null;
    return allowedKey.split(",").filter(Boolean) as AdAnimationType[];
  }, [allowedKey]);

  const allowedSet = useMemo(() => {
    return allowedList ? new Set<AdAnimationType>(allowedList) : null;
  }, [allowedList]);

  const onChangeTypeRef = useRef(onChangeAnimationType);
  onChangeTypeRef.current = onChangeAnimationType;

  useEffect(() => {
    if (!allowedList || !allowedSet) return;
    if (!allowedSet.has(rawSelected)) {
      const safeFallback = resolveSafeAdAnimationType(rawSelected, allowedList);
      if (safeFallback !== rawSelected) {
        onChangeTypeRef.current(safeFallback);
      }
    }
  }, [allowedList, allowedSet, rawSelected]);

  const selected =
    allowedList && allowedSet && !allowedSet.has(rawSelected)
      ? resolveSafeAdAnimationType(rawSelected, allowedList)
      : rawSelected;
  const selectedDef = AD_FORMAT_MAP[selected];

  const availableCatalog = useMemo(() => {
    if (!allowedSet) return AD_FORMAT_CATALOG;
    if (showDisabledFormats) return AD_FORMAT_CATALOG;
    return AD_FORMAT_CATALOG.filter((item) => item.enabled && allowedSet.has(item.id));
  }, [allowedSet, showDisabledFormats]);

  const visibleCategories = useMemo(
    () =>
      CATEGORIES.filter(
        (cat) => cat === "All" || availableCatalog.some((item) => item.category === cat),
      ),
    [availableCatalog],
  );

  useEffect(() => {
    if (categoryFilter !== "All" && !visibleCategories.includes(categoryFilter)) {
      setCategoryFilter("All");
    }
  }, [categoryFilter, visibleCategories]);

  const filteredCatalog = useMemo(() => {
    if (categoryFilter === "All") return availableCatalog;
    return availableCatalog.filter((item) => item.category === categoryFilter);
  }, [availableCatalog, categoryFilter]);

  const updateMetaField = <K extends keyof AdCreativeMeta>(key: K, value: AdCreativeMeta[K]) => {
    onChangeCreativeMeta({
      ...creativeMeta,
      [key]: value,
    });
  };

  const currentCards: AdPromoCard[] = creativeMeta.cards && creativeMeta.cards.length > 0
    ? creativeMeta.cards
    : [
        { title: previewAd.title || "Featured Offer", subtitle: "Headline highlight" },
        { title: "Limited Time Savings", subtitle: "Exclusive online offer" },
      ];

  const currentWheelPrizes =
    creativeMeta.wheel_prizes && creativeMeta.wheel_prizes.length >= 2
      ? creativeMeta.wheel_prizes
      : ["15% Off", "Free Delivery", "Bonus Gift", "VIP Deal"];

  const accent = creativeMeta.accent_color || "#ea580c";

  return (
    <div className="space-y-3.5 rounded-xl border border-border/80 bg-muted/15 p-3.5" data-testid="rich-media-configurator">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <Label className="text-xs font-bold text-foreground">Creative Format &amp; Rich Media</Label>
          <p className="text-[11px] text-muted-foreground mt-0.5">
            {allowedSet
              ? `Select from ${availableCatalog.length} active HTML5 format${availableCatalog.length === 1 ? "" : "s"}.`
              : `Select from ${availableCatalog.length} interactive HTML5 formats. Static is the default.`}
          </p>
        </div>

        {/* Category Filter Tabs */}
        {visibleCategories.length > 2 && (
          <div className="flex items-center gap-1 overflow-x-auto rounded-lg bg-muted/70 p-1">
            {visibleCategories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`whitespace-nowrap shrink-0 rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${
                  categoryFilter === cat
                    ? "bg-background text-foreground shadow-xs font-semibold"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Visual Format Grid */}
      <div className={`grid gap-2 ${compact ? "grid-cols-1 sm:grid-cols-2" : "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3"}`}>
        {filteredCatalog.map((format) => {
          const isActive = selected === format.id;
          const isAllowed = !allowedSet || allowedSet.has(format.id);
          const isDisabled = !format.enabled || !isAllowed;
          return (
            <button
              key={format.id}
              type="button"
              disabled={isDisabled}
              aria-pressed={isActive}
              onClick={() => {
                if (!isDisabled) onChangeAnimationType(format.id);
              }}
              className={`flex items-start gap-2.5 rounded-xl border p-2.5 text-left transition-colors ${
                isDisabled
                  ? "border-border/50 bg-muted/40 opacity-60 cursor-not-allowed"
                  : isActive
                  ? "border-orange-500 bg-orange-500/10 ring-1 ring-orange-500/30"
                  : "border-border bg-background/85 hover:bg-muted/60"
              }`}
            >
              <FormatMiniVisual id={format.id} active={isActive} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-1.5">
                  <span className="truncate text-xs font-semibold text-foreground">{format.shortLabel}</span>
                  <span className="shrink-0 text-[10px] font-medium text-muted-foreground">
                    {!isAllowed ? "Inactive" : format.supported ? "Ready" : "Unavailable"}
                  </span>
                </div>
                <p className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-muted-foreground">
                  {format.description}
                </p>
              </div>
            </button>
          );
        })}
      </div>

      {/* Format Customization Controls */}
      <div className="space-y-3 rounded-xl border border-border/70 bg-background/80 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 pb-2">
          <div>
            <p className="text-xs font-bold text-foreground">{selectedDef.label}</p>
            <p className="text-[11px] text-muted-foreground">{selectedDef.interactionHint}</p>
          </div>
          <span className="text-[11px] font-medium text-muted-foreground">{selectedDef.category}</span>
        </div>

        {/* Common Brand Accent & CTA Controls */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="rm-cta-label" className="text-xs font-semibold">CTA Button Text (optional)</Label>
            <Input
              id="rm-cta-label"
              maxLength={40}
              placeholder="e.g. Claim Offer"
              value={creativeMeta.cta_label || ""}
              onChange={(e) => updateMetaField("cta_label", e.target.value)}
              className="h-9 text-xs"
            />
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs font-semibold">Brand Accent Color</Label>
            <div className="flex items-center gap-1.5 flex-wrap">
              {ACCENT_PRESETS.map((preset) => {
                const chosen = accent.toLowerCase() === preset.hex;
                return (
                  <button
                    key={preset.hex}
                    type="button"
                    aria-label={preset.label}
                    onClick={() => updateMetaField("accent_color", preset.hex)}
                    style={{ backgroundColor: preset.hex }}
                    className={`h-7 w-7 rounded-lg border-2 transition-transform ${
                      chosen ? "scale-110 border-foreground ring-2 ring-orange-500/40" : "border-white/70"
                    }`}
                  />
                );
              })}
              <Input
                aria-label="Custom hex color"
                maxLength={7}
                value={creativeMeta.accent_color || ""}
                onChange={(e) => updateMetaField("accent_color", e.target.value)}
                placeholder="#ea580c"
                className="h-8 w-24 text-xs font-mono"
              />
            </div>
          </div>
        </div>

        {selectedDef.supportsRevealMessage && (
          <div className="space-y-1.5">
            <Label htmlFor="rm-reveal-message" className="text-xs font-semibold">
              Unlocked Offer / Reveal Message
            </Label>
            <Input
              id="rm-reveal-message"
              maxLength={180}
              placeholder="e.g. Use code GGD30 for 30% off today!"
              value={creativeMeta.reveal_message || ""}
              onChange={(e) => updateMetaField("reveal_message", e.target.value)}
              className="h-9 text-xs"
            />
          </div>
        )}

        {selectedDef.supportsDragPrompt && (
          <div className="space-y-1.5">
            <Label htmlFor="rm-drag-prompt" className="text-xs font-semibold">
              Drag Prompt Instruction
            </Label>
            <Input
              id="rm-drag-prompt"
              maxLength={64}
              placeholder="e.g. Drag reward token into the box to unlock"
              value={creativeMeta.drag_prompt || ""}
              onChange={(e) => updateMetaField("drag_prompt", e.target.value)}
              className="h-9 text-xs"
            />
          </div>
        )}

        {selectedDef.supportsSecondaryImage && (
          <div className="space-y-1.5">
            <Label htmlFor="rm-secondary-image" className="text-xs font-semibold">
              Secondary / After Image URL (optional)
            </Label>
            <div className="flex gap-2">
              <Input
                id="rm-secondary-image"
                maxLength={500}
                placeholder="https://... (optional second card or after visual)"
                value={creativeMeta.secondary_image_url || ""}
                onChange={(e) => updateMetaField("secondary_image_url", e.target.value)}
                className="h-9 flex-1 text-xs"
              />
              {onUploadSecondaryImage && (
                <>
                  <input
                    type="file"
                    id="rm-secondary-upload-input"
                    accept="image/*"
                    className="hidden"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      const url = await onUploadSecondaryImage(file);
                      if (url) updateMetaField("secondary_image_url", url);
                    }}
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={uploadingSecondaryImage}
                    onClick={() => document.getElementById("rm-secondary-upload-input")?.click()}
                    className="h-9 shrink-0 text-xs"
                  >
                    {uploadingSecondaryImage ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Upload className="h-3.5 w-3.5 mr-1" />
                    )}
                    Upload
                  </Button>
                </>
              )}
            </div>
          </div>
        )}

        {selectedDef.supportsBeforeAfterLabels && (
          <div className="grid grid-cols-2 gap-2.5">
            <div className="space-y-1">
              <Label htmlFor="rm-before-label" className="text-xs font-semibold">Left Label</Label>
              <Input
                id="rm-before-label"
                maxLength={32}
                placeholder="Before"
                value={creativeMeta.before_label || ""}
                onChange={(e) => updateMetaField("before_label", e.target.value)}
                className="h-9 text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="rm-after-label" className="text-xs font-semibold">Right Label</Label>
              <Input
                id="rm-after-label"
                maxLength={32}
                placeholder="After"
                value={creativeMeta.after_label || ""}
                onChange={(e) => updateMetaField("after_label", e.target.value)}
                className="h-9 text-xs"
              />
            </div>
          </div>
        )}

        {selectedDef.supportsCards && (
          <div className="space-y-2">
            <Label className="text-xs font-semibold">Showcase Cards (up to 4)</Label>
            <div className="space-y-2">
              {currentCards.slice(0, 4).map((card, idx) => (
                <div key={idx} className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <Input
                    maxLength={70}
                    placeholder={`Card ${idx + 1} headline`}
                    value={card.title}
                    onChange={(e) => {
                      const next = [...currentCards];
                      next[idx] = { ...next[idx], title: e.target.value };
                      updateMetaField("cards", next);
                    }}
                    className="h-8 text-xs"
                  />
                  <Input
                    maxLength={120}
                    placeholder={`Card ${idx + 1} subtitle`}
                    value={card.subtitle || ""}
                    onChange={(e) => {
                      const next = [...currentCards];
                      next[idx] = { ...next[idx], subtitle: e.target.value };
                      updateMetaField("cards", next);
                    }}
                    className="h-8 text-xs"
                  />
                </div>
              ))}
              {currentCards.length < 4 && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    updateMetaField("cards", [
                      ...currentCards,
                      { title: `Benefit ${currentCards.length + 1}`, subtitle: "Key feature detail" },
                    ])
                  }
                  className="h-7 text-xs"
                >
                  Add Card
                </Button>
              )}
            </div>
          </div>
        )}

        {selectedDef.supportsWheelPrizes && (
          <div className="space-y-1.5">
            <Label htmlFor="rm-wheel-prizes" className="text-xs font-semibold">
              Wheel Prize Segments (comma-separated, 2–6 slices)
            </Label>
            <Input
              id="rm-wheel-prizes"
              value={currentWheelPrizes.join(", ")}
              onChange={(e) => {
                const parsed = e.target.value
                  .split(",")
                  .map((s) => s.trim().slice(0, 28))
                  .filter(Boolean)
                  .slice(0, 6);
                updateMetaField("wheel_prizes", parsed);
              }}
              placeholder="15% Off, Free Delivery, Bonus Gift, VIP Deal"
              className="h-9 text-xs"
            />
          </div>
        )}

        {selectedDef.supportsExpandedCopy && (
          <div className="space-y-2">
            <div className="space-y-1">
              <Label htmlFor="rm-exp-headline" className="text-xs font-semibold">Expanded Headline</Label>
              <Input
                id="rm-exp-headline"
                maxLength={90}
                placeholder="Headline revealed when user expands the banner"
                value={creativeMeta.expanded_headline || ""}
                onChange={(e) => updateMetaField("expanded_headline", e.target.value)}
                className="h-9 text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="rm-exp-body" className="text-xs font-semibold">Expanded Offer Copy</Label>
              <Textarea
                id="rm-exp-body"
                maxLength={280}
                rows={2}
                placeholder="Full promotion details shown in expanded state..."
                value={creativeMeta.expanded_body || ""}
                onChange={(e) => updateMetaField("expanded_body", e.target.value)}
                className="text-xs"
              />
            </div>
          </div>
        )}

        {selectedDef.supportsMiniGame && (
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="rm-game-goal" className="text-xs font-semibold">Tokens to Win (3–8)</Label>
              <Input
                id="rm-game-goal"
                type="number"
                min={3}
                max={8}
                value={creativeMeta.game_goal || 5}
                onChange={(e) => {
                  const n = Math.max(3, Math.min(8, parseInt(e.target.value, 10) || 5));
                  updateMetaField("game_goal", n);
                }}
                className="h-9 text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="rm-game-reward" className="text-xs font-semibold">Win Message</Label>
              <Input
                id="rm-game-reward"
                maxLength={80}
                placeholder="e.g. You won 25% off at checkout!"
                value={creativeMeta.game_reward_label || ""}
                onChange={(e) => updateMetaField("game_reward_label", e.target.value)}
                className="h-9 text-xs"
              />
            </div>
          </div>
        )}
      </div>

      {/* Live Preview with Desktop / Mobile Switch */}
      <div className="rounded-xl border border-border/80 bg-muted/30 p-3 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <Sparkles className="h-3.5 w-3.5 text-orange-500" />
            <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
              Live Interactive Preview · {selectedDef.shortLabel}
            </span>
          </div>

          <div className="flex items-center gap-1 rounded-lg bg-background p-0.5 border border-border">
            <button
              type="button"
              onClick={() => setPreviewViewport("desktop")}
              aria-pressed={previewViewport === "desktop"}
              className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
                previewViewport === "desktop"
                  ? "bg-muted text-foreground font-semibold"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Monitor className="h-3 w-3" /> Desktop
            </button>
            <button
              type="button"
              onClick={() => setPreviewViewport("mobile")}
              aria-pressed={previewViewport === "mobile"}
              className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
                previewViewport === "mobile"
                  ? "bg-muted text-foreground font-semibold"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Smartphone className="h-3 w-3" /> Mobile
            </button>
          </div>
        </div>

        <div
          className={`overflow-hidden rounded-lg border border-border/60 bg-background/60 p-2 transition-all ${
            previewViewport === "mobile" ? "mx-auto max-w-[360px]" : "w-full"
          }`}
        >
          <AnimatedBannerCreative
            key={`${selected}-${previewAd.title}-${previewAd.image_url ?? ""}-${JSON.stringify(creativeMeta)}`}
            ad={{
              id: previewAd.id,
              title: previewAd.title || "Your Campaign Headline",
              description: previewAd.description || "Previewing your interactive advert creative...",
              image_url: previewAd.image_url || null,
              animation_type: selected,
              creative_meta: creativeMeta,
            }}
          />
        </div>
      </div>
    </div>
  );
};

export default RichMediaFormatConfigurator;
