import React, { useEffect } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Megaphone, ExternalLink, Share2 } from 'lucide-react';
import AnimatedBannerCreative from '@/components/AnimatedBannerCreative';
import ExpandablePostText from './ExpandablePostText';
import { AD_FORMAT_MAP, normalizeAdAnimationType } from '@/lib/adAnimation';
import { trackAdClick, trackAdEngagement, trackAdImpression } from '@/lib/adTracking';

interface Props { ad: any; currentUserId?: string | null }

function safeDestinationUrl(rawUrl: unknown): string {
  if (typeof rawUrl !== 'string') return '/';
  const trimmed = rawUrl.trim();
  if (/^https?:\/\//i.test(trimmed) || trimmed.startsWith('/')) return trimmed;
  return '/';
}

/** Active Banner Adverts rendered as clearly-labelled sponsored feed posts.
 *  Reuses the existing `ads` table plus its impression/click counters. */
const SponsoredAdCard: React.FC<Props> = ({ ad }) => {
  const animType = normalizeAdAnimationType(ad.animation_type);
  const isInteractiveRichMedia = animType !== 'none' && animType !== 'pulse_glow';
  const formatDef = AD_FORMAT_MAP[animType];

  useEffect(() => {
    void trackAdImpression(ad.id, ad.impressions, 'feed');
  }, [ad.id]);

  const handleEngagement = (event: Parameters<typeof trackAdEngagement>[1]) => {
    void trackAdEngagement(ad.id, event, 'feed');
  };

  const open = () => {
    void trackAdClick(ad.id, ad.clicks);
    const dest = safeDestinationUrl(ad.target_url);
    window.open(dest, dest.startsWith('/') ? '_self' : '_blank', 'noopener,noreferrer');
  };

  const handleShare = () => {
    const dest = safeDestinationUrl(ad.target_url);
    const shareText = `Check out "${ad.title}" on GGD Ad Network`;
    if (navigator.share) {
      navigator.share({ title: ad.title, text: ad.description || shareText, url: dest }).catch(() => {});
    } else {
      window.open(`https://wa.me/?text=${encodeURIComponent(`${shareText}\n${dest}`)}`, '_blank', 'noopener,noreferrer');
    }
  };

  const hasAnimatedCreative = animType !== 'none';

  return (
    <Card className="border-2 border-orange-500/40 bg-gradient-to-br from-orange-500/[0.05] via-amber-500/[0.02] to-transparent shadow-sm overflow-hidden rounded-xl">
      <CardContent className="p-0">
        <div className="px-3 pt-3 pb-2 flex items-center gap-2.5">
          <div className="h-9 w-9 rounded-xl bg-gradient-to-br from-orange-500 to-red-600 flex items-center justify-center shrink-0">
            <Megaphone className="h-4 w-4 text-white" />
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <p className="font-bold text-[13px] truncate">{ad.title}</p>
              <span className="text-[9px] font-black px-2 py-0.5 rounded-full bg-orange-500/15 text-orange-600 shrink-0">SPONSORED</span>
              {isInteractiveRichMedia && (
                <span className="text-[9px] font-bold px-2 py-0.5 rounded-full bg-slate-900/10 dark:bg-white/10 text-foreground shrink-0">
                  {formatDef.shortLabel}
                </span>
              )}
            </div>
            <p className="text-[11px] text-muted-foreground">Advertisement · GGD Ad Network</p>
          </div>
        </div>
        {ad.description && (
          <div className="px-3 pb-2">
            <ExpandablePostText
              key={`ad-${ad.id}`}
              itemKey={`ad-${ad.id}`}
              text={ad.description}
              maxChars={200}
              maxLines={3}
              className="text-[14px] leading-snug whitespace-pre-wrap break-words"
            />
          </div>
        )}
        {(ad.image_url || hasAnimatedCreative) && (
          isInteractiveRichMedia ? (
            <div className="block w-full bg-slate-950/[0.03] dark:bg-black/20 p-1 sm:p-2 overflow-hidden">
              <AnimatedBannerCreative
                ad={ad}
                onEngagement={handleEngagement}
                onCtaClick={(e) => {
                  e.stopPropagation();
                  open();
                }}
              />
            </div>
          ) : (
            <div
              onClick={open}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  open();
                }
              }}
              role="button"
              tabIndex={0}
              className="block w-full cursor-pointer bg-slate-950/[0.03] dark:bg-black/20 p-1 sm:p-2 overflow-hidden focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500"
            >
              <AnimatedBannerCreative
                ad={ad}
                onEngagement={handleEngagement}
                onCtaClick={(e) => {
                  e.stopPropagation();
                  open();
                }}
              />
            </div>
          )
        )}
        <div className="p-3 grid grid-cols-2 gap-2">
          <Button onClick={open} className="h-11 rounded-xl bg-gradient-to-r from-orange-500 to-red-600 font-bold text-xs">
            <ExternalLink className="h-4 w-4 mr-1.5" /> Learn more
          </Button>
          <Button
            onClick={handleShare}
            variant="outline"
            className="h-11 rounded-xl font-bold text-xs"
          >
            <Share2 className="h-4 w-4 mr-1.5" /> Share
          </Button>
        </div>
      </CardContent>
    </Card>
  );
};

export default SponsoredAdCard;
