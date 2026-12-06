import React, { useEffect, useRef } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Megaphone, ExternalLink, Share2 } from 'lucide-react';
import AnimatedBannerCreative from '@/components/AnimatedBannerCreative';
import ExpandablePostText from './ExpandablePostText';

interface Props { ad: any; currentUserId?: string | null }

/** Active Banner Adverts rendered as clearly-labelled sponsored feed posts.
 *  Reuses the existing `ads` table plus its impression/click counters. */
const SponsoredAdCard: React.FC<Props> = ({ ad }) => {
  const logged = useRef(false);

  useEffect(() => {
    if (logged.current) return;
    logged.current = true;
    supabase.from('ads').update({ impressions: (ad.impressions || 0) + 1 }).eq('id', ad.id).then(() => {});
    supabase.from('ad_events').insert({ ad_id: ad.id, event_type: 'impression' }).then(() => {});
  }, [ad.id]);

  const handleEngagement = (event: string) => {
    supabase.from('ad_events').insert({ ad_id: ad.id, event_type: event }).then(() => {});
  };

  const open = async () => {
    await supabase.from('ads').update({ clicks: (ad.clicks || 0) + 1 }).eq('id', ad.id);
    await supabase.from('ad_events').insert({ ad_id: ad.id, event_type: 'click' });
    window.open(ad.target_url, '_blank', 'noopener,noreferrer');
  };

  const handleShare = () => {
    const shareText = `Check out "${ad.title}" on GGD Ad Network`;
    if (navigator.share) {
      navigator.share({ title: ad.title, text: ad.description || shareText, url: ad.target_url }).catch(() => {});
    } else {
      window.open(`https://wa.me/?text=${encodeURIComponent(`${shareText}\n${ad.target_url}`)}`, '_blank');
    }
  };

  const hasAnimatedCreative = Boolean(ad.animation_type && ad.animation_type !== 'none');

  return (
    <Card className="border-2 border-orange-500/40 bg-gradient-to-br from-orange-500/[0.05] via-amber-500/[0.02] to-transparent shadow-sm overflow-hidden rounded-xl">
      <CardContent className="p-0">
        <div className="px-3 pt-3 pb-2 flex items-center gap-2.5">
          <div className="h-9 w-9 rounded-xl bg-gradient-to-br from-orange-500 to-red-600 flex items-center justify-center">
            <Megaphone className="h-4 w-4 text-white" />
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-1.5">
              <p className="font-bold text-[13px] truncate">{ad.title}</p>
              <span className="text-[9px] font-black px-2 py-0.5 rounded-full bg-orange-500/15 text-orange-600 shrink-0">SPONSORED</span>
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
            <AnimatedBannerCreative ad={ad} onEngagement={handleEngagement} />
          </div>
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
