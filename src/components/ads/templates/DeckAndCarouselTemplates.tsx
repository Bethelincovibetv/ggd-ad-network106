import React, { useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, RotateCw } from "lucide-react";
import { AdPromoCard } from "@/lib/adAnimation";
import {
  RichMediaCtaButton,
  RichMediaTemplateProps,
  SafeCreativeMedia,
  stopParentClick,
  usePrefersReducedMotion,
} from "./shared";

function deriveDeckSlides(ad: RichMediaTemplateProps["ad"], meta: RichMediaTemplateProps["meta"]): Array<AdPromoCard & { img?: string | null }> {
  const customCards = meta.cards || [];
  if (customCards.length >= 2) {
    return customCards.map((c, idx) => ({
      title: c.title,
      subtitle: c.subtitle,
      img: idx % 2 === 0 ? ad.image_url : meta.secondary_image_url || ad.image_url,
    }));
  }

  return [
    {
      title: ad.title,
      subtitle: ad.description || "Swipe to explore highlighted benefits",
      img: ad.image_url,
    },
    {
      title: meta.reveal_message || "Exclusive Value Included",
      subtitle: "Verified sponsor offer · Limited availability",
      img: meta.secondary_image_url || ad.image_url,
    },
    {
      title: meta.cta_label ? `${meta.cta_label} Today` : "Tap to Claim Offer",
      subtitle: ad.description || "Instant redirect to official sponsor page",
      img: ad.image_url,
    },
  ];
}

