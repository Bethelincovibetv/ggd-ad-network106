import React, { useEffect, useMemo, useRef, useState } from "react";
import { RotateCw, Sparkles, Trophy, Zap } from "lucide-react";
import {
  RichMediaCtaButton,
  RichMediaTemplateProps,
  SafeCreativeMedia,
  stopParentClick,
  usePrefersReducedMotion,
} from "./shared";

const DEFAULT_WHEEL_PRIZES = [
  "15% Off",
  "Free Delivery",
  "Bonus Gift",
  "VIP Deal",
];

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
}

function sectorPath(cx: number, cy: number, r: number, startAngle: number, endAngle: number) {
  const start = polarToCartesian(cx, cy, r, endAngle);
  const end = polarToCartesian(cx, cy, r, startAngle);
  const largeArc = endAngle - startAngle <= 180 ? "0" : "1";
  return `M ${cx} ${cy} L ${start.x} ${start.y} A ${r} ${r} 0 ${largeArc} 0 ${end.x} ${end.y} Z`;
}

export const SpinWheelCreative: React.FC<RichMediaTemplateProps> = ({
  ad,
  meta,
  accent,
  ctaLabel,
  onEngagement,
  onCtaClick,
}) => {
  const prizes = useMemo(
    () => (meta.wheel_prizes && meta.wheel_prizes.length >= 2 ? meta.wheel_prizes : DEFAULT_WHEEL_PRIZES),
    [meta.wheel_prizes],
  );
  const [rotation, setRotation] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const [wonPrize, setWonPrize] = useState<string | null>(null);
  const engagedRef = useRef(false);
  const spinTimerRef = useRef<number | null>(null);
  const reducedMotion = usePrefersReducedMotion();

  useEffect(() => {
    return () => {
      if (spinTimerRef.current !== null) clearTimeout(spinTimerRef.current);
    };
  }, []);

  const sliceColors = ["#0f172a", accent, "#1e293b", "#b45309", "#334155", "#0369a1"];
  const sliceAngle = 360 / prizes.length;

  const handleSpin = (e: React.SyntheticEvent) => {
    e.stopPropagation();
    if (spinning) return;

    const targetIndex = Math.floor(Math.random() * prizes.length);
    const sliceCenter = targetIndex * sliceAngle + sliceAngle / 2;
    const extraSpins = reducedMotion ? 0 : 1080;
    const nextRotation = rotation - (rotation % 360) + extraSpins + (360 - sliceCenter);

    setSpinning(true);
    setWonPrize(null);
    setRotation(nextRotation);

    if (!engagedRef.current) {
      engagedRef.current = true;
      onEngagement?.("wheel_spin");
    }

    const settleMs = reducedMotion ? 120 : 2100;
    spinTimerRef.current = window.setTimeout(() => {
      setSpinning(false);
      setWonPrize(prizes[targetIndex]);
    }, settleMs);
  };

  return (
    <div
      onClick={stopParentClick}
      role="region"
      aria-label={`Spin the wheel advert for ${ad.title}`}
      className="flex flex-col items-center gap-3 rounded-xl border border-border bg-slate-950 p-4 text-white sm:flex-row sm:justify-between"
    >
      <div className="relative flex h-44 w-44 shrink-0 items-center justify-center">
        {/* Pointer Triangle */}
        <div
          aria-hidden="true"
          className="absolute -top-1.5 left-1/2 z-20 h-0 w-0 -translate-x-1/2 border-l-[8px] border-r-[8px] border-t-[14px] border-l-transparent border-r-transparent border-t-amber-300 drop-shadow"
        />

        <svg
          viewBox="0 0 200 200"
          className="h-full w-full drop-shadow-lg"
          style={{
            transform: `rotate(${rotation}deg)`,
            transition: reducedMotion
              ? "transform 100ms linear"
              : "transform 2s cubic-bezier(0.16, 1, 0.3, 1)",
          }}
        >
          {prizes.map((label, idx) => {
            const start = idx * sliceAngle;
            const end = start + sliceAngle;
            const mid = start + sliceAngle / 2;
            const textPos = polarToCartesian(100, 100, 62, mid);
            return (
              <g key={idx}>
                <path
                  d={sectorPath(100, 100, 96, start, end)}
                  fill={sliceColors[idx % sliceColors.length]}
                  stroke="#ffffff"
                  strokeWidth="1.5"
                />
                <text
                  x={textPos.x}
                  y={textPos.y}
                  fill="#ffffff"
                  fontSize="10"
                  fontWeight="700"
                  textAnchor="middle"
                  dominantBaseline="middle"
                  transform={`rotate(${mid - 90}, ${textPos.x}, ${textPos.y})`}
                >
                  {label.slice(0, 14)}
                </text>
              </g>
            );
          })}
          <circle cx="100" cy="100" r="18" fill="#ffffff" />
          <circle cx="100" cy="100" r="12" fill={accent} />
        </svg>
      </div>

      <div className="flex min-w-0 flex-1 flex-col items-center text-center sm:items-start sm:text-left">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-amber-300">
          Spin &amp; Win Offer
        </span>
        <h4 className="mt-0.5 line-clamp-2 text-base font-bold text-white">{ad.title}</h4>
        {ad.description && (
          <p className="mt-1 line-clamp-2 text-xs text-slate-300">{ad.description}</p>
        )}

        {wonPrize ? (
          <div className="mt-2.5 w-full rounded-lg border border-amber-400/50 bg-amber-500/15 px-3 py-2">
            <p className="text-xs font-bold text-amber-200">Unlocked: {wonPrize}</p>
          </div>
        ) : null}

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={spinning}
            onClick={handleSpin}
            style={{ backgroundColor: accent }}
            className="inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-bold text-white shadow hover:brightness-110 disabled:opacity-60"
          >
            <RotateCw className={`h-3.5 w-3.5 ${spinning ? "animate-spin" : ""}`} />
            {spinning ? "Spinning..." : wonPrize ? "Spin Again" : "Spin the Wheel"}
          </button>

          {wonPrize && (
            <RichMediaCtaButton
              label={`${ctaLabel}: ${wonPrize}`}
              accent="#059669"
              onCtaClick={onCtaClick}
            />
          )}
        </div>
      </div>
    </div>
  );
};

