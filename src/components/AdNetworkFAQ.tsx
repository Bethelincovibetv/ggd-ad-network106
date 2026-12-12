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
  category: 'General' | 'Advertisers' | 'Direct Team' | 'Payments' | 'Tools';
  tags?: string[];
  featured?: boolean;
  feature?: string;
}

export const DEFAULT_AD_NETWORK_FAQS: FAQItem[] = [
  {
    id: 'faq-1',
    category: 'General',
    featured: true,
    question: 'What is GGD Ad Network?',
    answer: 'GGD Ad Network is a Nigerian digital advertising network powered by people, local connections and trust. It helps businesses improve visibility and connect with audiences through a range of advertising and discovery channels. WhatsApp is one of the channels—not the whole network.',
    tags: ['Overview', 'People-powered advertising', 'Nigeria']
  },
  {
    id: 'faq-2',
    category: 'Advertisers',
    featured: true,
    question: 'How can my business advertise on GGD?',
    answer: 'Businesses can choose from the advertising and discovery options currently available on the platform. Depending on availability and eligibility, these may include WhatsApp promotions, banner advertising, YouTube video promotion and business listings. The campaign setup will show the options and requirements available to your account.',
    tags: ['Advertise', 'Campaigns', 'Business visibility']
  },
  {
    id: 'faq-3',
    category: 'General',
    featured: true,
    question: 'What makes GGD Ad Network different?',
    answer: 'GGD is built around people, local connections and community distribution. It helps businesses reach beyond their immediate audience by connecting campaigns with participating people and relevant communities. The aim is to make business visibility more accessible—not to promise automatic sales.',
    tags: ['Local reach', 'Connections', 'Community']
  },
  {
    id: 'faq-4',
    category: 'Advertisers',
    question: 'Can I promote my business in a particular state?',
    answer: 'State and audience targeting may be available for selected campaign types. Choose the locations offered during campaign setup and review the campaign details before payment or submission. Available coverage can vary by promotion type.',
    tags: ['States', 'Local advertising', 'Targeting']
  },
  {
    id: 'faq-5',
    category: 'Direct Team',
    featured: true,
    question: 'How can I join the GGD Direct Team?',
    answer: 'Apply through the Direct Team application and tell us about the channels and local audiences you can reach. Applications are reviewed by the GGD team. If approved, you may take part in assigned managed promotional activities, with eligible campaign payments handled under the stated terms. Community Credit Tasks are a separate participation option and use GGG Credits.',
    tags: ['Direct Team', 'Application', 'Campaign work']
  },
  {
    id: 'faq-6',
    category: 'Payments',
    featured: true,
    question: 'What are GGG Credits?',
    answer: 'GGG Credits are an internal platform balance used for eligible activities and features on GGD. The ways to earn, use or redeem credits depend on the active options and rules displayed in your account. GGG Credits should not be confused with cash campaign earnings.',
    tags: ['GGG Credits', 'Wallet', 'Rewards']
  },
  {
    id: 'faq-7',
    category: 'Payments',
    question: 'How do payments and withdrawals work?',
    answer: 'Payment methods, campaign charges and any available withdrawal options are shown in the relevant wallet or campaign flow. Review the amount, terms and status displayed before confirming a transaction. Processing and eligibility depend on the specific service and platform rules.',
    tags: ['Payments', 'Wallet', 'Withdrawals']
  },
  {
    id: 'faq-8',
    category: 'General',
    question: 'Does advertising on GGD guarantee sales?',
    answer: 'No advertising platform can guarantee that viewers will become customers. GGD helps businesses build visibility and reach audiences through available channels. Results depend on factors such as the offer, audience fit, creative, pricing and follow-up.',
    tags: ['Sales', 'Results', 'Advertising']
  },
  {
    id: 'faq-9',
    category: 'General',
    question: 'How does GGD support trust and campaign accountability?',
    answer: 'GGD provides platform processes for account checks, campaign instructions and proof review where required. Always use the official platform flows, check campaign details carefully and contact support if something looks incorrect. Verification and proof requirements vary by service.',
    tags: ['Trust', 'Verification', 'Proof']
  },
  {
    id: 'faq-10',
    category: 'Tools',
    question: 'Does GGD offer business discovery and promotional resources?',
    answer: 'Yes. Depending on the features currently enabled, members may find business listings, product or service showcases, promotional resources, community features and campaign tools. What appears in your account can depend on your role and the platform’s active features.',
    tags: ['Business directory', 'Resources', 'Tools']
  }
];

export const WHATSAPP_POSITIONING_FAQS: FAQItem[] = [
  {
    id: 'wa-faq-1',
    category: 'General',
    featured: true,
    question: 'How does WhatsApp promotion fit into GGD Ad Network?',
    answer: 'WhatsApp Status, groups and channels are among the ways a business may reach audiences through GGD. They are part of a wider people-powered advertising network that can include other promotion and discovery channels.',
    tags: ['WhatsApp', 'Placements', 'Reach']
  },
  {
    id: 'wa-faq-2',
    category: 'Payments',
    featured: true,
    question: 'How do I know what a WhatsApp campaign includes?',
    answer: 'Review the campaign setup, selected locations, delivery requirements and pricing shown before confirming. The available options and reporting depend on the campaign type.',
    tags: ['Payments', 'Campaign details']
  },
  {
    id: 'wa-faq-3',
    category: 'Advertisers',
    featured: true,
    question: 'What campaign proof may be provided?',
    answer: 'Where a campaign requires proof, the participating promoter or team submits the requested evidence for review. The type of evidence and report depend on the campaign instructions.',
    tags: ['Proof', 'Reporting']
  },
  {
    id: 'wa-faq-4',
    category: 'General',
    featured: true,
    question: 'Are sales guaranteed?',
    answer: 'No. WhatsApp promotion can help increase visibility, but sales depend on the offer, audience, pricing and customer follow-up.',
    tags: ['Guarantee', 'Sales']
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
  'Direct Team': <Users className="h-3.5 w-3.5 text-purple-400" />,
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
    ? "Learn how WhatsApp promotion fits into GGD’s wider advertising network." 
    : "Understand how businesses, promoters and communities use GGD Ad Network.");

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
                Contact the GGD support team through the available WhatsApp or in-platform support options for help with your account, campaigns or payments.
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
                      window.open('https://wa.me/2347043537401?text=' + encodeURIComponent('Hello GGD Ad Network Team, I have a question about the platform.'), '_blank');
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
