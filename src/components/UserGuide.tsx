import React, { useMemo, useState, useEffect } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import {
  Search, ChevronDown, Megaphone, Building2, Store, Users,
  Sparkles, Wallet, BarChart3, MessageCircle, CreditCard, BookOpen,
  CheckCircle2, Circle, Image as ImageIcon, ArrowRight,
  Download, Play, Eye, BellRing, ShieldCheck, Layers, PhoneCall, Music
} from 'lucide-react';
import guideHero from '@/assets/guide-hero.jpg';
import flyerYtBoost from '@/assets/images/flyer_yt_boost_1789298427901.jpg';
import flyerGuideGrowth from '@/assets/images/flyer_guide_growth_1789298441003.jpg';
import flyerGuideTasks from '@/assets/images/flyer_guide_tasks_1789298456727.jpg';
import flyerGuideSyndicate from '@/assets/images/flyer_guide_syndicate_1789298469399.jpg';
import flyerGuideBannerAds from '@/assets/images/flyer_guide_bannerads_1789298482554.jpg';
import { supabase } from '@/integrations/supabase/client';
import { guideService } from '@/services/guideService';
import { playRewardSound } from '@/lib/soundEffects';
import { toast } from 'sonner';
import YouTubeEmbed from '@/components/YouTubeEmbed';
import { YouTubeLogo } from '@/components/icons/YouTubeLogo';
import { useFeatureToggles } from '@/hooks/useFeatureToggles';
import { useVerifiedBusinessAccess } from '@/hooks/useVerifiedBusinessAccess';

interface GuideSection {
  title: string;
  badge: string;
  icon: React.ReactNode;
  keywords: string;
  videoSection?: string;
  actionTab?: string;
  actionLabel?: string;
  flyerUrl?: string;
  flyerCaption?: string;
  content: React.ReactNode;
}