export const TapPopCreative: React.FC<RichMediaTemplateProps> = ({
  ad,
  meta,
  accent,
  ctaLabel,
  onEngagement,
  onCtaClick,
}) => {
  const bubbles = ["Deal 1", "Bonus", "VIP", "Prize"];
  const [popped, setPopped] = useState<Set<number>>(() => new Set());
  const tapTrackedRef = useRef(false);
  const revealTrackedRef = useRef(false);

  const revealMsg = meta.reveal_message || ad.description || "All offers unlocked! Tap below to claim.";
  const unlocked = popped.size >= 2;

  const popBubble = (idx: number, e: React.SyntheticEvent) => {
    e.stopPropagation();
    if (!tapTrackedRef.current) {
      tapTrackedRef.current = true;
      onEngagement?.("tap_pop");
    }
    setPopped((prev) => {
      const next = new Set(prev);
      next.add(idx);
      if (next.size >= 2 && !revealTrackedRef.current) {
        revealTrackedRef.current = true;
        onEngagement?.("reveal");
      }
      return next;
    });
  };

  return (
    <div
      onClick={stopParentClick}
      role="region"
      aria-label={`Tap and pop interactive advert for ${ad.title}`}
      className="relative min-h-[220px] w-full overflow-hidden rounded-xl border border-border bg-gradient-to-br from-slate-900 via-slate-950 to-slate-900 p-4 text-white"
    >
      <div className="flex items-center justify-between gap-2">
        <h4 className="truncate text-sm font-bold text-white">{ad.title}</h4>
        <span className="text-[11px] font-medium text-amber-300 tabular-nums">
          {Math.min(popped.size, 2)} / 2 popped
        </span>
      </div>

      {!unlocked ? (
        <div className="mt-4 flex flex-col items-center gap-3">
          <p className="text-xs text-slate-300">Tap any 2 bubbles to pop &amp; reveal your reward:</p>
          <div className="grid w-full max-w-sm grid-cols-2 gap-2.5 sm:grid-cols-4">
            {bubbles.map((label, idx) => {
              const isPopped = popped.has(idx);
              return (
                <button
                  key={idx}
                  type="button"
                  disabled={isPopped}
                  onClick={(e) => popBubble(idx, e)}
                  style={isPopped ? undefined : { borderColor: accent }}
                  className={`flex h-16 flex-col items-center justify-center rounded-xl border-2 text-xs font-bold transition-all ${
                    isPopped
                      ? "scale-90 border-white/15 bg-white/5 text-slate-400"
                      : "bg-white/10 text-white shadow hover:scale-105"
                  }`}
                >
                  <Sparkles className="mb-1 h-4 w-4 text-amber-300" />
                  {isPopped ? "Popped!" : label}
                </button>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="mt-4 flex flex-col items-center justify-center gap-3 rounded-xl border border-amber-400/40 bg-amber-500/15 p-4 text-center">
          {ad.image_url && (
            <div className="h-20 w-full max-w-xs overflow-hidden rounded-lg bg-black/30">
              <SafeCreativeMedia src={ad.image_url} alt={ad.title} accent={accent} className="h-full w-full object-contain" />
            </div>
          )}
          <p className="text-sm font-bold text-white">{revealMsg}</p>
          <RichMediaCtaButton label={ctaLabel} accent={accent} onCtaClick={onCtaClick} />
        </div>
      )}
    </div>
  );
};

interface GameToken {
  id: number;
  x: number;
  y: number;
  collected: boolean;
}

export const MiniGameCreative: React.FC<RichMediaTemplateProps> = ({
  ad,
  meta,
  accent,
  ctaLabel,
  onEngagement,
  onCtaClick,
}) => {
  const goal = Math.max(3, Math.min(8, meta.game_goal || 5));
  const [phase, setPhase] = useState<"idle" | "playing" | "won">("idle");
  const [collectedCount, setCollectedCount] = useState(0);
  const [tokens, setTokens] = useState<GameToken[]>([]);
  const startedRef = useRef(false);
  const completedRef = useRef(false);

  const rewardText =
    meta.game_reward_label ||
    meta.reveal_message ||
    ad.description ||
    "Challenge complete! Claim your sponsor reward below.";

  const startGame = (e: React.SyntheticEvent) => {
    e.stopPropagation();
    const initialTokens: GameToken[] = Array.from({ length: goal }, (_, i) => ({
      id: i + 1,
      x: 12 + ((i * 23 + 11) % 76),
      y: 18 + ((i * 31 + 7) % 62),
      collected: false,
    }));
    setTokens(initialTokens);
    setCollectedCount(0);
    setPhase("playing");
    if (!startedRef.current) {
      startedRef.current = true;
      onEngagement?.("game_start");
    }
  };

  useEffect(() => {
    if (phase !== "playing") return;
    const interval = window.setInterval(() => {
      setTokens((prev) =>
        prev.map((t) =>
          t.collected
            ? t
            : {
                ...t,
                x: Math.max(10, Math.min(88, t.x + (Math.random() - 0.5) * 18)),
                y: Math.max(15, Math.min(82, t.y + (Math.random() - 0.5) * 16)),
              },
        ),
      );
    }, 900);
    return () => clearInterval(interval);
  }, [phase]);

  const catchToken = (id: number, e: React.SyntheticEvent) => {
    e.stopPropagation();
    setTokens((prev) => {
      const next = prev.map((t) => (t.id === id ? { ...t, collected: true } : t));
      const nextCount = next.filter((t) => t.collected).length;
      setCollectedCount(nextCount);
      if (nextCount >= goal) {
        setPhase("won");
        if (!completedRef.current) {
          completedRef.current = true;
          onEngagement?.("game_complete");
        }
      }
      return next;
    });
  };

  return (
    <div
      onClick={stopParentClick}
      role="region"
      aria-label={`Interactive mini-game advert for ${ad.title}`}
      className="relative min-h-[235px] w-full overflow-hidden rounded-xl border border-border bg-slate-950 p-4 text-white select-none"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-xs font-bold text-amber-300">{ad.title}</span>
        <span className="text-[11px] font-semibold text-slate-300 tabular-nums">
          {phase === "won" ? `${goal}/${goal} Won` : `Goal: ${collectedCount}/${goal}`}
        </span>
      </div>

      {phase === "idle" && (
        <div className="mt-4 flex min-h-[165px] flex-col items-center justify-center gap-3 text-center">
          <div
            className="flex h-12 w-12 items-center justify-center rounded-2xl text-white shadow"
            style={{ backgroundColor: accent }}
          >
            <Zap className="h-6 w-6" />
          </div>
          <p className="max-w-xs text-xs text-slate-200">
            Collect {goal} sponsor stars to unlock an exclusive reward from this advertiser.
          </p>
          <button
            type="button"
            onClick={startGame}
            style={{ backgroundColor: accent }}
            className="inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-bold text-white shadow hover:brightness-110"
          >
            Start Mini-Game
          </button>
        </div>
      )}

      {phase === "playing" && (
        <div className="relative mt-3 h-44 w-full overflow-hidden rounded-lg border border-white/15 bg-slate-900/90 touch-manipulation">
          {tokens.map((t) =>
            t.collected ? null : (
              <button
                key={t.id}
                type="button"
                aria-label={`Catch offer token ${t.id}`}
                onClick={(e) => catchToken(t.id, e)}
                style={{
                  left: `${t.x}%`,
                  top: `${t.y}%`,
                  backgroundColor: accent,
                }}
                className="absolute flex h-10 w-10 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-white text-white shadow-lg transition-all duration-500 hover:scale-110 active:scale-95"
              >
                <Sparkles className="h-4 w-4" />
              </button>
            ),
          )}
        </div>
      )}

      {phase === "won" && (
        <div className="mt-4 flex min-h-[165px] flex-col items-center justify-center gap-3 rounded-xl border border-emerald-400/40 bg-emerald-500/15 p-4 text-center">
          <Trophy className="h-7 w-7 text-amber-300" />
          <p className="text-sm font-bold text-white">{rewardText}</p>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <RichMediaCtaButton label={ctaLabel} accent={accent} onCtaClick={onCtaClick} />
            <button
              type="button"
              onClick={startGame}
              className="rounded-lg border border-white/25 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-white/10"
            >
              Play Again
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
