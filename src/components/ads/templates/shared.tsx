import React, { useEffect, useState } from "react";
import { ArrowRight, Megaphone } from "lucide-react";
import { AdAnimationEngagement, AdCreativeMeta } from "@/lib/adAnimation";

export interface AnimatedBannerAd {
  id?: string;
  title: string;
  description?: string | null;
  image_url?: string | null;
  target_url?: string | null;
  animation_type?: string | null;
  creative_meta?: unknown;
}

export interface RichMediaTemplateProps {
  ad: AnimatedBannerAd;
  meta: AdCreativeMeta;
  accent: string;
  ctaLabel: string;
  onEngagement?: (event: AdAnimationEngagement) => void;
  onCtaClick?: (e: React.SyntheticEvent) => void;
}

export function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduced(Boolean(mq.matches));
    const onChange = (event: MediaQueryListEvent) => setReduced(Boolean(event.matches));
    if (typeof mq.addEventListener === "function") {
      mq.addEventListener("change", onChange);
      return () => mq.removeEventListener("change", onChange);
    }
    return undefined;
  }, []);

  return reduced;
}

export function stopParentClick(e: React.SyntheticEvent): void {
  e.stopPropagation();
}

export const SafeCreativeMedia: React.FC<{
  src?: string | null;
  alt: string;
  className?: string;
  fallbackTitle?: string;
  accent?: string;
}> = ({ src, alt, className = "h-full w-full object-cover", fallbackTitle, accent = "#ea580c" }) => {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!src || failed) {
    return (
      <div
        className="flex h-full w-full flex-col items-center justify-center gap-1.5 p-4 text-center text-white"
        style={{
          background: `linear-gradient(135deg, ${accent}, #1e293b)`,
        }}
      >
        <Megaphone className="h-6 w-6 opacity-90" />
        <span className="line-clamp-2 text-xs font-bold">{fallbackTitle || alt}</span>
      </div>
    );
  }

  return (
    <img
      loading="lazy"
      draggable={false}
      referrerPolicy="no-referrer"
      src={src}
      alt={alt}
      onError={() => setFailed(true)}
      className={className}
    />
  );
};

export const RichMediaCtaButton: React.FC<{
  label: string;
  accent: string;
  onCtaClick?: (e: React.SyntheticEvent) => void;
  className?: string;
}> = ({ label, accent, onCtaClick, className = "" }) => {
  return (
    <button
      type="button"
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onCtaClick?.(e);
      }}
      style={{ backgroundColor: accent }}
      className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold text-white shadow-sm transition-transform hover:brightness-110 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 ${className}`}
    >
      <span className="truncate">{label}</span>
      <ArrowRight className="h-3.5 w-3.5 shrink-0" />
    </button>
  );
};