const getSections = (
  isEnabled: (key: string) => boolean,
  canAccessBusinessInside: boolean
): GuideSection[] => {
  const list: GuideSection[] = [];

  // 1. Getting Started
  list.push({
    title: 'Start Here — How GGD Helps You Grow',
    badge: 'Getting Started',
    icon: <Sparkles className="h-5 w-5" />,
    keywords: 'welcome ggd ad network business growth marketing customers visibility discover get started',
    videoSection: 'guide_getting_started',
    actionTab: isEnabled('business_directory') ? 'directory' : 'syndicate',
    actionLabel: isEnabled('business_directory') ? 'Explore Business Directory' : 'Explore GGD Promotion',
    flyerUrl: flyerGuideGrowth,
    flyerCaption: 'Official GGD Business Growth & Multi-Channel Discovery Flyer',
    content: (
      <div className="space-y-3">
        <p><strong>GGD Ad Network</strong> is a digital business-growth and marketing platform that helps businesses get discovered, reach more customers, promote their products and services, and grow.</p>
        <p>The platform brings several growth channels together:</p>
        <ul className="list-disc space-y-2 pl-5">
          {isEnabled('business_directory') && (
            <li><strong>Get discovered:</strong> create a business presence in the Business Directory.</li>
          )}
          {isEnabled('products_services') && (
            <li><strong>Sell:</strong> showcase products and services.</li>
          )}
          {isEnabled('banner_ads') && (
            <li><strong>Get visibility:</strong> use GGD Banner Ads and eligible featured placements.</li>
          )}
          <li>
            <strong>Promote:</strong>{' '}
            {isEnabled('credit_tasks')
              ? 'use eligible Credit Tasks for community participation or the GGD Direct Team for managed promotion.'
              : 'work with the GGD Direct Team for managed promotion through the channels available for your campaign.'}
          </li>
          {isEnabled('youtube_boost') && (
            <li><strong>Boost Video:</strong> boost YouTube views, watch time hours, and channel subscribers.</li>
          )}
          {isEnabled('blog_creator') && (
            <li><strong>Create:</strong> use marketing tools such as AI Content Assistant.</li>
          )}
          {isEnabled('community_feed') && (
            <li><strong>Connect:</strong> use Community to build awareness and relationships.</li>
          )}
          <li><strong>Measure:</strong> use available analytics to understand results.</li>
        </ul>
        <div className="rounded-xl bg-orange-50 p-4 dark:bg-orange-950/20">
          <p className="font-semibold text-orange-950 dark:text-orange-200">Simple growth path</p>
          <p className="mt-1 text-orange-900 dark:text-orange-300">Get discovered → Create and promote → Reach customers → Grow</p>
        </div>
      </div>
    ),
  });
  // 2. YouTube Boost
  if (isEnabled('youtube_boost')) {
    list.push({
      title: 'Boost YouTube Views, Watch Hours & Subscribers — Video Growth Engine',
      badge: 'YouTube Boost',
      icon: <YouTubeLogo className="h-5 w-5" />,
      keywords: 'youtube boost video views watch hour watch hours subscribe subscribers channel monetization follow comment likes credits earn',
      videoSection: 'guide_youtube_boost',
      actionTab: 'tasks',
      actionLabel: 'Create YouTube Boost Task',
      flyerUrl: flyerYtBoost,
      flyerCaption: 'Official YouTube Boost & Watch Time Monetization Flyer',
      content: (
        <div className="space-y-3.5">
          <div className="rounded-xl bg-red-500/10 border border-red-500/25 p-3.5 space-y-2">
            <div className="flex items-center gap-2">
              <YouTubeLogo className="h-5 w-5" />
              <h4 className="font-black text-sm text-foreground">Accelerate Your Channel Monetization & Watch Time</h4>
            </div>
            <p className="text-xs text-foreground/90 leading-relaxed">
              Need <strong>4,000 Watch Hours</strong> and <strong>1,000 Subscribers</strong> for YouTube Partner monetization? GGD Ad Network connects you with real, active community members who watch, subscribe, like, and comment on your videos in exchange for promotional credits.
            </p>
          </div>

          <h4 className="font-bold text-sm text-foreground">How YouTube Video Boost Works:</h4>
          <ol className="list-decimal space-y-2.5 pl-5 text-xs sm:text-sm">
            <li>
              <strong>Fund with GGD Credits:</strong> Allocate your desired reward credits (e.g. 5–20 credits per person) and paste your YouTube Video or Channel link.
            </li>
            <li>
              <strong>Real In-Feed Watch Player:</strong> Promoters watch your video directly in the GGD Community Feed. The embedded player precisely tracks real elapsed playback seconds.
            </li>
            <li>
              <strong>Direct Channel Subscription Verification:</strong> When creators set a subscription goal, promoters 1-click the official <em>Subscribe to Channel</em> button, triggering YouTube's subscription confirmation dialog.
            </li>
            <li>
              <strong>Engagement Triggers:</strong> Real human views, long watch retention, likes, and genuine comments trigger YouTube's algorithmic recommendation feed (Suggested Videos & Browse features).
            </li>
          </ol>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
            <div className="bg-muted/40 p-3 rounded-xl border border-border/50 text-center">
              <Eye className="h-5 w-5 text-red-500 mx-auto mb-1" />
              <p className="font-bold text-xs text-foreground">Organic Views</p>
              <p className="text-[10.5px] text-muted-foreground mt-0.5">Real retention views tracked by YouTube</p>
            </div>
            <div className="bg-muted/40 p-3 rounded-xl border border-border/50 text-center">
              <Play className="h-5 w-5 text-orange-500 mx-auto mb-1" />
              <p className="font-bold text-xs text-foreground">Watch Hours</p>
              <p className="text-[10.5px] text-muted-foreground mt-0.5">Reach the 4K public watch hours milestone</p>
            </div>
            <div className="bg-muted/40 p-3 rounded-xl border border-border/50 text-center">
              <BellRing className="h-5 w-5 text-green-500 mx-auto mb-1" />
              <p className="font-bold text-xs text-foreground">Active Subscribers</p>
              <p className="text-[10.5px] text-muted-foreground mt-0.5">1-click direct subscribe action trigger</p>
            </div>
          </div>
        </div>
      ),
    });
  }

  // 3. Business Directory
  if (isEnabled('business_directory')) {
    list.push({
      title: 'Business Directory — Get Discovered',
      badge: 'Discovery',
      icon: <Building2 className="h-5 w-5" />,
      keywords: 'business directory listing discover profile storefront business page location contact',
      videoSection: 'guide_directory',
      actionTab: 'directory',
      actionLabel: 'Open Business Directory',
      flyerUrl: flyerGuideGrowth,
      flyerCaption: 'Business Profile & Directory Discovery Guide Flyer',
      content: (
        <div className="space-y-3">
          <p>The <strong>Business Directory</strong> is GGD's discovery layer. It helps people find businesses, products and services.</p>
          <ul className="list-disc space-y-2 pl-5">
            <li>Create and maintain your public business profile.</li>
            <li>Add your logo, description, location, contact details, WhatsApp and relevant links.</li>
            <li>Use your public business page as a destination you can share with customers.</li>
            <li>Keep business information accurate so people understand what you offer and how to reach you.</li>
          </ul>
          <p><strong>Think of it as your GGD business presence:</strong> people discover you first, then move to your products, services or contact options.</p>
        </div>
      ),
    });
  }

  // 4. Products & Services
  if (isEnabled('products_services')) {
    list.push({
      title: 'Products & Services — Show What You Sell',
      badge: 'Business',
      icon: <Store className="h-5 w-5" />,
      keywords: 'products marketplace services sell listing product service shop business',
      videoSection: 'guide_products',
      actionTab: 'my-business',
      actionLabel: 'Manage Products & Storefront',
      flyerUrl: flyerGuideGrowth,
      flyerCaption: 'Products & Services Catalog Showcase Flyer',
      content: (
        <div className="space-y-3">
          <p>Your business presence can showcase what you actually sell or provide.</p>
          <ul className="list-disc space-y-2 pl-5">
            <li><strong>Products:</strong> list products with useful details so customers can discover and evaluate them.</li>
            <li><strong>Services:</strong> present the services your business offers and how customers can contact you.</li>
            <li>Keep listings connected to the correct business profile so discovery leads back to your business.</li>
          </ul>
          <p>The goal is simple: <strong>visibility should lead somewhere useful.</strong></p>
        </div>
      ),
    });
  }

  // 5. Banner Ads & Interactive Rich Media
  if (isEnabled('banner_ads')) {
    list.push({
      title: 'Banner Ads & Interactive Rich Media — Buy Visibility Across GGD',
      badge: 'Advertising',
      icon: <Megaphone className="h-5 w-5" />,
      keywords: 'banner ads rich media 3d cube scratch reveal glitter swipe deck spin wheel parallax mini game advertising campaign impressions clicks ctr target url promote paid visibility',
      videoSection: 'guide_ads',
      actionTab: 'campaigns',
      actionLabel: 'Launch a Banner Campaign',
      flyerUrl: flyerGuideBannerAds,
      flyerCaption: 'GGD Commercial Banner Advertising Network Flyer',
      content: (
        <div className="space-y-3">
          <p><strong>GGD Banner Ads</strong> are the platform&apos;s commercial display advertising system, now powered by interactive HTML5 Rich Media creative formats.</p>
          <ol className="list-decimal space-y-2 pl-5">
            <li>Choose your creative format: Static Display, Interactive 3D Cube, Scratch-to-Reveal, Glitter Ad, or platform-enabled Rich Media experiences (such as Spin the Wheel, Swipe Deck, Tap &amp; Pop, 3D Parallax, and Expandable Banners).</li>
            <li>Set your headline, target URL, state/category targeting, duration, and placement options.</li>
            <li>Fund the campaign using your active GGD credits or wallet balance.</li>
            <li>Track impressions, clicks, interactive engagements, and CTR in real time.</li>
          </ol>
          <div className="rounded-xl border p-4 bg-muted/30">
            <p className="font-semibold text-foreground">Banner Ads ≠ Featured Slider</p>
            <p className="mt-1 text-sm text-muted-foreground">Banner Ads are paid advertising. The Featured Slider is an admin-managed featured-content, featured-business or announcement presentation system.</p>
          </div>
        </div>
      ),
    });
  }

  // 6. Featured Slider
  if (isEnabled('featured_slider')) {
    list.push({
      title: 'Featured Slider — Featured, Not Banner Advertising',
      badge: 'Featured',
      icon: <ImageIcon className="h-5 w-5" />,
      keywords: 'slider featured business update announcement placement slides admin',
      videoSection: 'guide_slider',
      flyerUrl: flyerGuideBannerAds,
      flyerCaption: 'Featured Slider & High-Impact Announcement Showcase Flyer',
      content: (
        <div className="space-y-3">
          <p>The <strong>Featured Slider</strong> is a separate presentation layer for featured updates, businesses, features or announcements selected by the platform.</p>
          <p>It should not be confused with buying a Banner Ad. Featured exposure follows the platform's applicable admin rules.</p>
        </div>
      ),
    });
  }

  // 7. Credit Tasks
  if (isEnabled('credit_tasks')) {
    list.push({
      title: 'Credit Tasks — Community Promotion & Earn-and-Spend',
      badge: 'Credits',
      icon: <CreditCard className="h-5 w-5" />,
      keywords: 'credit task youtube views watch time likes comments subscribers website visits shares reward credits earn promote',
      videoSection: 'guide_tasks',
      actionTab: 'tasks',
      actionLabel: 'Open Credit Tasks',
      flyerUrl: flyerGuideTasks,
      flyerCaption: 'Community Credit Tasks & Promotion Ecosystem Flyer',
      content: (
        <div className="space-y-3">
          <p><strong>Credit Tasks</strong> let a user or business fund a community promotion task using GGD credits. Other users complete the task and receive GGD credits as their reward.</p>
          <p>Task goals can include YouTube views, watch time, likes, comments, subscribers, website visits and social shares.</p>
          <div className="rounded-xl bg-muted/60 p-4">
            <p className="font-semibold text-foreground">The GGD credit loop</p>
            <p className="mt-1 text-sm text-muted-foreground">User A spends GGD credits → creates a promotion task → User B completes it → User B earns GGD credits → User B can use those credits for eligible GGD activities.</p>
          </div>
          <p className="text-sm font-medium text-orange-600 dark:text-orange-400">Important: Credit Tasks and Direct Team managed promotions are different services.</p>
        </div>
      ),
    });
  }

  // 8. Direct Team managed promotion (Core)
  list.push({
    title: 'Direct Team — Managed Promotion Network',
    badge: 'Promoters',
    icon: <Users className="h-5 w-5" />,
    keywords: isEnabled('syndicate_non_whatsapp_channels')
      ? 'direct team managed promotion campaign whatsapp social channels proof earnings payout'
      : 'direct team managed promotion campaign whatsapp status groups channels proof earnings payout',
    videoSection: 'guide_syndicate',
    actionTab: 'syndicate',
    actionLabel: 'Open Direct Team',
    flyerUrl: flyerGuideSyndicate,
    flyerCaption: 'GGD Direct Team Managed Promotion Guide',
    content: (
      <div className="space-y-3">
        <p><strong>GGD Direct Team</strong> is the managed promotion service within the wider advertising network. Businesses submit campaign requirements, and the team coordinates promotional delivery through the channels available for that campaign.</p>
        <ol className="list-decimal space-y-2 pl-5">
          <li>A business submits a managed promotion request and reviews the campaign details.</li>
          <li>The GGD Direct Team coordinates the approved promotional activity.</li>
          <li>
            {isEnabled('syndicate_non_whatsapp_channels')
              ? 'The team carries out the agreed promotion through the selected supported channel.'
              : 'The team carries out the agreed WhatsApp or community promotion where selected and available.'}
          </li>
          <li>Delivery evidence is submitted or recorded where the campaign requires it.</li>
          <li>The campaign is reviewed against its stated requirements and payment is handled according to the agreed terms.</li>
        </ol>
        {isEnabled('credit_tasks') && (
          <div className="rounded-xl border p-4 bg-muted/30">
            <p className="font-semibold text-foreground">Two separate economies</p>
            <p className="mt-1 text-sm text-muted-foreground">GGG Credits and any cash campaign earnings are separate balances. Check the relevant wallet for its available balance, eligibility and transaction status.</p>
          </div>
        )}
      </div>
    ),
  });

  // 9. Blog Creator
  if (isEnabled('blog_creator')) {
    list.push({
      title: 'Blog Creator & AI Drafter — Create Marketing Content',
      badge: 'VIP Marketing Tools',
      icon: <BookOpen className="h-5 w-5" />,
      keywords: 'blog content ai blog article content writing advertisement marketing funnel create edit save publish vip premium',
      videoSection: 'guide_blog',
      actionTab: 'feed',
      actionLabel: 'Open Blog Creator',
      flyerUrl: flyerGuideGrowth,
      flyerCaption: 'AI Content Assistant Editorial Content & SEO Marketing Flyer',
      content: (
        <div className="space-y-3">
          <p>The <strong>Blog Creator & AI Drafter</strong> is GGD's premier content broadcasting suite for VIP members. It turns your business expertise and products into engaging, search-optimized editorial articles.</p>
          <ul className="list-disc space-y-2 pl-5">
            <li>Generate rich structured blog articles with Gemini AI assistance.</li>
            <li>Select curated royalty-free covers or upload your own high-res photography.</li>
            <li>Add structured headings, body sections, image illustrations, and author notes.</li>
            <li>Broadcast your published articles directly to the Community Feed and your business storefront.</li>
          </ul>
          <p><strong>VIP Exclusive:</strong> Blog creation is available to Premium VIP members and platform administrators.</p>
        </div>
      ),
    });
  }

  // 10. Community
  if (isEnabled('community_feed')) {
    list.push({
      title: 'Community & Universal Sharing — Build Awareness & Relationships',
      badge: 'Community',
      icon: <MessageCircle className="h-5 w-5" />,
      keywords: 'community feed posts comments reactions hashtags share universal sharing whatsapp social photos video businesses',
      videoSection: 'guide_community',
      actionTab: 'feed',
      actionLabel: 'Open Community Feed',
      flyerUrl: flyerGuideTasks,
      flyerCaption: 'GGD Community Feed & Social Engagement Flyer',
      content: (
        <div className="space-y-3">
          <p>The <strong>Community</strong> is GGD&apos;s social and distribution layer.</p>
          <ul className="list-disc space-y-2 pl-5">
            <li>Create posts and share relevant links, images and supported video content.</li>
            <li>Use <strong>Universal Share</strong> on any post or article to trigger your device share sheet or share directly to WhatsApp, Facebook, X, or Telegram.</li>
            <li>Use hashtags to improve discovery, and react or comment to engage with members and businesses.</li>
          </ul>
        </div>
      ),
    });
  }

  // 11. GGG Credits
  if (isEnabled('credit_tasks') || isEnabled('task_wallet')) {
    list.push({
      title: 'GGG Credits — Your Internal Platform Currency',
      badge: 'Wallet',
      icon: <Wallet className="h-5 w-5" />,
      keywords: 'ggg credits wallet earn spend buy transfer tasks promotion internal currency',
      videoSection: 'guide_wallet',
      actionTab: 'wallet',
      actionLabel: 'Open Wallet Hub',
      flyerUrl: flyerGuideTasks,
      flyerCaption: 'GGG Credits Economy & Internal Currency Flow Flyer',
      content: (
        <div className="space-y-3">
          <p><strong>GGG credits</strong> are the internal platform currency used for eligible GGD activities.</p>
          <p>Users may earn or obtain credits and spend them on eligible promotion, advertising or marketing features according to active platform rules.</p>
          <p>Credit balances are separate from any <strong>cash campaign earnings</strong>.</p>
        </div>
      ),
    });
  }

  // 12. Analytics
  if (isEnabled('marketing_apps_marketplace')) {
    list.push({
      title: 'Analytics & Marketing Tools — Understand Your Results',
      badge: 'Insights',
      icon: <BarChart3 className="h-5 w-5" />,
      keywords: 'analytics impressions clicks ctr performance campaign results tracking insights apps',
      videoSection: 'guide_apps',
      actionTab: 'growth',
      actionLabel: 'View Business Growth Score',
      flyerUrl: flyerGuideBannerAds,
      flyerCaption: 'Marketing Telemetry, Analytics & CTR Tracking Flyer',
      content: (
        <div className="space-y-3">
          <p>Marketing is more useful when you can see what happened after you promoted something.</p>
          <ul className="list-disc space-y-2 pl-5">
            <li>Review available ad impressions and clicks.</li>
            <li>Use CTR and other campaign information where available.</li>
            <li>Review relevant promotion/content activity and results.</li>
            <li>Use what you learn to improve the next campaign or piece of content.</li>
          </ul>
        </div>
      ),
    });
  }

  // 12B. Business Verification & Business Management
  if (isEnabled('storefronts') || isEnabled('business_directory')) {
    list.push({
      title: 'Business Verification & Business Management Workspace',
      badge: 'Business Management',
      icon: <ShieldCheck className="h-5 w-5" />,
      keywords: 'verify business verification nin cac business management storefront products services vixora copilot activated',
      actionTab: 'my-business',
      actionLabel: 'Open Business Management',
      flyerUrl: flyerGuideGrowth,
      flyerCaption: 'Verified Business Management & Storefront Tools Flyer',
      content: (
        <div className="space-y-3">
          <p>Open <strong>My Business</strong> to manage your public business profile, products, services, storefront link, and commercial promotions in one workspace.</p>
          <ul className="list-disc space-y-2 pl-5">
            <li><strong>Activate &amp; Verify:</strong> Complete account activation and submit your <strong>NIN or CAC</strong> inside Business Management to earn your Verified Business badge.</li>
            <li><strong>Unlock Full Management:</strong> Verified businesses unlock unlimited Product &amp; Service listings, Storefront customization, Performance Analytics, and Vixora AI Business Copilot.</li>
            <li><strong>Unified Profile Location:</strong> Your general user profile location automatically powers your business location and local discovery.</li>
          </ul>
        </div>
      ),
    });
  }

  // 12C. Verified Business Exclusive: The Business Inside Your Business
  if (canAccessBusinessInside) {
    list.push({
      title: 'The Business Inside Your Business — 18-Sector Naira Revenue Lab',
      badge: 'Verified Business',
      icon: <Layers className="h-5 w-5" />,
      keywords: 'business inside your business hidden revenue simulator naira 18 industries direct team banner ads verified business management',
      actionTab: 'business-inside',
      actionLabel: 'Open Revenue Lab',
      flyerUrl: flyerGuideGrowth,
      flyerCaption: 'The Business Inside Your Business — Verified Business Revenue Lab',
      content: (
        <div className="space-y-3">
          <p>Exclusively unlocked for <strong>activated &amp; verified businesses</strong> inside <strong>My Business (Business Management) → Business Inside</strong> and <strong>Business Growth</strong>.</p>
          <ul className="list-disc space-y-2 pl-5">
            <li><strong>Searchable 18-Industry Playbook:</strong> Browse all 18 GGD Ad Network sectors (from Agriculture and Automobile to POS &amp; Fintech and Technology &amp; IT), each pre-populated with 3–4 realistic Nigerian hidden revenue streams.</li>
            <li><strong>Interactive Naira (₦) Simulator:</strong> Adjust customer volume, unit pricing (₦), and net operating margin sliders to estimate monthly gross revenue, net profit, annual upside, and payback time.</li>
            <li><strong>Promote through GGD Direct Team &amp; Banner Ads:</strong> Open the promotion modal on any opportunity to copy ready-made WhatsApp hooks and banner headlines or launch directly into available Direct Team and Banner Ad campaigns.</li>
          </ul>
        </div>
      ),
    });
  }

  // 12D. GGD Inbox, Social Link Previews, Calls & Online Navigator
  if (isEnabled('chat_and_calls') || isEnabled('nav_inbox')) {
    list.push({
      title: 'GGD Inbox, Rich Link Previews, Voice/Video Calls & Online Navigator',
      badge: 'Messaging & Calls',
      icon: <PhoneCall className="h-5 w-5" />,
      keywords: 'inbox chat edit message copy link preview url voice video call history missed dialed online navigator offline settings',
      actionTab: 'inbox',
      actionLabel: 'Open GGD Inbox',
      content: (
        <div className="space-y-3">
          <p>Stay connected with buyers, promoters, and partners using GGD&apos;s real-time messaging and calling suite.</p>
          <ul className="list-disc space-y-2 pl-5">
            <li><strong>Edit &amp; Copy Chat Messages:</strong> Edit your sent messages anytime or copy any message or code snippet cleanly on mobile and desktop.</li>
            <li><strong>Social Link Previews:</strong> Any URL shared in chat automatically renders as a compact, mobile-safe social preview card without overflowing your screen.</li>
            <li><strong>Call History Accuracy:</strong> <em>Dialed Calls</em> track calls you placed, while <em>Missed Calls</em> notify you when someone called and you couldn&apos;t pick up.</li>
            <li><strong>Online Navigator:</strong> See when contacts are online in real time, and control your online/offline visibility anytime in Profile Settings.</li>
          </ul>
        </div>
      ),
    });
  }

  // 12E. Nigerian Brand Jingle Studio (Feature-Gated)
  if (isEnabled('brand_jingle_studio')) {
    list.push({
      title: 'Brand Jingle Studio — Create Nigerian Promo Audio Jingles',
      badge: 'Audio Branding',
      icon: <Music className="h-5 w-5" />,
      keywords: 'jingle studio brand audio music nigerian beat promo radio whatsapp voiceover',
      actionTab: 'jingle-studio',
      actionLabel: 'Open Jingle Studio',
      content: (
        <div className="space-y-3">
          <p>Create audio branding and voice promo content to help your business stand out across the channels where you choose to share it.</p>
        </div>
      ),
    });
  }

  // 13. Account & Getting Help (Core)
  list.push({
    title: 'Account & Getting Help',
    badge: 'Support',
    icon: <CheckCircle2 className="h-5 w-5" />,
    keywords: 'account profile notifications security support help guide password mobile app install',
    videoSection: 'guide_profile',
    actionTab: 'support',
    actionLabel: 'Contact Support',
    flyerUrl: flyerGuideGrowth,
    flyerCaption: 'GGD Ad Network Help Center & Support Guide Flyer',
    content: (
      <div className="space-y-3">
        <ul className="list-disc space-y-2 pl-5">
          <li>Keep your business/profile information accurate.</li>
          <li>Watch notifications for account and campaign updates.</li>
          <li>Use a strong password and protect your credentials.</li>
          <li>Use the platform's support/help options when you need assistance.</li>
          <li>GGD is designed for mobile use and can be installed as a Progressive Web App when available.</li>
        </ul>
      </div>
    ),
  });

  return list;
};

