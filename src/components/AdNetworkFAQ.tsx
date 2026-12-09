import React, { useState, useMemo } from 'react';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  HelpCircle,
  Search,
  Sparkles,
  Megaphone,
  Users,
  Coins,
  ShieldCheck,
  Store,
  MessageCircle,
  ArrowRight,
  CheckCircle2,
  X,
  HelpCircle as QuestionIcon,
  BookOpen,
  Send,
  Zap,
} from "lucide-react";

import { useFeatureToggles } from "@/hooks/useFeatureToggles";
import { scrubFeatureCopy } from "@/lib/featureRegistry";

export interface FAQItem {
  id: string;
  question: string;
  answer: string;
  category: 'General' | 'Advertisers' | 'Syndicate' | 'Payments' | 'Tools';
  tags?: string[];
  featured?: boolean;
  feature?: string;
}

export const DEFAULT_AD_NETWORK_FAQS: FAQItem[] = [
  {
    id: 'faq-1',
    category: 'General',
    featured: true,
    question: 'What is GGD Ad Network and how does it work?',
    answer: 'GGD Ad Network is Nigeria\'s premier social distribution, banner advertising, and verified merchant platform. We bridge the gap between growing businesses seeking real customers and an active network of publishers, audience promoters (Syndicate), and verified buyers. Advertisers create high-impact banner or social campaigns, which are distributed across our partner websites, social channels, and WhatsApp communities.',
    tags: ['Overview', 'How It Works', 'Basics']
  },
  {
    id: 'faq-2',
    category: 'Advertisers',
    featured: true,
    question: 'How do businesses advertise and reach real customers on GGD?',
    answer: 'Businesses can run multiple campaign types: (1) High-visibility Banner Ads that rotate across our verified publisher network, (2) Paid Syndicate Social Campaigns where micro-promoters broadcast your offer to their WhatsApp statuses, Facebook groups, and TikTok pages with verifiable proof, and (3) Digital Storefront listings in our verified Accredited Business Directory that connect buyers directly to your WhatsApp.',
    tags: ['Advertising', 'Banner Ads', 'Storefront']
  },
  {
    id: 'faq-3',
    category: 'Syndicate',
    featured: true,
    question: 'What is the Syndicate Promoter Network and how do promoters earn?',
    answer: 'The Syndicate is a dedicated community of verified promoters who get paid to distribute promotional content. Promoters browse active paid campaigns, share the business graphics and links to their WhatsApp status, Instagram, Facebook, or TikTok, and submit screenshots as proof of posting. Once approved, cash rewards are paid directly into their Syndicate wallet, which can be withdrawn to any Nigerian bank account.',
    tags: ['Syndicate', 'Earn Money', 'Promoters']
  },
  {
    id: 'faq-4',
    category: 'General',
    feature: 'business_directory',
    question: 'What is the Accredited Business Directory & Digital Storefront?',
    answer: 'The GGD Business Directory is a search-indexed catalog of verified merchants across Nigeria. Every registered business receives a customized digital storefront featuring their logo, verified badge, product catalog, custom pricing, and direct WhatsApp contact buttons. It is SEO-optimized to help local and national buyers find and trust your brand.',
    tags: ['Directory', 'Storefront', 'Verification']
  },
  {
    id: 'faq-5',
    category: 'Payments',
    featured: true,
    feature: 'credit_tasks',
    question: 'What is the difference between Community Credits (GGG) and the Syndicate Wallet?',
    answer: 'Community Credits (GGG) are earned by completing community engagement and social tasks. You can use credits to promote your own business for free, or redeem them for ecosystem rewards, airtime, and wallet conversion perks. In contrast, the Syndicate Wallet holds direct cash earnings (in Naira ₦) earned by verified promoters for running paid client campaigns, which are withdrawable directly to any CBN-licensed Nigerian bank account.',
    tags: ['Credits', 'Wallet', 'Withdrawals']
  },
  {
    id: 'faq-6',
    category: 'Payments',
    question: 'How do I fund my wallet or withdraw earnings?',
    answer: 'You can fund your account securely using Paystack (debit cards, bank transfer, USSD, and instant EFT) or via direct platform bank transfers with instant verification. For Syndicate earnings, withdrawals are processed to all CBN-licensed Nigerian commercial banks, microfinance banks, and fintechs (Opay, Palmpay, Kuda) with minimal processing turnaround.',
    tags: ['Funding', 'Paystack', 'Bank Transfer']
  },
  {
    id: 'faq-7',
    category: 'Tools',
    feature: 'blog_creator',
    question: 'What marketing and AI tools are included inside GGD?',
    answer: 'GGD includes a comprehensive suite of digital marketing tools: AI Content Assistant (generates high-converting articles and sales copy), Sales Funnel Generator (builds landing pages and capture forms), Ebook Generator, Dynamic Link Shortener with analytics, and Web App Generator — all designed to accelerate customer acquisition.',
    tags: ['Content AI', 'Sales Funnel', 'Tools']
  },
  {
    id: 'faq-8',
    category: 'General',
    question: 'Is GGD Ad Network safe, verified, and secure?',
    answer: 'Yes. GGD Ad Network employs bank-grade encryption, certified Paystack payment gateways, manual & AI-assisted advertiser verification, and strict anti-fraud tracking. Both businesses and promoters are protected with transparent escrow verification before funds are released.',
    tags: ['Security', 'Trust', 'Verification']
  },
  {
    id: 'faq-9',
    category: 'Advertisers',
    question: 'How do I get started as a business or advertiser?',
    answer: 'Simply create a free account, complete your Business Profile in the directory, and fund your wallet. You can then launch your first banner ad or paid promoter campaign in less than 5 minutes with real-time performance analytics.',
    tags: ['Get Started', 'Advertisers', 'Quickstart']
  },
  {
    id: 'faq-10',
    category: 'Syndicate',
    question: 'Are there requirements to become a Syndicate promoter?',
    answer: 'Anyone with an active social media following (such as active WhatsApp contacts, Facebook friends, Instagram followers, or TikTok audience) can apply to join the Syndicate. Once approved, you gain immediate access to claim paid business tasks and start earning.',
    tags: ['Syndicate Application', 'Requirements']
  }
];

