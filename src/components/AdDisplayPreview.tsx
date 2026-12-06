import React, { useState, useEffect } from 'react';
import { Card, CardContent } from "@/components/ui/card";
import { supabase } from "@/integrations/supabase/client";
import defaultAdImg from "@/assets/default-ad.jpg";
import { Sparkles, MousePointerClick, Megaphone, ExternalLink, ArrowRight } from "lucide-react";
import AnimatedBannerCreative from "@/components/AnimatedBannerCreative";
import { AdAnimationEngagement, AD_FORMAT_MAP, normalizeAdAnimationType } from "@/lib/adAnimation";
import { trackAdClick, trackAdEngagement, trackAdImpression } from "@/lib/adTracking";

export interface AdRecord {
  id?: string;
  title: string;
  description?: string;
  image_url?: string;
  target_url?: string;
  impressions?: number;
  clicks?: number;
  animation_type?: string | null;
  creative_meta?: unknown;
}

const DEFAULT_AD: AdRecord = {
  id: 'default-ggd-ad',
  title: 'Promote Your Business',
  description: 'Reach thousands of verified shoppers & businesses on GGD Ad Network',
  image_url: defaultAdImg,
  target_url: '/',
};

function getSafeDestination(rawUrl?: string): string {
  if (!rawUrl || typeof rawUrl !== 'string') return '/';
  const trimmed = rawUrl.trim();
  if (/^https?:\/\//i.test(trimmed) || trimmed.startsWith('/')) return trimmed;
  return '/';
}

const AdDisplayPreview: React.FC = () => {
  const [ads, setAds] = useState<AdRecord[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [template, setTemplate] = useState<'classic' | 'creative' | 'interactive'>('classic');
  const [fade, setFade] = useState(true);

  useEffect(() => {
    const fetchAds = async () => {
      const now = new Date().toISOString();
      const { data } = await supabase
        .from('ads')
        .select('*')
        .eq('is_active', true)
        .or(`expires_at.is.null,expires_at.gt.${now}`)
        .limit(10);
      setAds((data && data.length > 0) ? data : [DEFAULT_AD]);
    };
    fetchAds();

    supabase
      .from('app_settings')
      .select('value')
      .eq('key', 'ad_display_template')
      .maybeSingle()
      .then(({ data }) => {
        const v = (data?.value || 'classic') as any;
        if (['classic', 'creative', 'interactive'].includes(v)) setTemplate(v);
      });
  }, []);

  useEffect(() => {
    if (ads.length <= 1) return;
    const interval = setInterval(() => {
      setFade(false);
      setTimeout(() => {
        setCurrentIndex(prev => (prev + 1) % ads.length);
        setFade(true);
      }, 350);
    }, 7000);
    return () => clearInterval(interval);
  }, [ads.length]);

  const ad = ads[currentIndex] || DEFAULT_AD;

  // Log impression once per ad per session
  useEffect(() => {
    void trackAdImpression(ad?.id, ad?.impressions, 'display_preview');
  }, [ad?.id]);

  const handleAdClick = () => {
    void trackAdClick(ad?.id, ad?.clicks);
  };

  const handleEngagement = (event: AdAnimationEngagement) => {
    void trackAdEngagement(ad?.id, event, 'display_preview');
  };

  const targetUrl = getSafeDestination(ad.target_url);
  const isExternal = targetUrl.startsWith('http://') || targetUrl.startsWith('https://');
  const animType = normalizeAdAnimationType(ad.animation_type);
  const isInteractiveRichMedia = animType !== 'none' && animType !== 'pulse_glow';
  const formatDef = AD_FORMAT_MAP[animType];

  const handleCtaNavigation = (e: React.SyntheticEvent) => {
    e.stopPropagation();
    handleAdClick();
    window.open(targetUrl, isExternal ? '_blank' : '_self', 'noopener,noreferrer');
  };

  if (ads.length === 0) return null;

  const wrapClass = `transition-opacity duration-500 ${fade ? 'opacity-100' : 'opacity-0'}`;

  const renderCreativeMedia = () => {
    if (animType !== 'none') {
      return (
        <div className="w-full bg-slate-950/[0.03] dark:bg-black/30 flex items-center justify-center p-2 sm:p-3 overflow-hidden">
          <AnimatedBannerCreative
            ad={ad}
            onEngagement={handleEngagement}
            onCtaClick={handleCtaNavigation}
          />
        </div>
      );
    }

    if (ad.image_url) {
      return (
        <a
          href={targetUrl}
          target={isExternal ? "_blank" : "_self"}
          rel="noopener noreferrer"
          onClick={handleAdClick}
          className="w-full bg-slate-950/[0.03] dark:bg-black/30 flex items-center justify-center p-2 sm:p-3 overflow-hidden group"
        >
          <img
            loading="lazy"
            src={ad.image_url}
            alt={ad.title || 'Sponsored Banner Advert'}
            className="w-full h-auto max-h-[480px] object-contain block mx-auto rounded-lg group-hover:scale-[1.01] transition-transform duration-300"
          />
        </a>
      );
    }

    return null;
  };

  if (template === 'creative') {
    return (
      <Card className={`overflow-hidden border border-orange-500/30 bg-card shadow-lg hover:shadow-xl transition-all ${wrapClass}`}>
        <CardContent className="p-0">
          <div className="block relative">
            {/* Header Sponsored Badge */}
            <a
              href={targetUrl}
              target={isExternal ? "_blank" : "_self"}
              rel="noopener noreferrer"
              onClick={handleAdClick}
              className="px-3.5 py-2.5 flex items-center justify-between bg-gradient-to-r from-orange-500/10 via-amber-500/5 to-transparent border-b border-border/60 group"
            >
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="bg-gradient-to-r from-orange-500 to-red-500 text-white text-[9px] font-black px-2 py-0.5 rounded-full flex items-center gap-1 shadow-sm">
                  <Sparkles className="h-2.5 w-2.5" /> SPONSORED BANNER ADVERT
                </span>
                {isInteractiveRichMedia && (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-background/80 border border-border/60 text-foreground">
                    {formatDef.shortLabel}
                  </span>
                )}
              </div>
              <div className="text-[10px] font-bold text-orange-600 dark:text-orange-400 flex items-center gap-1 group-hover:underline">
                Explore <ExternalLink className="h-2.5 w-2.5" />
              </div>
            </a>

            {renderCreativeMedia()}

            {/* Content & Action Bar */}
            <a
              href={targetUrl}
              target={isExternal ? "_blank" : "_self"}
              rel="noopener noreferrer"
              onClick={handleAdClick}
              className="p-3.5 sm:p-4 bg-gradient-to-b from-transparent to-muted/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-t border-border/50 group"
            >
              <div className="min-w-0 flex-1">
                <h3 className="font-black text-sm text-foreground truncate group-hover:text-orange-600 transition-colors">
                  {ad.title}
                </h3>
                {ad.description && (
                  <p className="text-xs text-muted-foreground mt-0.5 line-clamp-2 leading-relaxed">
                    {ad.description}
                  </p>
                )}
              </div>
              <div className="shrink-0 flex items-center">
                <span className="inline-flex items-center gap-1.5 bg-gradient-to-r from-orange-500 to-red-600 text-white text-xs font-bold px-4 py-2 rounded-xl shadow-sm group-hover:shadow-md transition-all">
                  Visit Sponsor <ArrowRight className="h-3.5 w-3.5 group-hover:translate-x-0.5 transition-transform" />
                </span>
              </div>
            </a>
          </div>
        </CardContent>
      </Card>
    );
  }

  if (template === 'interactive') {
    return (
      <Card className={`overflow-hidden border border-orange-500/40 bg-card shadow-md hover:shadow-xl hover:-translate-y-0.5 transition-all ${wrapClass}`}>
        <CardContent className="p-0">
          <div className="block">
            <a
              href={targetUrl}
              target={isExternal ? "_blank" : "_self"}
              rel="noopener noreferrer"
              onClick={handleAdClick}
              className="px-3.5 py-2 flex items-center justify-between bg-muted/40 border-b border-border/60 group"
            >
              <div className="flex items-center gap-1.5">
                <Megaphone className="h-3.5 w-3.5 text-orange-600" />
                <span className="text-[10px] font-black uppercase tracking-wider text-orange-600">
                  Sponsored Banner
                </span>
                {isInteractiveRichMedia && (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-orange-500/10 text-orange-600">
                    {formatDef.shortLabel}
                  </span>
                )}
              </div>
              <div className="h-6 w-6 rounded-full bg-orange-500/10 grid place-items-center">
                <MousePointerClick className="h-3.5 w-3.5 text-orange-600 group-hover:scale-110 transition-transform" />
              </div>
            </a>

            {renderCreativeMedia()}

            <a
              href={targetUrl}
              target={isExternal ? "_blank" : "_self"}
              rel="noopener noreferrer"
              onClick={handleAdClick}
              className="block group"
            >
              <div className="p-3 bg-gradient-to-r from-orange-50/50 to-red-50/50 dark:from-orange-950/20 dark:to-red-950/20 border-t border-border/50">
                <h3 className="font-black text-xs sm:text-sm text-foreground truncate">{ad.title}</h3>
                {ad.description && <p className="text-[11px] text-muted-foreground line-clamp-1 mt-0.5">{ad.description}</p>}
              </div>
              <div className="bg-gradient-to-r from-orange-500 to-red-500 px-3 py-1.5 text-center text-[10px] text-white font-bold tracking-wide flex items-center justify-center gap-1">
                Tap to explore sponsor advert · GGD Ad Network <ArrowRight className="h-3 w-3" />
              </div>
            </a>
          </div>
        </CardContent>
      </Card>
    );
  }

  // classic (default)
  return (
    <Card className={`overflow-hidden border border-border bg-card shadow-sm hover:shadow-md transition-all ${wrapClass}`}>
      <CardContent className="p-0">
        <div className="block">
          <a
            href={targetUrl}
            target={isExternal ? "_blank" : "_self"}
            rel="noopener noreferrer"
            onClick={handleAdClick}
            className="px-3 py-1.5 flex items-center justify-between bg-muted/40 border-b border-border/50 text-[10px]"
          >
            <span className="font-black uppercase tracking-wider text-orange-600 flex items-center gap-1">
              <Megaphone className="h-3 w-3" /> Sponsored Advert
            </span>
            <span className="text-muted-foreground font-medium">
              {isInteractiveRichMedia ? `${formatDef.shortLabel} · GGD Ad Network` : 'GGD Ad Network'}
            </span>
          </a>

          {renderCreativeMedia()}

          <a
            href={targetUrl}
            target={isExternal ? "_blank" : "_self"}
            rel="noopener noreferrer"
            onClick={handleAdClick}
            className="block group"
          >
            <div className="p-3 border-t border-border/50 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="min-w-0 flex-1">
                <h3 className="font-bold text-xs sm:text-sm text-foreground truncate group-hover:text-orange-600 transition-colors">
                  {ad.title}
                </h3>
                {ad.description && (
                  <p className="text-[11px] text-muted-foreground mt-0.5 line-clamp-1">
                    {ad.description}
                  </p>
                )}
              </div>
              <div className="shrink-0 flex items-center gap-1 text-[11px] font-semibold text-orange-600 dark:text-orange-400 group-hover:underline">
                View Advert <ExternalLink className="h-3 w-3" />
              </div>
            </div>
            <div className="bg-muted/70 px-2 py-1 text-center text-[9px] text-muted-foreground border-t border-border/40">
              Official Advertisement · Verified on GGD Ad Network
            </div>
          </a>
        </div>
      </CardContent>
    </Card>
  );
};

export default AdDisplayPreview;
