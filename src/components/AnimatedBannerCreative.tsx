import React, { useRef, useState } from "react";
import { ArrowRight, Megaphone, Sparkles } from "lucide-react";
import {
  AdAnimationEngagement,
  normalizeAdAnimationType,
  normalizeAdCreativeMeta,
} from "@/lib/adAnimation";

export interface AnimatedBannerAd {
  title: string;
  description?: string | null;
  image_url?: string | null;
  animation_type?: string | null;
  creative_meta?: unknown;
}

interface AnimatedBannerCreativeProps {
  ad: AnimatedBannerAd;
  onEngagement?: (event: AdAnimationEngagement) => void;
}

const AnimatedBannerCreative: React.FC<AnimatedBannerCreativeProps> = ({ ad, onEngagement }) => {
  const animationType = normalizeAdAnimationType(ad.animation_type);
  const creativeMeta = normalizeAdCreativeMeta(ad.creative_meta, animationType);
  const [revealed, setRevealed] = useState(false);
  const revealTracked = useRef(false);
  const revealMessage = creativeMeta.reveal_message || ad.description || ad.title;

  const image = ad.image_url ? (
    <img
      loading="lazy"
      src={ad.image_url}
      alt={ad.title || "Sponsored advert"}
      className="mx-auto block h-auto max-h-[480px] w-full rounded-lg object-contain"
    />
  ) : (
    <div className="flex min-h-36 items-center justify-center gap-2 rounded-lg bg-muted/50 p-5 text-center text-sm font-semibold text-foreground">
      <Megaphone className="h-5 w-5 shrink-0 text-primary" />
      <span>{ad.title}</span>
    </div>
  );

  if (animationType === "pulse_glow") {
    return (
      <div className="ggd-ad-pulse relative w-full overflow-hidden rounded-lg bg-muted/30 p-2 sm:p-3">
        {image}
        <div className="pointer-events-none absolute inset-0 rounded-lg ring-1 ring-primary/30" />
        <span className="absolute left-4 top-4 inline-flex items-center gap-1 rounded-full bg-primary px-2.5 py-1 text-[10px] font-bold text-primary-foreground shadow-sm">
          <Sparkles className="h-3 w-3" /> Sponsored
        </span>
        <span className="ggd-ad-pulse-cta absolute bottom-4 right-4 inline-flex items-center gap-1 rounded-full bg-primary px-3 py-2 text-xs font-bold text-primary-foreground shadow-md">
          Explore offer <ArrowRight className="h-3.5 w-3.5" />
        </span>
      </div>
    );
  }

  if (animationType === "cube_3d") {
    const faceContent = [
      <div key="front" className="flex h-full items-center gap-3 p-3">
        {ad.image_url ? <img loading="lazy" src={ad.image_url} alt={ad.title} className="h-full w-2/5 rounded-md object-cover" /> : null}
        <div className="min-w-0 flex-1">
          <p className="line-clamp-2 text-sm font-bold text-foreground">{ad.title}</p>
          <span className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-primary">Explore <ArrowRight className="h-3 w-3" /></span>
        </div>
      </div>,
      <div key="details" className="flex h-full flex-col justify-center p-4 text-left">
        <span className="mb-2 text-[10px] font-bold uppercase text-primary">Sponsored</span>
        <p className="line-clamp-2 text-base font-bold text-foreground">{ad.title}</p>
        <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{ad.description || "Discover more from this advertiser."}</p>
      </div>,
      <div key="image" className="flex h-full items-center justify-center p-3">
        {image}
      </div>,
      <div key="action" className="flex h-full flex-col items-center justify-center gap-2 p-4 text-center">
        <Megaphone className="h-6 w-6 text-primary" />
        <p className="line-clamp-2 text-sm font-bold text-foreground">{ad.title}</p>
        <span className="inline-flex items-center gap-1 rounded-md bg-primary px-3 py-2 text-xs font-bold text-primary-foreground">Visit advertiser <ArrowRight className="h-3 w-3" /></span>
      </div>,
    ];

    return (
      <div className="ggd-ad-cube-stage" aria-label={`Rotating advert preview for ${ad.title}`}>
        <div className="ggd-ad-cube">
          {faceContent.map((content, index) => (
            <div key={index} className={`ggd-ad-cube-face ggd-ad-cube-face-${index + 1}`}>
              {content}
            </div>
          ))}
        </div>
        <span className="absolute bottom-2 left-0 right-0 text-center text-[10px] text-muted-foreground">Rotating offer preview</span>
      </div>
    );
  }

  if (animationType === "scratch_reveal") {
    const reveal = (event: React.MouseEvent | React.KeyboardEvent) => {
      if (revealed) return;
      event.preventDefault();
      event.stopPropagation();
      setRevealed(true);
      if (!revealTracked.current) {
        revealTracked.current = true;
        onEngagement?.("scratch_reveal");
      }
    };

    return (
      <div className="relative w-full overflow-hidden rounded-lg bg-muted/30 p-2 sm:p-3">
        {image}
        {!revealed ? (
          <div
            role="button"
            tabIndex={0}
            aria-label={`Tap to reveal the offer for ${ad.title}`}
            className="absolute inset-2 flex cursor-pointer flex-col items-center justify-center gap-2 rounded-md border border-border bg-background/90 p-4 text-center shadow-sm sm:inset-3"
            onClick={reveal}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") reveal(event);
            }}
          >
            <Sparkles className="h-6 w-6 text-primary" />
            <span className="text-sm font-bold text-foreground">Tap to reveal</span>
            <span className="max-w-xs text-xs text-muted-foreground">Reveal the advertiser’s message</span>
          </div>
        ) : (
          <div className="absolute inset-2 flex flex-col items-center justify-center gap-2 rounded-md border border-border bg-background/95 p-4 text-center shadow-sm sm:inset-3">
            <p className="line-clamp-3 text-sm font-semibold text-foreground">{revealMessage}</p>
            <span className="inline-flex items-center gap-1 rounded-md bg-primary px-3 py-2 text-xs font-bold text-primary-foreground">Explore offer <ArrowRight className="h-3 w-3" /></span>
          </div>
        )}
      </div>
    );
  }

  return <div className="w-full bg-muted/30 p-2 sm:p-3">{image}</div>;
};

export default AnimatedBannerCreative;