export const WHATSAPP_POSITIONING_FAQS: FAQItem[] = [
  {
    id: 'wa-faq-1',
    category: 'General',
    featured: true,
    question: 'What placements are available?',
    answer: 'We promote your business across WhatsApp Status, WhatsApp Groups, WhatsApp Channels, and targeted community groups in the Nigerian states you select.',
    tags: ['Placements', 'WhatsApp', 'Reach']
  },
  {
    id: 'wa-faq-2',
    category: 'Payments',
    featured: true,
    question: 'How does payment work?',
    answer: 'You pay only for the views we prove. You set your budget and target states, and payment covers verified view delivery.',
    tags: ['Payments', 'Verified Views', 'Pricing']
  },
  {
    id: 'wa-faq-3',
    category: 'Advertisers',
    featured: true,
    question: 'What proof do you receive?',
    answer: 'You receive a proof report with verified screenshots showing the actual WhatsApp status views, group posts, and audience reach delivered by our promoter team.',
    tags: ['Proof', 'Screenshots', 'Delivery']
  },
  {
    id: 'wa-faq-4',
    category: 'General',
    featured: true,
    question: 'Are sales guaranteed?',
    answer: 'No. We deliver verified views and reach from real people in your chosen states, and interested customers message you directly on WhatsApp.',
    tags: ['Guarantee', 'Sales', 'Direct Contact']
  }
];

export interface AdNetworkFAQProps {
  items?: FAQItem[];
  title?: string;
  subtitle?: string;
  badge?: string;
  allowSearch?: boolean;
  defaultCategory?: string;
  variant?: 'dark' | 'light' | 'card';
  showContactCta?: boolean;
  onGetStarted?: () => void;
  onContactSupport?: () => void;
  className?: string;
  id?: string;
  whatsappPositioning?: boolean;
}

const CATEGORY_ICONS: Record<string, React.ReactNode> = {
  'All': <HelpCircle className="h-3.5 w-3.5" />,
  'General': <Sparkles className="h-3.5 w-3.5 text-amber-400" />,
  'Advertisers': <Megaphone className="h-3.5 w-3.5 text-orange-400" />,
  'Syndicate': <Users className="h-3.5 w-3.5 text-purple-400" />,
  'Payments': <Coins className="h-3.5 w-3.5 text-emerald-400" />,
  'Tools': <Zap className="h-3.5 w-3.5 text-blue-400" />
};

