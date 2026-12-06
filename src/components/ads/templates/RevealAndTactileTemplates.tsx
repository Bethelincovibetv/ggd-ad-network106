import React, { useCallback, useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronLeft, ChevronRight, Gift, MoveHorizontal, Smartphone, Sparkles, X } from "lucide-react";
import {
  RichMediaCtaButton,
  RichMediaTemplateProps,
  SafeCreativeMedia,
  stopParentClick,
  usePrefersReducedMotion,
} from "./shared";

export const SwipeRevealCreative: React.FC<RichMediaTemplateProps> = ({
  ad,
  meta,
  accent,
  ctaLabel,
  onEngagement,
  onCtaClick,
}) => {
  const [sliderPct, setSliderPct] = useState(50);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);
  const engagedSwipeRef = useRef(false);
  const engagedRevealRef = useRef(false);

  const beforeLabel = meta.before_label || "Before";
  const afterLabel = meta.after_label || "After";
  const revealMsg = meta.reveal_message || ad.description || "See the transformation up close";

  const updateFromClientX = useCallback(
    (clientX: number) => {
      const el = trackRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (!rect.width) return;
      const pct = Math.max(4, Math.min(96, Math.round(((clientX - rect.left) / rect.width) * 100)));
      setSliderPct(pct);
      if (!engagedSwipeRef.current) {
        engagedSwipeRef.current = true;
        onEngagement?.("swipe");
      }
      if (pct >= 72 && !engagedRevealRef.current) {
        engagedRevealRef.current = true;
        onEngagement?.("reveal");
      }
    },
    [onEngagement],
  );

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      if (!draggingRef.current) return;
      updateFromClientX(e.clientX);
    };
    const onUp = () => {
      draggingRef.current = false;
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
  }, [updateFromClientX]);

  return (
    <div
      onClick={stopParentClick}
      role="region"
      aria-label={`Before and after comparison banner for ${ad.title}`}
      className="w-full overflow-hidden rounded-xl border border-border bg-card shadow-sm select-none"
    >
      <div
        ref={trackRef}
        onPointerDown={(e) => {
          e.stopPropagation();
          draggingRef.current = true;
          updateFromClientX(e.clientX);
        }}
        className="relative h-52 w-full cursor-ew-resize overflow-hidden bg-slate-900 touch-pan-y sm:h-60"
      >
        {/* Full background ("After" layer) */}
        <div className="absolute inset-0">
          {meta.secondary_image_url ? (
            <SafeCreativeMedia
              src={meta.secondary_image_url}
              alt={`${ad.title} ${afterLabel}`}
              accent={accent}
              className="h-full w-full object-cover"
            />
          ) : (
            <div
              className="flex h-full w-full flex-col items-end justify-center p-5 text-right text-white"
              style={{
                background: `linear-gradient(135deg, #0f172a 15%, ${accent} 95%)`,
              }}
            >
              <span className="text-[11px] font-semibold uppercase tracking-wider text-white/80">
                {afterLabel}
              </span>
              <p className="mt-1 max-w-[75%] text-sm font-bold leading-snug sm:text-base">{revealMsg}</p>
            </div>
          )}
          <span className="pointer-events-none absolute right-2.5 top-2.5 rounded bg-black/65 px-2 py-0.5 text-[11px] font-semibold text-white">
            {afterLabel}
          </span>
        </div>

        {/* Clipped foreground ("Before" layer) */}
        <div
          className="absolute inset-0 overflow-hidden"
          style={{ clipPath: `inset(0 ${100 - sliderPct}% 0 0)` }}
        >
          <SafeCreativeMedia
            src={ad.image_url}
            alt={`${ad.title} ${beforeLabel}`}
            fallbackTitle={ad.title}
            accent="#334155"
            className="h-full w-full object-cover"
          />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-transparent" />
          <span className="pointer-events-none absolute left-2.5 top-2.5 rounded bg-black/65 px-2 py-0.5 text-[11px] font-semibold text-white">
            {beforeLabel}
          </span>
        </div>

        {/* Divider & Handle */}
        <div
          className="pointer-events-none absolute inset-y-0 z-10 w-0.5 bg-white shadow"
          style={{ left: `${sliderPct}%` }}
        >
          <div
            className="absolute left-1/2 top-1/2 flex h-9 w-9 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-white text-white shadow-lg"
            style={{ backgroundColor: accent }}
          >
            <MoveHorizontal className="h-4 w-4" />
          </div>
        </div>
      </div>

      <div className="flex flex-col gap-2.5 border-t border-border bg-card p-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-center justify-between gap-2">
            <h4 className="truncate text-sm font-bold text-foreground">{ad.title}</h4>
            <span className="text-[11px] font-medium text-muted-foreground tabular-nums">{sliderPct}%</span>
          </div>
          <input
            type="range"
            min={4}
            max={96}
            value={sliderPct}
            aria-label="Before and after comparison position"
            onChange={(e) => {
              e.stopPropagation();
              const val = Number(e.target.value);
              setSliderPct(val);
              if (!engagedSwipeRef.current) {
                engagedSwipeRef.current = true;
                onEngagement?.("swipe");
              }
              if (val >= 72 && !engagedRevealRef.current) {
                engagedRevealRef.current = true;
                onEngagement?.("reveal");
              }
            }}
            className="h-1.5 w-full cursor-pointer accent-orange-500"
          />
        </div>
        <RichMediaCtaButton label={ctaLabel} accent={accent} onCtaClick={onCtaClick} className="shrink-0" />
      </div>
    </div>
  );
};