const UserGuide = () => {
  const { isEnabled } = useFeatureToggles();
  const { canAccessBusinessInside } = useVerifiedBusinessAccess();
  const sections = useMemo(
    () => getSections(isEnabled, canAccessBusinessInside),
    [isEnabled, canAccessBusinessInside]
  );
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(0);
  const [userId, setUserId] = useState<string | null>(null);
  const [completedSteps, setCompletedSteps] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [togglingStep, setTogglingStep] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      setLoading(true);
      try {
        const { data: { user } } = await supabase.auth.getUser();
        if (user) {
          setUserId(user.id);
          const steps = await guideService.getCompletedSteps(user.id);
          setCompletedSteps(steps);
        }
      } catch (err) {
        console.warn("Failed to load user guide progress:", err);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const handleNavigate = (tab: string) => {
    window.dispatchEvent(new CustomEvent('ggd-nav', { detail: tab }));
  };

  const getSectionId = (title: string) => `guide_${title.toLowerCase().replace(/[^a-z0-9]/g, '_')}`;

  const toggleSectionCompleted = async (title: string) => {
    const stepId = getSectionId(title);
    const isCompleted = completedSteps.includes(stepId);
    const nextStatus = !isCompleted;

    setTogglingStep(stepId);
    // Optimistic UI update
    setCompletedSteps(prev =>
      nextStatus ? [...prev, stepId] : prev.filter(id => id !== stepId)
    );

    if (userId) {
      await guideService.setStepCompletion(userId, stepId, nextStatus);
    }

    if (nextStatus) {
      playRewardSound();
      toast.success("Section marked as read & completed!");
    }
    setTogglingStep(null);
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return sections;
    return sections.filter(s => `${s.title} ${s.badge} ${s.keywords}`.toLowerCase().includes(q));
  }, [query, sections]);

  const completedCount = sections.filter(s => completedSteps.includes(getSectionId(s.title))).length;
  const completionPercentage = Math.round((completedCount / sections.length) * 100);

  return (
    <div className="mx-auto w-full max-w-5xl space-y-5 pb-10">
      <Card className="overflow-hidden border-0 shadow-sm rounded-2xl">
        <div className="relative min-h-[240px] overflow-hidden">
          <img src={guideHero} alt="GGD Ad Network Guide" className="absolute inset-0 h-full w-full object-cover" />
          <div className="absolute inset-0 bg-black/60" />
          <div className="relative flex min-h-[240px] flex-col justify-end p-5 text-white sm:p-8">
            <div className="flex items-center gap-2 mb-2">
              <Badge className="bg-white/20 text-white hover:bg-white/30 font-bold">GGD Ad Network Guide</Badge>
              <Badge className="bg-orange-500 text-white font-bold">{completionPercentage}% Completed</Badge>
            </div>
            <h1 className="text-2xl font-black sm:text-4xl text-white tracking-tight">Welcome to GGD Ad Network</h1>
            <p className="mt-2 max-w-2xl text-sm sm:text-base text-white/95 font-medium leading-relaxed">
              Your comprehensive guide to getting discovered, promoting your business, reaching customers and growing with GGD.
            </p>
          </div>
        </div>
        <CardContent className="space-y-4 p-5 sm:p-6 bg-card">
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 p-4 rounded-xl bg-orange-500/10 border border-orange-500/20">
            <div className="flex items-center gap-3">
              <CheckCircle2 className="h-6 w-6 text-orange-600 dark:text-orange-400 shrink-0" />
              <div>
                <p className="text-sm font-bold text-foreground">Reading & Learning Progress</p>
                <p className="text-xs text-foreground/80 font-medium">{completedCount} of {sections.length} Guide Modules Completed</p>
              </div>
            </div>
            <div className="w-full sm:w-48 bg-muted rounded-full h-2.5 overflow-hidden border border-border/40">
              <div
                className="bg-gradient-to-r from-orange-500 to-emerald-500 h-full rounded-full transition-all duration-500"
                style={{ width: `${completionPercentage}%` }}
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            {[
              ['Get Discovered', 'Directory, storefront, products & services'],
              ['Get Visibility', 'Rich-media Banner Ads, slides & featured exposure'],
              ['Promote & Grow', 'Credit Tasks, GGD Direct Team & Business Management'],
            ].map(([title, text]) => (
              <div key={title} className="rounded-xl bg-muted/60 p-4 border border-border/60">
                <p className="font-black text-sm text-foreground">{title}</p>
                <p className="mt-1 text-xs text-foreground/80 font-medium leading-relaxed">{text}</p>
              </div>
            ))}
          </div>
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder="Search topics in the GGD Guide (e.g. advertising, credits, Direct Team, directory)..."
              className="pl-9 h-11 text-sm bg-background border-border text-foreground font-medium"
            />
          </div>

          {/* Top Video Overview (if set in Admin Video Manager) */}
          <YouTubeEmbed section="guide" className="pt-2" />
        </CardContent>
      </Card>

      <div className="space-y-3.5">
        {filtered.map((section, index) => {
          const isOpen = open === index;
          const sectionId = getSectionId(section.title);
          const isCompleted = completedSteps.includes(sectionId);
          const isToggling = togglingStep === sectionId;

          return (
            <Card
              key={section.title}
              className={`overflow-hidden rounded-2xl border transition-all ${
                isCompleted
                  ? 'border-emerald-500/40 bg-emerald-50/20 dark:bg-emerald-950/10'
                  : 'border-border bg-card hover:border-orange-500/30'
              }`}
            >
              <div className="flex items-center justify-between p-4 sm:p-5">
                <button
                  type="button"
                  className="flex flex-1 items-center gap-3 text-left transition-colors focus:outline-hidden"
                  onClick={() => setOpen(isOpen ? -1 : index)}
                  aria-expanded={isOpen}
                >
                  <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                    isCompleted
                      ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300'
                      : 'bg-orange-100 text-orange-600 dark:bg-orange-950/40 dark:text-orange-400'
                  }`}>
                    {section.icon}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-bold text-sm sm:text-base text-foreground">{section.title}</h2>
                      <Badge variant="secondary" className="font-semibold text-xs">{section.badge}</Badge>
                      {isCompleted && (
                        <Badge className="bg-emerald-600 text-white font-bold text-[10px] py-0 px-2">
                          Read ✓
                        </Badge>
                      )}
                    </div>
                  </div>
                  <ChevronDown className={`h-5 w-5 shrink-0 text-foreground/70 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
                </button>

                <div className="pl-3 border-l border-border/60 shrink-0">
                  <button
                    type="button"
                    onClick={() => toggleSectionCompleted(section.title)}
                    disabled={isToggling}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors hover:bg-muted focus:outline-hidden"
                    title={isCompleted ? "Mark unread" : "Mark as read"}
                  >
                    {isCompleted ? (
                      <>
                        <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                        <span className="hidden sm:inline text-emerald-700 dark:text-emerald-300 font-bold">Done</span>
                      </>
                    ) : (
                      <>
                        <Circle className="h-4 w-4 text-muted-foreground" />
                        <span className="hidden sm:inline text-foreground/80">Mark Read</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {isOpen && (
                <CardContent className="border-t border-border/50 pt-5 text-sm leading-relaxed text-foreground/90 sm:px-6 sm:pt-6 space-y-4 bg-muted/20">
                  {/* Section Video Tutorial (if configured by Admin) */}
                  {section.videoSection && (
                    <YouTubeEmbed section={section.videoSection} className="my-2" />
                  )}

                  {/* Official Section Promotional Flyer */}
                  {section.flyerUrl && (
                    <div className="rounded-2xl overflow-hidden border border-border/70 bg-card shadow-xs my-3">
                      <div className="relative bg-muted/40 overflow-hidden flex items-center justify-center p-2 sm:p-3">
                        <img
                          loading="lazy"
                          src={section.flyerUrl}
                          alt={section.flyerCaption || section.title}
                          referrerPolicy="no-referrer"
                          className="w-full max-h-72 object-contain rounded-xl shadow-xs"
                        />
                        <div className="absolute top-4 left-4">
                          <Badge className="bg-black/75 text-white backdrop-blur-md border-white/20 text-[10px] font-bold px-2 py-0.5">
                            Official Section Flyer
                          </Badge>
                        </div>
                      </div>
                      <div className="p-3 bg-muted/30 flex items-center justify-between border-t border-border/50 flex-wrap gap-2">
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-bold text-foreground truncate">{section.flyerCaption || section.title}</p>
                          <p className="text-[10.5px] text-muted-foreground">Download or share this official guide infographic</p>
                        </div>
                        <div className="flex items-center gap-2">
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-8 text-xs font-bold rounded-xl gap-1.5"
                            onClick={() => {
                              window.open(section.flyerUrl, '_blank');
                            }}
                          >
                            <Eye className="h-3.5 w-3.5" />
                            View Full
                          </Button>
                          <a
                            href={section.flyerUrl}
                            download={`GGD_Guide_${section.badge.replace(/\s+/g, '_')}_Flyer.jpg`}
                            className="inline-flex items-center justify-center h-8 px-3 text-xs font-bold rounded-xl bg-orange-500 hover:bg-orange-600 text-white gap-1.5 transition-colors shadow-xs"
                          >
                            <Download className="h-3.5 w-3.5" />
                            Save Flyer
                          </a>
                        </div>
                      </div>
                    </div>
                  )}

                  {section.content}
                  <div className="flex items-center justify-between pt-3 border-t border-border/50 flex-wrap gap-2">
                    {section.actionTab && section.actionLabel && (
                      <Button
                        size="sm"
                        onClick={() => handleNavigate(section.actionTab!)}
                        className="bg-gradient-to-r from-orange-500 to-red-600 text-white font-bold text-xs h-9 rounded-xl shadow-xs"
                      >
                        {section.actionLabel}
                        <ArrowRight className="h-3.5 w-3.5 ml-1.5" />
                      </Button>
                    )}

                    <Button
                      size="sm"
                      variant={isCompleted ? "outline" : "default"}
                      onClick={() => toggleSectionCompleted(section.title)}
                      className={`text-xs font-bold h-9 rounded-xl ml-auto ${
                        isCompleted
                          ? 'border-emerald-300 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/20'
                          : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                      }`}
                    >
                      <CheckCircle2 className="h-4 w-4 mr-1.5" />
                      {isCompleted ? 'Mark as Unread' : 'Mark Section as Read'}
                    </Button>
                  </div>
                </CardContent>
              )}
            </Card>
          );
        })}
      </div>

      {filtered.length === 0 && (
        <Card className="rounded-2xl">
          <CardContent className="py-12 text-center">
            <p className="font-bold text-base text-foreground">No guide section found</p>
            <p className="mt-1 text-sm text-foreground/80 font-medium">Try keywords like advertising, directory, credits, Direct Team or content.</p>
          </CardContent>
        </Card>
      )}
    </div>
  );
};

export default UserGuide;
