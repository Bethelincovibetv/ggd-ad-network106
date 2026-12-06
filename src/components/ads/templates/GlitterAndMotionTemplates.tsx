import React, { useEffect, useRef, useState } from "react";
import { Sparkles, Layers } from "lucide-react";
import {
  RichMediaCtaButton,
  RichMediaTemplateProps,
  SafeCreativeMedia,
  stopParentClick,
  usePrefersReducedMotion,
} from "./shared";

interface GlitterParticle {
  x: number;
  y: number;
  radius: number;
  phase: number;
  speed: number;
  vx: number;
  vy: number;
  hue: string;
}

export const GlitterAdCreative: React.FC<RichMediaTemplateProps> = ({
  ad,
  accent,
  ctaLabel,
  onEngagement,
  onCtaClick,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engagedRef = useRef(false);
  const reducedMotion = usePrefersReducedMotion();
  const [burstCount, setBurstCount] = useState(0);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container || reducedMotion) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let rafId = 0;
    const particles: GlitterParticle[] = [];
    const hues = ["#ffffff", "#fde68a", "#fcd34d", "#bae6fd", accent];

    const initParticles = (width: number, height: number) => {
      particles.length = 0;
      const total = 34;
      for (let i = 0; i < total; i++) {
        particles.push({
          x: Math.random() * width,
          y: Math.random() * height,
          radius: 1.5 + Math.random() * 2.8,
          phase: Math.random() * Math.PI * 2,
          speed: 0.03 + Math.random() * 0.05,
          vx: (Math.random() - 0.5) * 0.25,
          vy: -0.15 - Math.random() * 0.3,
          hue: hues[i % hues.length],
        });
      }
    };

    const syncSize = () => {
      const rect = container.getBoundingClientRect();
      const w = Math.max(240, Math.round(rect.width));
      const h = Math.max(190, Math.round(rect.height));
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (particles.length === 0) initParticles(w, h);
    };

    syncSize();
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(syncSize) : null;
    observer?.observe(container);

    const drawFrame = () => {
      const rect = container.getBoundingClientRect();
      const w = Math.max(240, rect.width);
      const h = Math.max(190, rect.height);
      ctx.clearRect(0, 0, w, h);

      for (const p of particles) {
        p.phase += p.speed;
        p.x += p.vx;
        p.y += p.vy;
        if (p.y < -8) p.y = h + 6;
        if (p.x < -8) p.x = w + 6;
        if (p.x > w + 8) p.x = -6;

        const alpha = 0.25 + 0.75 * Math.abs(Math.sin(p.phase));
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.fillStyle = p.hue;
        ctx.translate(p.x, p.y);
        ctx.beginPath();
        // Four-point diamond sparkle
        const r = p.radius * (0.85 + Math.sin(p.phase) * 0.35);
        ctx.moveTo(0, -r * 1.9);
        ctx.lineTo(r * 0.55, -r * 0.55);
        ctx.lineTo(r * 1.9, 0);
        ctx.lineTo(r * 0.55, r * 0.55);
        ctx.lineTo(0, r * 1.9);
        ctx.lineTo(-r * 0.55, r * 0.55);
        ctx.lineTo(-r * 1.9, 0);
        ctx.lineTo(-r * 0.55, -r * 0.55);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      rafId = requestAnimationFrame(drawFrame);
    };

    rafId = requestAnimationFrame(drawFrame);

    return () => {
      cancelAnimationFrame(rafId);
      observer?.disconnect();
    };
  }, [accent, reducedMotion, burstCount]);

  const handleSparkInteract = (e: React.SyntheticEvent) => {
    stopParentClick(e);
    if (!engagedRef.current) {
      engagedRef.current = true;
      onEngagement?.("glitter_spark");
    }
    setBurstCount((c) => c + 1);
  };

  return (
    <div
      ref={containerRef}
      onClick={handleSparkInteract}
      role="region"
      aria-label={`Glitter showcase banner for ${ad.title}`}
      className="relative min-h-[220px] w-full overflow-hidden rounded-xl border border-amber-400/50 bg-slate-950 text-white shadow-md select-none"
    >
      <div className="absolute inset-0">
        <SafeCreativeMedia
          src={ad.image_url}
          alt={ad.title}
          fallbackTitle={ad.title}
          accent={accent}
          className="h-full w-full object-cover opacity-80"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/45 to-slate-950/25" />
        <div className={`pointer-events-none absolute inset-0 ${reducedMotion ? "" : "ggd-glitter-sheen"}`} />
      </div>

      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-10 h-full w-full"
      />

      <div className="relative z-20 flex min-h-[220px] flex-col justify-between p-4">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-md bg-black/55 px-2.5 py-1 text-[11px] font-semibold text-amber-200 backdrop-blur-xs">
            <Sparkles className="h-3.5 w-3.5 text-amber-300" />
            Glitter Showcase
          </span>
          <button
            type="button"
            onClick={handleSparkInteract}
            className="rounded-md border border-white/25 bg-black/45 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-black/65 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
          >
            Shimmer
          </button>
        </div>

        <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0 flex-1">
            <h4 className="line-clamp-2 text-base font-bold text-white drop-shadow-xs">{ad.title}</h4>
            {ad.description && (
              <p className="mt-1 line-clamp-2 text-xs text-slate-200">{ad.description}</p>
            )}
          </div>
          <RichMediaCtaButton label={ctaLabel} accent={accent} onCtaClick={onCtaClick} className="shrink-0" />
        </div>
      </div>
    </div>
  );
};

