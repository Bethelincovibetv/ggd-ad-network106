import React, { useCallback, useEffect, useRef, useState } from "react";
import { ArrowRight, Gift, Megaphone, Sparkles } from "lucide-react";
import {
  AdAnimationEngagement,
  normalizeAdAnimationType,
  normalizeAdCreativeMeta,
} from "@/lib/adAnimation";
import {
  AnimatedBannerAd,
  RichMediaTemplateProps,
  SafeCreativeMedia,
} from "@/components/ads/templates/shared";
import {
  GlitterAdCreative,
  Parallax3DCreative,
} from "@/components/ads/templates/GlitterAndMotionTemplates";
import {
  DragDropCreative,
  ExpandableBannerCreative,
  ShakeRevealCreative,
  SwipeRevealCreative,
} from "@/components/ads/templates/RevealAndTactileTemplates";
import {
  Carousel3DCreative,
  SwipeDeckCreative,
} from "@/components/ads/templates/DeckAndCarouselTemplates";
import {
  MiniGameCreative,
  SpinWheelCreative,
  TapPopCreative,
} from "@/components/ads/templates/GamifiedTemplates";

export type { AnimatedBannerAd };

interface AnimatedBannerCreativeProps {
  ad: AnimatedBannerAd;
  onEngagement?: (event: AdAnimationEngagement) => void;
  onCtaClick?: (e: React.SyntheticEvent) => void;
}

interface ConfettiParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  rotation: number;
  vRot: number;
  alpha: number;
}

const CONFETTI_COLORS = [
  "#f59e0b",
  "#ef4444",
  "#10b981",
  "#3b82f6",
  "#ec4899",
  "#fde047",
  "#ffffff",
];

function drawSparkleStar(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  outerRadius: number,
  color: string,
) {
  const innerRadius = outerRadius * 0.34;
  ctx.save();
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const r = i % 2 === 0 ? outerRadius : innerRadius;
    const angle = (i * Math.PI) / 4;
    const px = cx + Math.cos(angle) * r;
    const py = cy + Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.restore();
}