export const SwipeDeckCreative: React.FC<RichMediaTemplateProps> = ({
  ad,
  meta,
  accent,
  ctaLabel,
  onEngagement,
  onCtaClick,
}) => {
  const slides = useMemo(() => deriveDeckSlides(ad, meta), [ad, meta]);
  const [index, setIndex] = useState(0);
  const [dragX, setDragX] = useState(0);
  const startXRef = useRef<number | null>(null);
  const swipedRef = useRef(false);

  const goStep = (delta: number) => {
    setIndex((prev) => (prev + delta + slides.length) % slides.length);
    setDragX(0);
    if (!swipedRef.current) {
      swipedRef.current = true;
      onEngagement?.("swipe");
    }
  };

  const activeSlide = slides[index % slides.length];
  const nextSlide = slides[(index + 1) % slides.length];

  return (
    <div
      onClick={stopParentClick}
      role="region"
      aria-label={`Swipeable card deck for ${ad.title}`}
      className="w-full overflow-hidden rounded-xl border border-border bg-muted/25 p-3 sm:p-4 select-none"
    >
      <div className="relative mx-auto h-56 max-w-md touch-pan-y">
        {/* Stacked card behind */}
        <div
          aria-hidden="true"
          className="absolute inset-x-3 top-3 bottom-0 rounded-xl border border-border/70 bg-card/85 opacity-80 shadow-sm scale-[0.96]"
        >
          <div className="p-3">
            <p className="truncate text-xs font-semibold text-muted-foreground">{nextSlide.title}</p>
          </div>
        </div>

        {/* Active swipeable front card */}
        <div
          onPointerDown={(e) => {
            e.stopPropagation();
            startXRef.current = e.clientX;
          }}
          onPointerMove={(e) => {
            if (startXRef.current === null) return;
            setDragX(Math.max(-110, Math.min(110, e.clientX - startXRef.current)));
          }}
          onPointerUp={() => {
            if (Math.abs(dragX) > 42) {
              goStep(dragX < 0 ? 1 : -1);
            } else {
              setDragX(0);
            }
            startXRef.current = null;
          }}
          onPointerCancel={() => {
            setDragX(0);
            startXRef.current = null;
          }}
          style={{
            transform: `translateX(${dragX}px) rotate(${(dragX * 0.04).toFixed(2)}deg)`,
          }}
          className="relative z-10 flex h-full flex-col justify-between overflow-hidden rounded-xl border border-border bg-card shadow-md transition-transform duration-150 cursor-grab active:cursor-grabbing"
        >
          <div className="relative h-32 w-full bg-slate-900">
            <SafeCreativeMedia
              src={activeSlide.img}
              alt={activeSlide.title}
              fallbackTitle={activeSlide.title}
              accent={accent}
              className="h-full w-full object-cover"
            />
            <span className="absolute left-2.5 top-2 rounded bg-black/65 px-2 py-0.5 text-[11px] font-semibold text-white tabular-nums">
              {index + 1} / {slides.length}
            </span>
          </div>

          <div className="flex flex-1 items-center justify-between gap-2.5 p-3">
            <div className="min-w-0 flex-1">
              <h4 className="truncate text-sm font-bold text-foreground">{activeSlide.title}</h4>
              {activeSlide.subtitle && (
                <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{activeSlide.subtitle}</p>
              )}
            </div>
            <RichMediaCtaButton label={ctaLabel} accent={accent} onCtaClick={onCtaClick} className="shrink-0" />
          </div>
        </div>
      </div>

      {/* Controls & dots */}
      <div className="mt-3 flex items-center justify-between gap-2">
        <button
          type="button"
          aria-label="Previous card"
          onClick={(e) => {
            e.stopPropagation();
            goStep(-1);
          }}
          className="inline-flex h-8 items-center gap-1 rounded-lg border border-border bg-card px-2.5 text-xs font-medium text-foreground hover:bg-muted"
        >
          <ChevronLeft className="h-3.5 w-3.5" /> Prev
        </button>

        <div className="flex items-center gap-1.5">
          {slides.map((_, idx) => (
            <button
              key={idx}
              type="button"
              aria-label={`Card ${idx + 1}`}
              onClick={(e) => {
                e.stopPropagation();
                setIndex(idx);
                if (!swipedRef.current) {
                  swipedRef.current = true;
                  onEngagement?.("swipe");
                }
              }}
              style={idx === index ? { backgroundColor: accent } : undefined}
              className={`h-2 rounded-full transition-all ${
                idx === index ? "w-5" : "w-2 bg-muted-foreground/35"
              }`}
            />
          ))}
        </div>

        <button
          type="button"
          aria-label="Next card"
          onClick={(e) => {
            e.stopPropagation();
            goStep(1);
          }}
          className="inline-flex h-8 items-center gap-1 rounded-lg border border-border bg-card px-2.5 text-xs font-medium text-foreground hover:bg-muted"
        >
          Next <ChevronRight className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
};

export const Carousel3DCreative: React.FC<RichMediaTemplateProps> = ({
  ad,
  meta,
  accent,
  ctaLabel,
  onEngagement,
  onCtaClick,
}) => {
  const slides = useMemo(() => deriveDeckSlides(ad, meta), [ad, meta]);
  const [activeIdx, setActiveIdx] = useState(0);
  const engagedRef = useRef(false);
  const dragStartRef = useRef<number | null>(null);
  const reducedMotion = usePrefersReducedMotion();

  const spinTo = (delta: number) => {
    setActiveIdx((prev) => prev + delta);
    if (!engagedRef.current) {
      engagedRef.current = true;
      onEngagement?.("carousel_spin");
    }
  };

  const count = slides.length;
  const angleStep = 360 / count;
  const normalizedIdx = ((activeIdx % count) + count) % count;
  const radius = 155;

  return (
    <div
      onClick={stopParentClick}
      role="region"
      aria-label={`3D Carousel advert for ${ad.title}`}
      className="w-full overflow-hidden rounded-xl border border-border bg-slate-950 p-3 text-white sm:p-4 select-none"
    >
      <div
        onPointerDown={(e) => {
          e.stopPropagation();
          dragStartRef.current = e.clientX;
        }}
        onPointerUp={(e) => {
          if (dragStartRef.current !== null) {
            const dx = e.clientX - dragStartRef.current;
            if (Math.abs(dx) > 25) spinTo(dx < 0 ? 1 : -1);
          }
          dragStartRef.current = null;
        }}
        className="relative mx-auto flex h-48 w-full items-center justify-center overflow-hidden touch-pan-y cursor-grab active:cursor-grabbing"
        style={{ perspective: "950px" }}
      >
        <div
          className="relative h-40 w-56 transition-transform duration-500 ease-out"
          style={{
            transformStyle: "preserve-3d",
            transform: reducedMotion
              ? "none"
              : `translateZ(-${radius}px) rotateY(${-activeIdx * angleStep}deg)`,
          }}
        >
          {slides.map((slide, idx) => {
            const isFront = idx === normalizedIdx;
            if (reducedMotion && !isFront) return null;
            return (
              <div
                key={idx}
                style={
                  reducedMotion
                    ? undefined
                    : {
                        transform: `rotateY(${idx * angleStep}deg) translateZ(${radius}px)`,
                      }
                }
                className={`absolute inset-0 flex flex-col overflow-hidden rounded-xl border bg-slate-900 shadow-lg ${
                  isFront ? "border-amber-400/70" : "border-white/15 opacity-75"
                }`}
              >
                <div className="h-24 w-full bg-black/40">
                  <SafeCreativeMedia
                    src={slide.img}
                    alt={slide.title}
                    fallbackTitle={slide.title}
                    accent={accent}
                    className="h-full w-full object-cover"
                  />
                </div>
                <div className="flex flex-1 flex-col justify-center p-2.5 text-center">
                  <p className="truncate text-xs font-bold text-white">{slide.title}</p>
                  {slide.subtitle && (
                    <p className="mt-0.5 truncate text-[11px] text-slate-300">{slide.subtitle}</p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-2.5">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            aria-label="Spin carousel left"
            onClick={(e) => {
              e.stopPropagation();
              spinTo(-1);
            }}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/20 bg-white/10 text-white hover:bg-white/20"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            aria-label="Spin carousel right"
            onClick={(e) => {
              e.stopPropagation();
              spinTo(1);
            }}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/20 bg-white/10 text-white hover:bg-white/20"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
          <span className="ml-1 inline-flex items-center gap-1 text-[11px] text-slate-300 tabular-nums">
            <RotateCw className="h-3 w-3" /> {normalizedIdx + 1}/{count}
          </span>
        </div>

        <RichMediaCtaButton label={ctaLabel} accent={accent} onCtaClick={onCtaClick} />
      </div>
    </div>
  );
};