export const AdNetworkFAQ: React.FC<AdNetworkFAQProps> = ({
  items,
  title = "Frequently Asked Questions",
  subtitle,
  badge = "HELP & SUPPORT",
  allowSearch = true,
  defaultCategory = "All",
  variant = "dark",
  showContactCta = true,
  onGetStarted,
  onContactSupport,
  className = "",
  id = "faq",
  whatsappPositioning = false,
}) => {
  const activeItems = whatsappPositioning ? WHATSAPP_POSITIONING_FAQS : (items || DEFAULT_AD_NETWORK_FAQS);
  const activeSubtitle = subtitle || (whatsappPositioning 
    ? "Everything you need to know about promoting your business through our managed WhatsApp promoter team." 
    : "Everything you need to know about promoting, earning, and scaling your business on GGD Ad Network.");

  const { isEnabled } = useFeatureToggles();
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>(defaultCategory);

  const processedItems = useMemo(() => {
    return activeItems
      .filter(item => !item.feature || isEnabled(item.feature))
      .map(item => {
        let answer = item.answer;
        if (!isEnabled('syndicate_non_whatsapp_channels')) {
          answer = answer
            .replace(/statuses,\s*Facebook\s*groups,\s*and\s*TikTok\s*pages/gi, 'statuses and WhatsApp groups')
            .replace(/WhatsApp\s*status,\s*Instagram,\s*Facebook,\s*or\s*TikTok/gi, 'WhatsApp status, groups, and channels')
            .replace(/Facebook\s*friends,\s*Instagram\s*followers,\s*or\s*TikTok\s*audience/gi, 'WhatsApp contacts and audience');
        }
        if (!isEnabled('banner_ads')) {
          answer = answer
            .replace(/\(1\)\s*High-visibility\s*Banner\s*Ads\s*that\s*rotate\s*across\s*our\s*verified\s*publisher\s*network,\s*/gi, '')
            .replace(/banner\s*ad\s*or\s*/gi, '');
        }
        if (!isEnabled('business_directory')) {
          answer = answer.replace(/complete\s*your\s*Business\s*Profile\s*in\s*the\s*directory,\s*and\s*/gi, '');
        }
        return {
          ...item,
          answer: scrubFeatureCopy(answer, isEnabled),
        };
      });
  }, [activeItems, isEnabled]);

  const categories = useMemo(() => {
    const cats = ['All', ...Array.from(new Set(processedItems.map(item => item.category)))];
    return cats;
  }, [processedItems]);

  const filteredItems = useMemo(() => {
    return processedItems.filter(item => {
      const matchesCategory = selectedCategory === 'All' || item.category === selectedCategory;
      if (!matchesCategory) return false;

      if (!searchQuery.trim()) return true;

      const q = searchQuery.toLowerCase();
      const inQuestion = item.question.toLowerCase().includes(q);
      const inAnswer = item.answer.toLowerCase().includes(q);
      const inTags = item.tags?.some(t => t.toLowerCase().includes(q));

      return inQuestion || inAnswer || inTags;
    });
  }, [processedItems, selectedCategory, searchQuery]);

  const isDark = variant === 'dark';

  return (
    <section
      id={id}
      className={`py-14 sm:py-20 transition-colors ${
        isDark ? 'bg-[#111114] text-white border-t border-white/[0.07]' : 'bg-slate-50 text-slate-900'
      } ${className}`}
    >
      <div className="container mx-auto px-4 sm:px-6 max-w-4xl">
        {/* Header Section */}
        <div className="text-center space-y-3 mb-9 sm:mb-12">
          {badge && (
            <p className="inline-flex items-center gap-1.5 text-xs font-bold tracking-[0.16em] uppercase text-[#e67e22]">
              <HelpCircle className="h-3.5 w-3.5" />
              <span>{badge}</span>
            </p>
          )}
          <h2 className="text-2xl sm:text-3xl md:text-4xl font-extrabold tracking-tight [text-wrap:balance]">
            {title}
          </h2>
          {activeSubtitle && (
            <p className={`max-w-2xl mx-auto text-sm sm:text-base leading-relaxed ${
              isDark ? 'text-gray-300' : 'text-slate-600'
            }`}>
              {activeSubtitle}
            </p>
          )}
        </div>

        {/* Search & Filter Bar */}
        <div className="space-y-4 mb-8">
          {allowSearch && (
            <div className="relative max-w-xl mx-auto">
              <Search className="absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
              <Input
                type="text"
                placeholder="Search questions by keyword, topic, or feature..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className={`pl-11 pr-10 h-12 rounded-2xl text-sm transition-all ${
                  isDark
                    ? 'bg-[#18181d] border-white/[0.1] text-white placeholder:text-gray-400 focus:border-[#e67e22] focus:ring-[#e67e22]/20'
                    : 'bg-white border-slate-200 text-slate-900 placeholder:text-slate-400 focus:border-orange-500 focus:ring-orange-500/20 shadow-sm'
                }`}
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-1.5 rounded-full text-gray-400 hover:text-white bg-white/10 hover:bg-white/15 transition cursor-pointer"
                  aria-label="Clear search"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          )}

          {/* Category Tabs */}
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            {categories.map((cat) => {
              const active = selectedCategory === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                    active
                      ? 'bg-[#e67e22] text-white shadow-md shadow-[#e67e22]/20'
                      : isDark
                      ? 'bg-[#18181d] text-gray-300 hover:text-white hover:bg-[#222228] border border-white/[0.08]'
                      : 'bg-white text-slate-600 hover:text-slate-900 hover:bg-slate-100 border border-slate-200 shadow-sm'
                  }`}
                >
                  {CATEGORY_ICONS[cat] || <HelpCircle className="h-3.5 w-3.5" />}
                  {cat === 'All' ? 'All Questions' : cat}
                </button>
              );
            })}
          </div>
        </div>

        {/* Results Counter if filtering */}
        {(searchQuery || selectedCategory !== 'All') && (
          <div className="flex items-center justify-between text-xs text-gray-400 mb-4 px-1">
            <span>
              Showing <strong className="text-[#f39c12] tabular-nums">{filteredItems.length}</strong> {filteredItems.length === 1 ? 'question' : 'questions'}
              {searchQuery && ` for "${searchQuery}"`}
            </span>
            {(searchQuery || selectedCategory !== 'All') && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setSelectedCategory('All');
                }}
                className="text-[#f39c12] hover:underline font-semibold cursor-pointer"
              >
                Reset filters
              </button>
            )}
          </div>
        )}

        {/* Accordion List */}
        {filteredItems.length === 0 ? (
          <div className={`text-center py-12 px-5 rounded-2xl border ${
            isDark ? 'bg-[#18181d] border-white/[0.08] text-gray-400' : 'bg-white border-slate-200 text-slate-500'
          }`}>
            <QuestionIcon className="h-10 w-10 mx-auto text-[#e67e22] mb-3 opacity-85" />
            <h4 className="font-bold text-base text-foreground mb-1">No matching questions found</h4>
            <p className="text-xs sm:text-sm max-w-md mx-auto leading-relaxed">
              We couldn't find an answer matching your search. Try different keywords or reach out directly to our support team.
            </p>
            {onContactSupport && (
              <Button
                onClick={onContactSupport}
                size="sm"
                className="mt-5 h-10 px-5 bg-[#e67e22] hover:bg-[#d35400] text-white font-bold rounded-xl cursor-pointer"
              >
                <MessageCircle className="h-4 w-4 mr-1.5" /> Contact Support Team
              </Button>
            )}
          </div>
        ) : (
          <Accordion
            type="single"
            collapsible
            defaultValue={filteredItems[0]?.id}
            className="space-y-3"
          >
            {filteredItems.map((item) => (
              <AccordionItem
                key={item.id}
                value={item.id}
                className={`rounded-2xl border transition-all duration-200 overflow-hidden ${
                  isDark
                    ? 'bg-[#18181d] border-white/[0.08] hover:border-[#e67e22]/40 data-[state=open]:border-[#e67e22]/55 data-[state=open]:bg-[#1c1c22]'
                    : 'bg-white border-slate-200/90 hover:border-orange-400/50 data-[state=open]:border-orange-500 shadow-sm'
                }`}
              >
                <AccordionTrigger className="px-4 sm:px-6 py-4 sm:py-5 hover:no-underline text-left text-sm sm:text-base font-bold group">
                  <div className="flex items-start sm:items-center gap-3 pr-3 flex-1">
                    <span className={`p-2 rounded-xl flex-shrink-0 mt-0.5 sm:mt-0 ${
                      isDark ? 'bg-[#e67e22]/15 text-[#f39c12]' : 'bg-orange-50 text-orange-600'
                    }`}>
                      {CATEGORY_ICONS[item.category] || <HelpCircle className="h-4 w-4" />}
                    </span>
                    <span className="flex-1 leading-snug group-hover:text-[#f39c12] transition-colors">
                      {item.question}
                    </span>
                    {item.featured && (
                      <span className="hidden sm:inline-flex items-center text-[11px] font-semibold text-[#f39c12] flex-shrink-0">
                        Popular
                      </span>
                    )}
                  </div>
                </AccordionTrigger>
                <AccordionContent className="px-4 sm:px-6 pb-5 pt-0 text-sm leading-relaxed">
                  <div className={`pt-3 border-t ${
                    isDark ? 'border-white/[0.07] text-gray-300' : 'border-slate-100 text-slate-700'
                  }`}>
                    <p className="whitespace-pre-line leading-relaxed">{item.answer}</p>
                    {item.tags && item.tags.length > 0 && (
                      <div className="flex flex-wrap gap-x-3 gap-y-1 mt-3 text-[11px] text-gray-400">
                        {item.tags.map((tag) => (
                          <span key={tag} className="font-medium">
                            #{tag}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        )}

        {/* Still Have Questions CTA */}
        {showContactCta && (
          <div className={`mt-10 sm:mt-12 p-6 sm:p-8 rounded-3xl border text-center relative overflow-hidden ${
            isDark
              ? 'bg-[#18181d] border-white/[0.09]'
              : 'bg-gradient-to-r from-orange-50 via-amber-50 to-orange-50 border-orange-200'
          }`}>
            <div className="max-w-xl mx-auto space-y-3.5 relative z-10">
              <div className="inline-flex items-center justify-center h-11 w-11 rounded-2xl bg-[#e67e22]/15 text-[#f39c12] mx-auto">
                <MessageCircle className="h-5 w-5" />
              </div>
              <h3 className="text-lg sm:text-xl font-extrabold">
                Still have questions or need personalized guidance?
              </h3>
              <p className={`text-sm leading-relaxed ${
                isDark ? 'text-gray-300' : 'text-slate-600'
              }`}>
                Our support specialists and community managers are available 24/7 on WhatsApp and Live Chat to assist with onboarding, campaign setup, and payouts.
              </p>
              <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
                {onGetStarted && (
                  <Button
                    onClick={onGetStarted}
                    className="w-full sm:w-auto min-h-[44px] bg-[#e67e22] hover:bg-[#d35400] text-white font-bold rounded-xl px-6 text-sm shadow-lg shadow-[#e67e22]/20 cursor-pointer"
                  >
                    Get Started Free <ArrowRight className="h-4 w-4 ml-1.5" />
                  </Button>
                )}
                <Button
                  variant="outline"
                  onClick={() => {
                    if (onContactSupport) {
                      onContactSupport();
                    } else {
                      window.open('https://wa.me/2348131107416?text=' + encodeURIComponent('Hello GGD Ad Network Team, I have a question about the platform.'), '_blank');
                    }
                  }}
                  className={`w-full sm:w-auto min-h-[44px] font-semibold rounded-xl px-6 text-sm border cursor-pointer ${
                    isDark
                      ? 'border-white/[0.15] bg-white/[0.04] hover:bg-white/[0.09] text-white'
                      : 'border-slate-300 bg-white hover:bg-slate-50 text-slate-800'
                  }`}
                >
                  <MessageCircle className="h-4 w-4 mr-1.5 text-emerald-400" />
                  Chat on WhatsApp
                </Button>
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
};

export default AdNetworkFAQ;