export const Parallax3DCreative: React.FC<RichMediaTemplateProps> = ({
  ad,
  meta,
  accent,
  ctaLabel,
  onEngagement,
  onCtaClick,
}) => {
  const [tilt, setTilt] = useState({ rx: 0, ry: 0 });
  const engagedRef = useRef(false);
  const reducedMotion = usePrefersReducedMotion();

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (reducedMotion) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const nx = (e.clientX - rect.left) / rect.width - 0.5;
    const ny = (e.clientY - rect.top) / rect.height - 0.5;
    setTilt({
      rx: Math.max(-9, Math.min(9, -ny * 16)),
      ry: Math.max(-10, Math.min(10, nx * 18)),
    });
    if (!engagedRef.current) {
      engagedRef.current = true;
      onEngagement?.("parallax_move");
    }
  };

  const resetTilt = () => {
    setTilt({ rx: 0, ry: 0 });
  };

  const secondaryImg = meta.secondary_image_url;

  return (
    <div
      onPointerMove={handlePointerMove}
      onPointerLeave={resetTilt}
      onClick={stopParentClick}
      role="region"
      aria-label={`3D Parallax advert for ${ad.title}`}
      className="relative w-full overflow-hidden rounded-xl border border-border/80 bg-slate-950 p-3 sm:p-4"
      style={{ perspective: "950px" }}
    >
      <div
        className="relative min-h-[210px] w-full overflow-hidden rounded-lg border border-white/15 bg-slate-900 text-white shadow-xl transition-transform duration-150 ease-out"
        style={{
          transformStyle: "preserve-3d",
          transform: reducedMotion
            ? "none"
            : `rotateX(${tilt.rx.toFixed(2)}deg) rotateY(${tilt.ry.toFixed(2)}deg)`,
        }}
      >
        {/* Background depth layer */}
        <div
          className="absolute -inset-4 transition-transform duration-150 ease-out"
          style={{
            transform: reducedMotion
              ? "none"
              : `translate3d(${(-tilt.ry * 1.1).toFixed(1)}px, ${(tilt.rx * 1.1).toFixed(1)}px, -20px) scale(1.06)`,
          }}
        >
          <SafeCreativeMedia
            src={ad.image_url}
            alt={ad.title}
            fallbackTitle={ad.title}
            accent={accent}
            className="h-full w-full object-cover opacity-75"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/45 to-slate-950/20" />
        </div>

        {/* Mid / Foreground depth elements */}
        <div
          className="relative z-10 flex min-h-[210px] flex-col justify-between p-4 transition-transform duration-150 ease-out"
          style={{
            transform: reducedMotion
              ? "none"
              : `translate3d(${(tilt.ry * 0.9).toFixed(1)}px, ${(-tilt.rx * 0.8).toFixed(1)}px, 24px)`,
          }}
        >
          <div className="flex items-start justify-between gap-3">
            <span className="inline-flex items-center gap-1.5 rounded-md bg-black/55 px-2.5 py-1 text-[11px] font-semibold text-white/90 backdrop-blur-xs">
              <Layers className="h-3.5 w-3.5" style={{ color: accent }} />
              3D Depth · Move pointer
            </span>

            {secondaryImg && (
              <div
                className="h-14 w-14 shrink-0 overflow-hidden rounded-lg border border-white/30 bg-black/40 shadow-lg"
                style={{
                  transform: reducedMotion
                    ? "none"
                    : `translate3d(${(tilt.ry * 1.4).toFixed(1)}px, ${(-tilt.rx * 1.4).toFixed(1)}px, 36px)`,
                }}
              >
                <SafeCreativeMedia
                  src={secondaryImg}
                  alt={`${ad.title} highlight`}
                  accent={accent}
                  className="h-full w-full object-cover"
                />
              </div>
            )}
          </div>

          <div className="mt-4 flex flex-col gap-2.5 sm:flex-row sm:items-end sm:justify-between">
            <div className="min-w-0 flex-1">
              <h4 className="line-clamp-2 text-base font-bold text-white">{ad.title}</h4>
              {ad.description && (
                <p className="mt-1 line-clamp-2 text-xs text-slate-200">{ad.description}</p>
              )}
            </div>
            <RichMediaCtaButton label={ctaLabel} accent={accent} onCtaClick={onCtaClick} className="shrink-0" />
          </div>
        </div>
      </div>
    </div>
  );
};
