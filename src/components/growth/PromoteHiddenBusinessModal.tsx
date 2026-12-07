import React, { useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { Check, Copy, Megaphone, Share2, ArrowUpRight, Layers } from 'lucide-react';
import { toast } from 'sonner';
import {
  HiddenBusinessIdea,
  IndustryCategoryName,
  NairaSimulationResult,
  HIDDEN_BUSINESS_PROMO_DRAFT_KEY,
  HiddenBusinessPromoDraft,
  buildCampaignBriefText,
  formatNaira,
} from '@/lib/hiddenBusinessData';

export interface PromoteHiddenBusinessModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  industryName: IndustryCategoryName;
  idea: HiddenBusinessIdea;
  simulation: NairaSimulationResult;
  volume: number;
  priceNgn: number;
  marginPct: number;
  onNavigate?: (tab: string) => void;
}

type PromoChannel = 'both' | 'syndicate' | 'banner';

export const PromoteHiddenBusinessModal: React.FC<PromoteHiddenBusinessModalProps> = ({
  open,
  onOpenChange,
  industryName,
  idea,
  simulation,
  volume,
  priceNgn,
  marginPct,
  onNavigate,
}) => {
  const [channel, setChannel] = useState<PromoChannel>('both');
  const [copiedField, setCopiedField] = useState<'hook' | 'headline' | 'brief' | null>(null);

  const persistDraft = (selectedChannel: PromoChannel) => {
    const draft: HiddenBusinessPromoDraft = {
      industryName,
      ideaTitle: idea.title,
      headline: idea.bannerAdHeadline,
      offer: idea.bannerAdOffer,
      syndicatePitch: idea.syndicateHook,
      projectedMonthlyProfitNgn: simulation.netMonthlyProfitNgn,
      channel: selectedChannel,
      createdAt: new Date().toISOString(),
    };
    try {
      if (typeof window !== 'undefined' && window.sessionStorage) {
        window.sessionStorage.setItem(HIDDEN_BUSINESS_PROMO_DRAFT_KEY, JSON.stringify(draft));
      }
    } catch {
      // Ignore storage quota or private-mode restrictions
    }
  };

  const copyText = async (text: string, field: 'hook' | 'headline' | 'brief', label: string) => {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      }
      setCopiedField(field);
      toast.success(`${label} copied to clipboard`);
      setTimeout(() => setCopiedField(null), 2200);
    } catch {
      toast.info(`${label} ready — select and copy manually if blocked by browser.`);
    }
  };

  const handleLaunchBannerAd = () => {
    persistDraft(channel);
    onOpenChange(false);
    if (onNavigate) {
      onNavigate('ads-create');
      toast.success('Ready to launch your GGD Banner Ad campaign');
    } else {
      void copyText(
        `${idea.bannerAdHeadline}\n${idea.bannerAdOffer}`,
        'headline',
        'Banner Ad creative'
      );
    }
  };

  const handleLaunchSyndicate = () => {
    persistDraft(channel);
    onOpenChange(false);
    if (onNavigate) {
      onNavigate('business-tasks');
      toast.success('Ready to launch your GGD Syndicate WhatsApp campaign');
    } else {
      void copyText(idea.syndicateHook, 'hook', 'Syndicate promoter pitch');
    }
  };

  const handleCopyFullBrief = () => {
    persistDraft(channel);
    const brief = buildCampaignBriefText({
      industryName,
      idea,
      simulation,
      volume,
      priceNgn,
      marginPct,
      channel,
    });
    void copyText(brief, 'brief', 'Full campaign brief');
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl bg-[#090E17]/95 backdrop-blur-2xl border border-emerald-500/25 text-slate-100 p-0 overflow-hidden shadow-[0_24px_80px_-16px_rgba(0,0,0,0.85)] sm:rounded-2xl max-h-[92dvh] overflow-y-auto">
        <div className="relative p-5 sm:p-6 space-y-5">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-40 bg-[radial-gradient(ellipse_at_top_right,rgba(16,185,129,0.16),transparent_60%),radial-gradient(ellipse_at_top_left,rgba(245,158,11,0.12),transparent_60%)]"
          />

          <DialogHeader className="relative text-left space-y-1.5 pr-6">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-emerald-400">
              GGD Growth Distribution · {industryName}
            </p>
            <DialogTitle className="text-lg sm:text-xl font-bold text-white leading-snug">
              Promote via GGD Syndicate &amp; Banner Ads
            </DialogTitle>
            <DialogDescription className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              Launch <span className="font-semibold text-amber-300">{idea.title}</span> across GGD&apos;s verified WhatsApp promoter network and high-visibility banner placements.
            </DialogDescription>
          </DialogHeader>

          {/* Simulated Naira Target Strip */}
          <div className="relative rounded-xl border border-white/10 bg-white/[0.04] p-3.5 sm:p-4 grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div>
              <p className="text-[11px] text-slate-400">Monthly Profit Target</p>
              <p className="text-base sm:text-lg font-bold text-emerald-400 tabular-nums font-mono mt-0.5">
                {formatNaira(simulation.netMonthlyProfitNgn)}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-slate-400">Target Sales Volume</p>
              <p className="text-base sm:text-lg font-bold text-white tabular-nums font-mono mt-0.5">
                {volume.toLocaleString('en-NG')} <span className="text-xs font-normal text-slate-400">@ {formatNaira(priceNgn)}</span>
              </p>
            </div>
            <div className="col-span-2 sm:col-span-1 border-t sm:border-t-0 sm:border-l border-white/10 pt-2 sm:pt-0 sm:pl-3">
              <p className="text-[11px] text-slate-400">Annual Upside</p>
              <p className="text-base sm:text-lg font-bold text-amber-300 tabular-nums font-mono mt-0.5">
                {formatNaira(simulation.annualExtraProfitNgn)}
              </p>
            </div>
          </div>

          {/* Interactive Channel Selector */}
          <div className="space-y-2">
            <span className="text-xs font-medium text-slate-300 block">
              Select Launch Mix
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {[
                {
                  id: 'both' as const,
                  label: 'Syndicate + Banners',
                  sub: 'Maximum local reach',
                  icon: Layers,
                },
                {
                  id: 'syndicate' as const,
                  label: 'GGD Syndicate',
                  sub: 'WhatsApp Status & groups',
                  icon: Share2,
                },
                {
                  id: 'banner' as const,
                  label: 'GGD Banner Ads',
                  sub: 'Feed & network slots',
                  icon: Megaphone,
                },
              ].map((opt) => {
                const active = channel === opt.id;
                const Icon = opt.icon;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setChannel(opt.id)}
                    className={`min-h-[48px] text-left rounded-xl border px-3 py-2.5 transition-all cursor-pointer flex items-center gap-2.5 ${
                      active
                        ? 'border-emerald-400/60 bg-emerald-500/15 text-white shadow-[0_0_24px_-10px_rgba(16,185,129,0.6)]'
                        : 'border-white/10 bg-white/[0.03] text-slate-300 hover:border-white/25 hover:bg-white/[0.06]'
                    }`}
                  >
                    <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-emerald-400' : 'text-slate-400'}`} />
                    <span className="min-w-0">
                      <span className="block text-xs font-semibold truncate">{opt.label}</span>
                      <span className="block text-[11px] text-slate-400 truncate">{opt.sub}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Ready-to-Run Creative Previews */}
          <div className="space-y-3">
            {(channel === 'both' || channel === 'syndicate') && (
              <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-emerald-300 flex items-center gap-1.5">
                    <Share2 className="h-3.5 w-3.5" />
                    GGD Syndicate WhatsApp Status Hook
                  </span>
                  <button
                    type="button"
                    onClick={() => copyText(idea.syndicateHook, 'hook', 'Syndicate hook')}
                    className="min-h-[34px] px-2.5 rounded-lg border border-white/10 bg-white/[0.04] hover:bg-white/[0.09] text-xs font-medium text-slate-200 inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                  >
                    {copiedField === 'hook' ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                    {copiedField === 'hook' ? 'Copied' : 'Copy Hook'}
                  </button>
                </div>
                <p className="text-xs sm:text-sm text-slate-200 leading-relaxed">
                  &ldquo;{idea.syndicateHook}&rdquo;
                </p>
              </div>
            )}

            {(channel === 'both' || channel === 'banner') && (
              <div className="rounded-xl border border-amber-400/20 bg-amber-500/[0.05] p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-amber-300 flex items-center gap-1.5">
                    <Megaphone className="h-3.5 w-3.5" />
                    GGD Banner Ad Headline &amp; Offer
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      copyText(
                        `${idea.bannerAdHeadline}\n${idea.bannerAdOffer}`,
                        'headline',
                        'Banner headline'
                      )
                    }
                    className="min-h-[34px] px-2.5 rounded-lg border border-white/10 bg-white/[0.04] hover:bg-white/[0.09] text-xs font-medium text-slate-200 inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                  >
                    {copiedField === 'headline' ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                    {copiedField === 'headline' ? 'Copied' : 'Copy Ad Copy'}
                  </button>
                </div>
                <p className="text-sm font-semibold text-white leading-snug">
                  {idea.bannerAdHeadline}
                </p>
                <p className="text-xs text-amber-200/80">
                  Offer line: {idea.bannerAdOffer}
                </p>
              </div>
            )}
          </div>

          {/* Primary Launch Actions */}
          <div className="pt-1 flex flex-col sm:flex-row gap-2.5">
            {(channel === 'both' || channel === 'syndicate') && (
              <button
                type="button"
                onClick={handleLaunchSyndicate}
                className="flex-1 min-h-[46px] px-4 py-2.5 rounded-xl bg-gradient-to-r from-emerald-500 to-emerald-600 hover:from-emerald-400 hover:to-emerald-500 text-slate-950 font-bold text-xs sm:text-sm inline-flex items-center justify-center gap-2 transition-all cursor-pointer shadow-lg shadow-emerald-950/50"
              >
                <Share2 className="h-4 w-4" />
                Launch Syndicate Campaign
                <ArrowUpRight className="h-4 w-4" />
              </button>
            )}

            {(channel === 'both' || channel === 'banner') && (
              <button
                type="button"
                onClick={handleLaunchBannerAd}
                className="flex-1 min-h-[46px] px-4 py-2.5 rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 text-slate-950 font-bold text-xs sm:text-sm inline-flex items-center justify-center gap-2 transition-all cursor-pointer shadow-lg shadow-amber-950/40"
              >
                <Megaphone className="h-4 w-4" />
                Launch Banner Ad
                <ArrowUpRight className="h-4 w-4" />
              </button>
            )}

            <button
              type="button"
              onClick={handleCopyFullBrief}
              className="min-h-[46px] px-4 py-2.5 rounded-xl border border-white/15 bg-white/[0.04] hover:bg-white/[0.09] text-slate-100 font-semibold text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              {copiedField === 'brief' ? <Check className="h-4 w-4 text-emerald-400" /> : <Copy className="h-4 w-4" />}
              {copiedField === 'brief' ? 'Copied Brief' : 'Copy Brief'}
            </button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default PromoteHiddenBusinessModal;