function paintMetallicFoil(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
) {
  ctx.save();
  ctx.globalCompositeOperation = "source-over";
  ctx.clearRect(0, 0, width, height);

  // Shimmering metallic silver foil gradient (#d1d5db <-> #9ca3af)
  const baseGrad = ctx.createLinearGradient(0, 0, width, height);
  baseGrad.addColorStop(0, "#d1d5db");
  baseGrad.addColorStop(0.28, "#b6bec9");
  baseGrad.addColorStop(0.5, "#e5e7eb");
  baseGrad.addColorStop(0.75, "#9ca3af");
  baseGrad.addColorStop(1, "#d1d5db");
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, width, height);

  // Brushed metallic diagonal sheen lines
  ctx.strokeStyle = "rgba(255, 255, 255, 0.16)";
  ctx.lineWidth = 1;
  for (let x = -height; x < width + height; x += 14) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + height * 0.6, height);
    ctx.stroke();
  }

  // Holographic shimmer band across the foil
  const holoGrad = ctx.createLinearGradient(width * 0.12, 0, width * 0.88, height);
  holoGrad.addColorStop(0, "rgba(255,255,255,0)");
  holoGrad.addColorStop(0.38, "rgba(255,255,255,0.45)");
  holoGrad.addColorStop(0.5, "rgba(251,191,36,0.22)");
  holoGrad.addColorStop(0.62, "rgba(56,189,248,0.2)");
  holoGrad.addColorStop(0.75, "rgba(255,255,255,0)");
  ctx.fillStyle = holoGrad;
  ctx.fillRect(0, 0, width, height);

  // Subtle repeating pattern text across foil
  ctx.fillStyle = "rgba(55, 65, 81, 0.16)";
  const patternFontSize = Math.max(10, Math.min(13, Math.round(width * 0.03)));
  ctx.font = `800 ${patternFontSize}px system-ui, -apple-system, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const stepX = Math.max(210, Math.round(width * 0.62));
  const stepY = 54;
  for (let row = 0, py = 24; py < height - 10; row++, py += stepY) {
    const offset = row % 2 === 0 ? 0 : stepX * 0.5;
    for (let px = 90 + offset; px < width + 60; px += stepX) {
      ctx.fillText("🪙 SCRATCH TO UNBOX YOUR OFFER", px, py);
    }
  }

  // Crisp focal header text at upper third
  const headerFont = Math.max(12, Math.min(16, Math.round(width * 0.042)));
  ctx.font = `900 ${headerFont}px system-ui, -apple-system, sans-serif`;
  ctx.fillStyle = "rgba(17, 24, 39, 0.72)";
  ctx.fillText("🪙 SCRATCH TO UNBOX YOUR OFFER", width / 2, Math.max(30, height * 0.24));

  // Shiny sparkle stars
  const starSpots: Array<[number, number, number, string]> = [
    [width * 0.14, height * 0.22, 9, "rgba(255,255,255,0.85)"],
    [width * 0.86, height * 0.2, 10, "rgba(254,240,138,0.9)"],
    [width * 0.2, height * 0.78, 8, "rgba(255,255,255,0.8)"],
    [width * 0.82, height * 0.75, 11, "rgba(255,255,255,0.88)"],
    [width * 0.5, height * 0.84, 7, "rgba(254,240,138,0.8)"],
  ];
  for (const [sx, sy, sr, sc] of starSpots) {
    drawSparkleStar(ctx, sx, sy, sr, sc);
  }

  ctx.restore();
}

const ScratchCardCreative: React.FC<{
  ad: AnimatedBannerAd;
  revealMessage: string;
  onEngagement?: (event: AdAnimationEngagement) => void;
}> = ({ ad, revealMessage, onEngagement }) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const foilCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const confettiCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const [revealed, setRevealed] = useState(false);
  const [hasStarted, setHasStarted] = useState(false);
  const [scratchPercent, setScratchPercent] = useState(0);

  const isDrawingRef = useRef(false);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);
  const moveCounterRef = useRef(0);
  const revealTrackedRef = useRef(false);
  const revealedRef = useRef(false);
  const hasStartedRef = useRef(false);
  const confettiRafRef = useRef<number | null>(null);
  const foilPaintedRef = useRef(false);
  const dissolveTimeoutRef = useRef<number | null>(null);

  const creativeKey = `${ad.id ?? ""}|${ad.title}|${ad.image_url ?? ""}|${revealMessage}`;

  const stopConfetti = useCallback(() => {
    if (confettiRafRef.current !== null) {
      cancelAnimationFrame(confettiRafRef.current);
      confettiRafRef.current = null;
    }
  }, []);

  const launchConfetti = useCallback(() => {
    const confettiCanvas = confettiCanvasRef.current;
    const container = containerRef.current;
    if (!confettiCanvas || !container) return;

    stopConfetti();
    const rect = container.getBoundingClientRect();
    const width = Math.max(240, Math.round(rect.width));
    const height = Math.max(180, Math.round(rect.height));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    confettiCanvas.width = Math.round(width * dpr);
    confettiCanvas.height = Math.round(height * dpr);

    const ctx = confettiCanvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const particles: ConfettiParticle[] = Array.from({ length: 68 }, () => {
      const angle = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.35;
      const speed = 3.2 + Math.random() * 6.2;
      return {
        x: width * (0.25 + Math.random() * 0.5),
        y: height * (0.35 + Math.random() * 0.2),
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 1.5,
        size: 5 + Math.random() * 6,
        color: CONFETTI_COLORS[Math.floor(Math.random() * CONFETTI_COLORS.length)],
        rotation: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 0.24,
        alpha: 1,
      };
    });

    const tick = () => {
      ctx.clearRect(0, 0, width, height);
      let alive = 0;
      for (const p of particles) {
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.19;
        p.vx *= 0.99;
        p.rotation += p.vRot;
        p.alpha -= 0.012;
        if (p.alpha <= 0.02 || p.y > height + 24) continue;

        alive++;
        ctx.save();
        ctx.globalAlpha = Math.max(0, p.alpha);
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rotation);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size / 2, -p.size * 0.3, p.size, p.size * 0.6);
        ctx.restore();
      }

      if (alive > 0) {
        confettiRafRef.current = requestAnimationFrame(tick);
      } else {
        ctx.clearRect(0, 0, width, height);
        confettiRafRef.current = null;
      }
    };

    confettiRafRef.current = requestAnimationFrame(tick);
  }, [stopConfetti]);

  const unlockOffer = useCallback(() => {
    if (revealedRef.current) return;
    revealedRef.current = true;
    isDrawingRef.current = false;
    setRevealed(true);
    setScratchPercent(100);

    if (!revealTrackedRef.current) {
      revealTrackedRef.current = true;
      onEngagement?.("scratch_reveal");
    }

    const canvas = foilCanvasRef.current;
    if (canvas) {
      if (dissolveTimeoutRef.current !== null) {
        window.clearTimeout(dissolveTimeoutRef.current);
      }
      dissolveTimeoutRef.current = window.setTimeout(() => {
        const ctx = canvas.getContext("2d");
        if (ctx) {
          ctx.clearRect(0, 0, canvas.width, canvas.height);
        }
      }, 280);
    }

    launchConfetti();
  }, [launchConfetti, onEngagement]);

  // Reset state whenever the underlying ad creative changes
  useEffect(() => {
    revealedRef.current = false;
    hasStartedRef.current = false;
    revealTrackedRef.current = false;
    foilPaintedRef.current = false;
    isDrawingRef.current = false;
    lastPointRef.current = null;
    moveCounterRef.current = 0;
    setRevealed(false);
    setHasStarted(false);
    setScratchPercent(0);
    stopConfetti();
    if (dissolveTimeoutRef.current !== null) {
      window.clearTimeout(dissolveTimeoutRef.current);
      dissolveTimeoutRef.current = null;
    }

    const container = containerRef.current;
    const canvas = foilCanvasRef.current;
    if (container && canvas) {
      const rect = container.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        canvas.width = Math.round(rect.width * dpr);
        canvas.height = Math.round(rect.height * dpr);
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (ctx) {
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          paintMetallicFoil(ctx, rect.width, rect.height);
          foilPaintedRef.current = true;
        }
      }
    }
  }, [creativeKey, stopConfetti]);

  // Keep canvas sized via ResizeObserver and cleanup on unmount
  useEffect(() => {
    const container = containerRef.current;
    const canvas = foilCanvasRef.current;
    if (!container || !canvas) return;

    const syncFoilSize = () => {
      if (revealedRef.current) return;
      const rect = container.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      // Avoid wiping mid-scratch unless canvas hasn't been initialized yet
      if (foilPaintedRef.current && hasStartedRef.current) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const nextW = Math.round(rect.width * dpr);
      const nextH = Math.round(rect.height * dpr);
      if (canvas.width === nextW && canvas.height === nextH && foilPaintedRef.current) return;

      canvas.width = nextW;
      canvas.height = nextH;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (ctx) {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        paintMetallicFoil(ctx, rect.width, rect.height);
        foilPaintedRef.current = true;
      }
    };

    syncFoilSize();
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(syncFoilSize) : null;
    observer?.observe(container);

    return () => {
      observer?.disconnect();
      stopConfetti();
      if (dissolveTimeoutRef.current !== null) {
        window.clearTimeout(dissolveTimeoutRef.current);
        dissolveTimeoutRef.current = null;
      }
    };
  }, [stopConfetti]);

  const computeClearedPercentage = useCallback(() => {
    const canvas = foilCanvasRef.current;
    if (!canvas || canvas.width === 0 || canvas.height === 0) return 0;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return 0;

    const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    let cleared = 0;
    let sampled = 0;
    // Sample every 16th pixel (stride of 64 bytes) for fast sub-millisecond reads
    for (let i = 3; i < data.length; i += 64) {
      sampled++;
      if (data[i] < 32) cleared++;
    }
    if (sampled === 0) return 0;
    return Math.round((cleared / sampled) * 100);
  }, []);

  const scratchAtPoint = useCallback((clientX: number, clientY: number, isLineStart: boolean) => {
    const canvas = foilCanvasRef.current;
    if (!canvas || revealedRef.current) return;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return;

    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const cssX = clientX - rect.left;
    const cssY = clientY - rect.top;

    ctx.save();
    ctx.globalCompositeOperation = "destination-out";
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.lineWidth = 56; // 28px brush radius

    if (!isLineStart && lastPointRef.current) {
      ctx.beginPath();
      ctx.moveTo(lastPointRef.current.x, lastPointRef.current.y);
      ctx.lineTo(cssX, cssY);
      ctx.stroke();
    }

    ctx.beginPath();
    ctx.arc(cssX, cssY, 28, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    lastPointRef.current = { x: cssX, y: cssY };
  }, []);

  const evaluateProgress = useCallback(() => {
    if (revealedRef.current) return;
    const pct = computeClearedPercentage();
    setScratchPercent(pct);
    if (pct >= 40) {
      unlockOffer();
    }
  }, [computeClearedPercentage, unlockOffer]);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (revealedRef.current) return;
    e.preventDefault();
    e.stopPropagation();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore on unsupported synthetic events
    }

    isDrawingRef.current = true;
    if (!hasStartedRef.current) {
      hasStartedRef.current = true;
      setHasStarted(true);
    }
    scratchAtPoint(e.clientX, e.clientY, true);
    moveCounterRef.current = 0;
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current || revealedRef.current) return;
    e.preventDefault();
    e.stopPropagation();
    scratchAtPoint(e.clientX, e.clientY, false);
    moveCounterRef.current++;
    if (moveCounterRef.current % 4 === 0) {
      evaluateProgress();
    }
  };

  const handlePointerFinish = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current) return;
    e.preventDefault();
    e.stopPropagation();
    isDrawingRef.current = false;
    lastPointRef.current = null;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore
    }
    evaluateProgress();
  };

  return (
    <div
      ref={containerRef}
      className="relative min-h-[240px] w-full select-none overflow-hidden rounded-xl border border-amber-400/50 bg-gradient-to-br from-slate-950 via-slate-900 to-amber-950/90 shadow-lg sm:min-h-[270px]"
    >
      {/* Underlying Prize Creative (uncovered progressively as foil is scratched) */}
      <div className="relative flex min-h-[240px] w-full flex-col justify-between p-3 sm:min-h-[270px] sm:p-4">
        {ad.image_url ? (
          <div className="relative flex h-28 w-full items-center justify-center overflow-hidden rounded-lg bg-black/30 sm:h-32">
            <img
              loading="lazy"
              src={ad.image_url}
              alt={ad.title || "Sponsored reward"}
              className="h-full w-full object-contain"
            />
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-slate-950/70 via-transparent to-transparent" />
          </div>
        ) : (
          <div className="flex h-20 w-full items-center justify-center rounded-lg bg-gradient-to-r from-amber-500/20 via-orange-500/20 to-red-500/20">
            <Gift className="h-9 w-9 text-amber-300" />
          </div>
        )}

        <div className="mt-2.5 flex flex-col items-center gap-2 text-center">
          <p className="line-clamp-1 text-xs font-semibold uppercase tracking-wider text-amber-300/90">
            {ad.title}
          </p>

          <div
            className={`w-full rounded-lg border border-amber-300/60 bg-gradient-to-r from-amber-500/25 via-yellow-400/20 to-orange-500/25 px-3 py-2 shadow-[0_0_20px_rgba(251,191,36,0.28)] ${
              revealed ? "ggd-reveal-pop" : ""
            }`}
          >
            <p className="line-clamp-2 text-sm font-extrabold text-white drop-shadow-sm sm:text-base">
              {revealMessage}
            </p>
          </div>

          <span
            className={`mt-0.5 inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-amber-400 via-orange-500 to-red-600 px-4 py-2 text-xs font-black text-white shadow-md sm:text-sm ${
              revealed ? "ggd-cta-vibe" : ""
            }`}
          >
            Claim Prize Now <ArrowRight className="h-3.5 w-3.5" />
          </span>
        </div>
      </div>

      {/* Interactive HTML5 Scratch Foil Canvas */}
      <canvas
        ref={foilCanvasRef}
        role="button"
        tabIndex={revealed ? -1 : 0}
        aria-label={`Scratch off the silver foil to reveal the offer for ${ad.title}`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerFinish}
        onPointerCancel={handlePointerFinish}
        onClick={(e) => {
          if (!revealed) {
            e.preventDefault();
            e.stopPropagation();
          }
        }}
        onKeyDown={(e) => {
          if (!revealed && (e.key === "Enter" || e.key === " ")) {
            e.preventDefault();
            e.stopPropagation();
            unlockOffer();
          }
        }}
        className={`absolute inset-0 z-10 h-full w-full touch-none cursor-crosshair transition-all duration-300 ${
          revealed ? "pointer-events-none scale-105 opacity-0" : "opacity-100"
        }`}
      />

      {/* Floating bouncing prompt badge prior to scratching */}
      {!hasStarted && !revealed && (
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center p-4">
          <div className="animate-bounce rounded-full border border-amber-300/80 bg-slate-950/85 px-4 py-2 text-xs font-extrabold text-amber-200 shadow-xl backdrop-blur-sm sm:text-sm">
            👉 Swipe/Scratch here to reveal!
          </div>
        </div>
      )}

      {/* Progress indicator while scratching */}
      {hasStarted && !revealed && (
        <div className="pointer-events-none absolute right-2.5 top-2.5 z-10 rounded-full bg-slate-950/80 px-2.5 py-1 text-[10px] font-bold text-amber-200 shadow-sm backdrop-blur-sm">
          {scratchPercent}% scratched · 40% unlocks
        </div>
      )}

      {/* Celebratory Confetti Particle Canvas */}
      <canvas
        ref={confettiCanvasRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-20 h-full w-full"
      />
    </div>
  );
};

const InteractiveCubeCreative: React.FC<{
  ad: AnimatedBannerAd;
  onEngagement?: (event: AdAnimationEngagement) => void;
}> = ({ ad, onEngagement }) => {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const cubeRef = useRef<HTMLDivElement | null>(null);

  const yawRef = useRef(0);
  const pitchRef = useRef(-2);
  const velYRef = useRef(0);
  const cubeZRef = useRef(150);

  const isDraggingRef = useRef(false);
  const lastPosRef = useRef<{ x: number; y: number } | null>(null);
  const dragDistanceRef = useRef(0);
  const lastInteractionTimeRef = useRef(0);
  const engagedTrackedRef = useRef(false);

  const applyCubeTransform = useCallback(() => {
    const cube = cubeRef.current;
    if (!cube) return;
    cube.style.transform = `translateZ(-${cubeZRef.current}px) rotateX(${pitchRef.current.toFixed(
      2,
    )}deg) rotateY(${yawRef.current.toFixed(2)}deg)`;
  }, []);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;

    const updateCubeDepth = () => {
      const width = stage.getBoundingClientRect().width;
      if (width <= 0) return;
      const halfFace = Math.max(110, Math.round((width - 20) / 2));
      cubeZRef.current = halfFace;
      stage.style.setProperty("--ggd-cube-z", `${halfFace}px`);
      applyCubeTransform();
    };

    updateCubeDepth();
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(updateCubeDepth) : null;
    observer?.observe(stage);

    let rafId = 0;
    const animate = () => {
      const now = performance.now();
      if (!isDraggingRef.current) {
        if (Math.abs(velYRef.current) > 0.03) {
          yawRef.current += velYRef.current;
          velYRef.current *= 0.94;
        } else if (now - lastInteractionTimeRef.current > 850) {
          yawRef.current += 0.24;
        }
        // Ease pitch gently back to neutral tilt
        pitchRef.current += (-2 - pitchRef.current) * 0.05;
        applyCubeTransform();
      }
      rafId = requestAnimationFrame(animate);
    };
    rafId = requestAnimationFrame(animate);

    const handleWindowPointerMove = (e: PointerEvent) => {
      if (!isDraggingRef.current || !lastPosRef.current) return;
      const dx = e.clientX - lastPosRef.current.x;
      const dy = e.clientY - lastPosRef.current.y;
      lastPosRef.current = { x: e.clientX, y: e.clientY };

      dragDistanceRef.current += Math.hypot(dx, dy);
      yawRef.current += dx * 0.48;
      velYRef.current = dx * 0.35;
      pitchRef.current = Math.max(-10, Math.min(10, pitchRef.current - dy * 0.18));
      lastInteractionTimeRef.current = performance.now();
      applyCubeTransform();

      if (dragDistanceRef.current > 10 && !engagedTrackedRef.current) {
        engagedTrackedRef.current = true;
        onEngagement?.("cube_interaction");
      }
    };

    const handleWindowPointerEnd = () => {
      if (!isDraggingRef.current) return;
      isDraggingRef.current = false;
      lastPosRef.current = null;
      lastInteractionTimeRef.current = performance.now();
    };

    window.addEventListener("pointermove", handleWindowPointerMove);
    window.addEventListener("pointerup", handleWindowPointerEnd);
    window.addEventListener("pointercancel", handleWindowPointerEnd);

    return () => {
      cancelAnimationFrame(rafId);
      observer?.disconnect();
      window.removeEventListener("pointermove", handleWindowPointerMove);
      window.removeEventListener("pointerup", handleWindowPointerEnd);
      window.removeEventListener("pointercancel", handleWindowPointerEnd);
    };
  }, [applyCubeTransform, onEngagement]);

  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    isDraggingRef.current = true;
    dragDistanceRef.current = 0;
    velYRef.current = 0;
    lastPosRef.current = { x: e.clientX, y: e.clientY };
    lastInteractionTimeRef.current = performance.now();
  };

  const handleStageClickCapture = (e: React.MouseEvent<HTMLDivElement>) => {
    if (dragDistanceRef.current > 6) {
      e.preventDefault();
      e.stopPropagation();
      dragDistanceRef.current = 0;
    }
  };

  const faceImage = ad.image_url ? (
    <img
      loading="lazy"
      draggable={false}
      src={ad.image_url}
      alt={ad.title || "Sponsored advert"}
      className="mx-auto block h-full w-full rounded-lg object-contain"
    />
  ) : (
    <div className="flex h-full w-full items-center justify-center gap-2 rounded-lg bg-muted/50 p-4 text-center text-sm font-semibold text-foreground">
      <Megaphone className="h-5 w-5 shrink-0 text-primary" />
      <span>{ad.title}</span>
    </div>
  );

  const faceContent = [
    <div key="front" className="flex h-full items-center gap-3 p-3.5">
      {ad.image_url ? (
        <img
          loading="lazy"
          draggable={false}
          src={ad.image_url}
          alt={ad.title}
          className="h-full w-2/5 rounded-lg object-cover"
        />
      ) : null}
      <div className="min-w-0 flex-1">
        <span className="inline-flex items-center gap-1 rounded-full bg-orange-500/15 px-2 py-0.5 text-[10px] font-bold text-orange-600">
          <Sparkles className="h-2.5 w-2.5" /> Featured
        </span>
        <p className="mt-1.5 line-clamp-2 text-sm font-bold text-foreground sm:text-base">{ad.title}</p>
        <span className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-primary">
          Explore <ArrowRight className="h-3 w-3" />
        </span>
      </div>
    </div>,
    <div key="details" className="flex h-full flex-col justify-center bg-gradient-to-br from-orange-500/10 via-background to-amber-500/10 p-4 text-left">
      <span className="mb-2 text-[10px] font-black uppercase tracking-wider text-orange-600">
        Sponsored Spotlight
      </span>
      <p className="line-clamp-2 text-base font-bold text-foreground">{ad.title}</p>
      <p className="mt-1.5 line-clamp-3 text-xs text-muted-foreground">
        {ad.description || "Discover exclusive offers from this verified advertiser."}
      </p>
    </div>,
    <div key="image" className="flex h-full items-center justify-center bg-slate-950/5 p-3">
      {faceImage}
    </div>,
    <div key="action" className="flex h-full flex-col items-center justify-center gap-2.5 bg-gradient-to-br from-primary/10 via-background to-orange-500/10 p-4 text-center">
      <Megaphone className="h-6 w-6 text-primary" />
      <p className="line-clamp-2 text-sm font-bold text-foreground">{ad.title}</p>
      <span className="inline-flex items-center gap-1 rounded-full bg-primary px-3.5 py-2 text-xs font-bold text-primary-foreground shadow-sm">
        Visit advertiser <ArrowRight className="h-3 w-3" />
      </span>
    </div>,
  ];

  return (
    <div
      ref={stageRef}
      onPointerDown={handleStagePointerDown}
      onClickCapture={handleStageClickCapture}
      aria-label={`Interactive 3D advert cube for ${ad.title}`}
      className="ggd-ad-cube-stage touch-pan-y select-none cursor-grab active:cursor-grabbing"
    >
      <div ref={cubeRef} className="ggd-ad-cube">
        {faceContent.map((content, index) => (
          <div key={index} className={`ggd-ad-cube-face ggd-ad-cube-face-${index + 1}`}>
            {content}
          </div>
        ))}
      </div>
      <span className="pointer-events-none absolute bottom-2 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-slate-950/75 px-3 py-1 text-[10px] font-semibold text-white shadow-sm backdrop-blur-sm">
        🕹️ Swipe to rotate 3D box
      </span>
    </div>
  );
};

const AnimatedBannerCreative: React.FC<AnimatedBannerCreativeProps> = ({
  ad,
  onEngagement,
  onCtaClick,
}) => {
  const animationType = normalizeAdAnimationType(ad.animation_type);
  const creativeMeta = normalizeAdCreativeMeta(ad.creative_meta, animationType);
  const revealMessage = creativeMeta.reveal_message || ad.description || ad.title;
  const accent = creativeMeta.accent_color || "#ea580c";
  const ctaLabel =
    creativeMeta.cta_label ||
    (animationType === "pulse_glow" ? "Explore offer" : "Claim Offer");

  const sharedTemplateProps: RichMediaTemplateProps = {
    ad,
    meta: creativeMeta,
    accent,
    ctaLabel,
    onEngagement,
    onCtaClick,
  };

  const image = ad.image_url ? (
    <SafeCreativeMedia
      src={ad.image_url}
      alt={ad.title || "Sponsored advert"}
      fallbackTitle={ad.title}
      accent={accent}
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
        <div className="pointer-events-none absolute inset-0 rounded-lg ring-1 ring-orange-500/40" />
        <span className="absolute left-4 top-4 inline-flex items-center gap-1 rounded-full bg-primary px-2.5 py-1 text-[10px] font-bold text-primary-foreground shadow-sm">
          <Sparkles className="h-3 w-3" /> Sponsored
        </span>
        <span
          style={creativeMeta.accent_color ? { backgroundColor: accent } : undefined}
          className="ggd-ad-pulse-cta absolute bottom-4 right-4 inline-flex items-center gap-1 rounded-full bg-gradient-to-r from-orange-500 to-red-600 px-3.5 py-2 text-xs font-bold text-white shadow-md"
        >
          {ctaLabel} <ArrowRight className="h-3.5 w-3.5" />
        </span>
      </div>
    );
  }

  if (animationType === "cube_3d") {
    return <InteractiveCubeCreative ad={ad} onEngagement={onEngagement} />;
  }

  if (animationType === "scratch_reveal") {
    return (
      <ScratchCardCreative
        ad={ad}
        revealMessage={revealMessage}
        onEngagement={onEngagement}
      />
    );
  }

  if (animationType === "glitter_ad") {
    return <GlitterAdCreative {...sharedTemplateProps} />;
  }

  if (animationType === "swipe_deck") {
    return <SwipeDeckCreative {...sharedTemplateProps} />;
  }

  if (animationType === "drag_drop") {
    return <DragDropCreative {...sharedTemplateProps} />;
  }

  if (animationType === "shake_reveal") {
    return <ShakeRevealCreative {...sharedTemplateProps} />;
  }

  if (animationType === "swipe_reveal") {
    return <SwipeRevealCreative {...sharedTemplateProps} />;
  }

  if (animationType === "spin_wheel") {
    return <SpinWheelCreative {...sharedTemplateProps} />;
  }

  if (animationType === "tap_pop") {
    return <TapPopCreative {...sharedTemplateProps} />;
  }

  if (animationType === "parallax_3d") {
    return <Parallax3DCreative {...sharedTemplateProps} />;
  }

  if (animationType === "carousel_3d") {
    return <Carousel3DCreative {...sharedTemplateProps} />;
  }

  if (animationType === "mini_game") {
    return <MiniGameCreative {...sharedTemplateProps} />;
  }

  if (animationType === "expandable_banner") {
    return <ExpandableBannerCreative {...sharedTemplateProps} />;
  }

  return <div className="w-full bg-muted/30 p-2 sm:p-3">{image}</div>;
};

export default AnimatedBannerCreative;