export const DragDropCreative: React.FC<RichMediaTemplateProps> = ({
  ad,
  meta,
  accent,
  ctaLabel,
  onEngagement,
  onCtaClick,
}) => {
  const [unlocked, setUnlocked] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const startRef = useRef<{ x: number; y: number } | null>(null);
  const zoneRef = useRef<HTMLDivElement | null>(null);
  const trackedRef = useRef(false);

  const revealText = meta.reveal_message || ad.description || "Offer unlocked! Tap below to claim.";
  const promptText = meta.drag_prompt || "Drag the reward token into the box (or tap) to unlock";

  const completeUnlock = useCallback(() => {
    setUnlocked(true);
    setDragging(false);
    setOffset({ x: 0, y: 0 });
    if (!trackedRef.current) {
      trackedRef.current = true;
      onEngagement?.("drag_drop");
      onEngagement?.("reveal");
    }
  }, [onEngagement]);

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      if (!dragging || !startRef.current) return;
      const dx = e.clientX - startRef.current.x;
      const dy = e.clientY - startRef.current.y;
      setOffset({ x: dx, y: dy });

      const zone = zoneRef.current?.getBoundingClientRect();
      if (zone && e.clientX >= zone.left && e.clientX <= zone.right && e.clientY >= zone.top && e.clientY <= zone.bottom) {
        completeUnlock();
      }
    };

    const onUp = (e: PointerEvent) => {
      if (!dragging) return;
      const zone = zoneRef.current?.getBoundingClientRect();
      if (zone && e.clientX >= zone.left && e.clientX <= zone.right && e.clientY >= zone.top && e.clientY <= zone.bottom) {
        completeUnlock();
        return;
      }
      setDragging(false);
      setOffset({ x: 0, y: 0 });
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
  }, [dragging, completeUnlock]);

  return (
    <div
      onClick={stopParentClick}
      role="region"
      aria-label={`Drag and drop interactive advert for ${ad.title}`}
      className="relative min-h-[220px] w-full overflow-hidden rounded-xl border border-border bg-gradient-to-br from-slate-900 via-slate-950 to-slate-900 p-4 text-white shadow-md select-none"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-amber-300">{ad.title}</span>
        {!unlocked && <span className="text-[11px] text-slate-300">{promptText}</span>}
      </div>

      {!unlocked ? (
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 sm:items-center">
          <div className="flex items-center justify-center rounded-lg border border-white/10 bg-white/5 p-3">
            <button
              type="button"
              onPointerDown={(e) => {
                e.stopPropagation();
                startRef.current = { x: e.clientX, y: e.clientY };
                setDragging(true);
              }}
              onClick={(e) => {
                e.stopPropagation();
                completeUnlock();
              }}
              style={{
                backgroundColor: accent,
                transform: dragging ? `translate3d(${offset.x}px, ${offset.y}px, 0) scale(1.06)` : "none",
              }}
              className="relative z-20 inline-flex cursor-grab items-center gap-2 rounded-xl px-4 py-3 text-xs font-bold text-white shadow-lg transition-shadow active:cursor-grabbing touch-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
            >
              <Gift className="h-4 w-4" />
              Drag Offer Token
            </button>
          </div>

          <div
            ref={zoneRef}
            onClick={(e) => {
              e.stopPropagation();
              completeUnlock();
            }}
            className={`flex min-h-[96px] cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed p-3 text-center transition-colors ${
              dragging ? "border-amber-300 bg-amber-400/15" : "border-white/30 bg-white/5 hover:bg-white/10"
            }`}
          >
            <Sparkles className="h-5 w-5 text-amber-300" />
            <span className="mt-1 text-xs font-semibold text-white">Drop Zone · Unlock Deal</span>
            <span className="text-[11px] text-slate-300">Drop here or tap to claim</span>
          </div>
        </div>
      ) : (
        <div className="mt-4 flex flex-col items-center justify-center gap-3 rounded-xl border border-emerald-400/40 bg-emerald-500/10 p-4 text-center">
          {ad.image_url && (
            <div className="h-24 w-full max-w-xs overflow-hidden rounded-lg bg-black/30">
              <SafeCreativeMedia src={ad.image_url} alt={ad.title} accent={accent} className="h-full w-full object-contain" />
            </div>
          )}
          <p className="text-sm font-bold text-white">{revealText}</p>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <RichMediaCtaButton label={ctaLabel} accent={accent} onCtaClick={onCtaClick} />
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setUnlocked(false);
              }}
              className="rounded-lg border border-white/25 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-white/10"
            >
              Replay
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export const ShakeRevealCreative: React.FC<RichMediaTemplateProps> = ({
  ad,
  meta,
  accent,
  ctaLabel,
  onEngagement,
  onCtaClick,
}) => {
  const [revealed, setRevealed] = useState(false);
  const [shaking, setShaking] = useState(false);
  const [motionListening, setMotionListening] = useState(false);
  const trackedRef = useRef(false);
  const reducedMotion = usePrefersReducedMotion();

  const revealText = meta.reveal_message || ad.description || "Secret offer unlocked!";

  const triggerReveal = useCallback(() => {
    if (!reducedMotion) {
      setShaking(true);
      setTimeout(() => setShaking(false), 450);
    }
    setRevealed(true);
    if (!trackedRef.current) {
      trackedRef.current = true;
      onEngagement?.("reveal");
    }
  }, [onEngagement, reducedMotion]);

  useEffect(() => {
    if (!motionListening || typeof window === "undefined") return;
    let lastCheck = 0;
    const onMotion = (event: DeviceMotionEvent) => {
      const now = Date.now();
      if (now - lastCheck < 180) return;
      lastCheck = now;
      const acc = event.accelerationIncludingGravity || event.acceleration;
      if (!acc) return;
      const magnitude = Math.hypot(acc.x || 0, acc.y || 0, acc.z || 0);
      if (magnitude > 21) {
        triggerReveal();
        setMotionListening(false);
      }
    };
    window.addEventListener("devicemotion", onMotion);
    return () => window.removeEventListener("devicemotion", onMotion);
  }, [motionListening, triggerReveal]);

  const handleShakeButtonClick = async (e: React.MouseEvent) => {
    e.stopPropagation();
    const dme = typeof DeviceMotionEvent !== "undefined" ? (DeviceMotionEvent as unknown as { requestPermission?: () => Promise<string> }) : null;
    if (dme && typeof dme.requestPermission === "function" && !motionListening) {
      try {
        const res = await dme.requestPermission();
        if (res === "granted") {
          setMotionListening(true);
        }
      } catch {
        // Fallback immediately to tap-based reveal below
      }
    }
    triggerReveal();
  };

  return (
    <div
      onClick={stopParentClick}
      role="region"
      aria-label={`Shake to reveal advert for ${ad.title}`}
      className={`relative min-h-[220px] w-full overflow-hidden rounded-xl border border-border bg-slate-950 p-4 text-white shadow-md ${
        shaking ? "ggd-shake-box" : ""
      }`}
    >
      {!revealed ? (
        <div className="flex min-h-[190px] flex-col items-center justify-center gap-3 text-center">
          <div
            className="flex h-12 w-12 items-center justify-center rounded-2xl text-white shadow-lg"
            style={{ backgroundColor: accent }}
          >
            <Smartphone className="h-6 w-6" />
          </div>
          <div className="max-w-sm space-y-1">
            <h4 className="text-sm font-bold text-white sm:text-base">{ad.title}</h4>
            <p className="text-xs text-slate-300">
              Shake your phone or tap below to unlock this sponsor&apos;s offer.
            </p>
          </div>
          <button
            type="button"
            onClick={handleShakeButtonClick}
            style={{ backgroundColor: accent }}
            className="inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-xs font-bold text-white shadow hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            <Sparkles className="h-4 w-4" />
            Shake / Tap to Reveal
          </button>
        </div>
      ) : (
        <div className="flex min-h-[190px] flex-col items-center justify-center gap-3 text-center">
          {ad.image_url && (
            <div className="h-24 w-full max-w-xs overflow-hidden rounded-lg bg-black/30">
              <SafeCreativeMedia src={ad.image_url} alt={ad.title} accent={accent} className="h-full w-full object-contain" />
            </div>
          )}
          <div className="rounded-lg border border-amber-400/40 bg-amber-500/15 px-4 py-2.5">
            <p className="text-xs font-semibold text-amber-200">{ad.title}</p>
            <p className="mt-0.5 text-sm font-bold text-white">{revealText}</p>
          </div>
          <RichMediaCtaButton label={ctaLabel} accent={accent} onCtaClick={onCtaClick} />
        </div>
      )}
    </div>
  );
};

export const ExpandableBannerCreative: React.FC<RichMediaTemplateProps> = ({
  ad,
  meta,
  accent,
  ctaLabel,
  onEngagement,
  onCtaClick,
}) => {
  const [expanded, setExpanded] = useState(false);

  const toggleExpand = (nextState: boolean, e: React.SyntheticEvent) => {
    e.stopPropagation();
    setExpanded(nextState);
    onEngagement?.(nextState ? "expand" : "collapse");
  };

  const expandedTitle = meta.expanded_headline || ad.title;
  const expandedBody = meta.expanded_body || ad.description || "Explore the full offer details below.";
  const previewImage = meta.secondary_image_url || ad.image_url;

  return (
    <div
      onClick={stopParentClick}
      role="region"
      aria-label={`Expandable banner for ${ad.title}`}
      className="w-full overflow-hidden rounded-xl border border-border bg-card shadow-sm transition-all"
    >
      {/* Compact Header Bar */}
      <div className="flex items-center justify-between gap-3 bg-muted/30 p-3">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <div className="h-12 w-12 shrink-0 overflow-hidden rounded-lg border border-border bg-muted">
            <SafeCreativeMedia
              src={ad.image_url}
              alt={ad.title}
              fallbackTitle={ad.title}
              accent={accent}
              className="h-full w-full object-cover"
            />
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-bold text-foreground">{ad.title}</p>
            {ad.description && !expanded && (
              <p className="truncate text-xs text-muted-foreground">{ad.description}</p>
            )}
          </div>
        </div>

        <button
          type="button"
          aria-expanded={expanded}
          aria-label={expanded ? `Collapse ${ad.title}` : `Expand ${ad.title}`}
          onClick={(e) => toggleExpand(!expanded, e)}
          style={expanded ? undefined : { backgroundColor: accent }}
          className={`inline-flex shrink-0 items-center gap-1 rounded-lg px-3 py-2 text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 ${
            expanded
              ? "border border-border bg-background text-foreground hover:bg-muted"
              : "text-white shadow-xs hover:brightness-110"
          }`}
        >
          {expanded ? (
            <>
              <X className="h-3.5 w-3.5" />
              Close
            </>
          ) : (
            <>
              Expand
              <ChevronDown className="h-3.5 w-3.5" />
            </>
          )}
        </button>
      </div>

      {/* Expanded Rich Showcase Panel */}
      {expanded && (
        <div className="border-t border-border bg-card p-4 space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Featured Promotion
              </span>
              <h4 className="mt-0.5 text-base font-bold text-foreground">{expandedTitle}</h4>
            </div>
            <button
              type="button"
              aria-label="Close expanded offer"
              onClick={(e) => toggleExpand(false, e)}
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {previewImage && (
            <div className="max-h-56 w-full overflow-hidden rounded-lg border border-border bg-muted/40">
              <SafeCreativeMedia
                src={previewImage}
                alt={expandedTitle}
                accent={accent}
                className="max-h-56 w-full object-contain"
              />
            </div>
          )}

          <p className="text-xs leading-relaxed text-muted-foreground sm:text-sm">{expandedBody}</p>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <RichMediaCtaButton label={ctaLabel} accent={accent} onCtaClick={onCtaClick} />
            <button
              type="button"
              onClick={(e) => toggleExpand(false, e)}
              className="rounded-lg border border-border px-3 py-2 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              Collapse Banner
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
