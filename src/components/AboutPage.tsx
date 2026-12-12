import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { 
  Building2, Store, Megaphone, Users, Sparkles, TrendingUp, Compass, Heart, 
  ShieldCheck, User, MapPin, GraduationCap, Code, Rocket, Quote, 
  MessageCircle, Mail, ExternalLink, Download, Maximize2, X, CheckCircle2, Award, Globe,
  EyeOff, Settings
} from "lucide-react";
import YouTubeEmbed from "@/components/YouTubeEmbed";
import MetaTags from "@/components/MetaTags";
import { supabase } from "@/integrations/supabase/client";
import { buildWhatsAppLink } from "@/lib/whatsapp";
import defaultCeoFlyer from "@/assets/images/ceo_about_flyer_1789459834911.jpg";
import { db } from "@/lib/firebase";
import { doc, getDoc } from "firebase/firestore";
import { useFeatureToggles } from "@/hooks/useFeatureToggles";
import { scrubFeatureCopy } from "@/lib/featureRegistry";

interface CeoConfig {
  name: string;
  role: string;
  location: string;
  background: string;
  focus: string;
  bio1: string;
  bio2: string;
  speech: string;
  avatarUrl: string;
  flyerUrl: string;
  whatsapp: string;
  email: string;
}

const DEFAULT_CEO_CONFIG: CeoConfig = {
  name: "Bethel Chukwunyere",
  role: "Founder & CEO",
  location: "Lagos, Nigeria",
  background: "Founder of Goodgift Digital, graphic designer, digital creator and AI-powered digital solutions creator, with a focus on creative design, AI video creation, digital marketing, and building websites and apps.",
  focus: "Building a people-powered local advertising network that helps Nigerian businesses gain visibility through connections, communities and digital channels.",
  bio1: "Bethel Chukwunyere is the Founder of Goodgift Digital and GGD Ad Network, based in Lagos, Nigeria. His work brings together graphic design and layout, AI video creation, digital marketing, and building websites, apps and other digital solutions with AI-powered tools. Alongside his studies in Mass Communication at Miva Open University, he focuses on using creativity, technology and meaningful connections to help small businesses, entrepreneurs and creators become more visible.",
  bio2: "Through GGD Ad Network, Bethel is developing a Nigerian advertising network that connects businesses with people, local audiences and participating promotional communities. The platform brings together channels such as WhatsApp promotions, banner advertising, YouTube video promotion and business discovery features, with the goal of making visibility more accessible and helping every connection count.",
  speech: "At GGD Ad Network, we believe every business deserves visibility. We are building a local advertising network powered by people, connections and trust—bringing businesses closer to audiences through practical digital advertising and community reach. Everyone Has Influence. Every Business Deserves Visibility. Every Connection Counts.",
  avatarUrl: "",
  flyerUrl: defaultCeoFlyer,
  whatsapp: "+2347043537401",
  email: "",
};

const AboutPage: React.FC = () => {
  const navigate = useNavigate();
  const { isEnabled, aiChatEnabled, loading: togglesLoading } = useFeatureToggles();
  const [ceo, setCeo] = useState<CeoConfig>(DEFAULT_CEO_CONFIG);
  const [showFullFlyer, setShowFullFlyer] = useState(false);
  const showCeoSection = true;

  useEffect(() => {
    fetchCeoSettings();
  }, []);

  const fetchCeoSettings = async () => {
    try {
      const { data } = await supabase.from('app_settings').select('*');
      const map: Record<string, string> = {};
      if (data && data.length > 0) {
        data.forEach(s => { map[s.key] = s.value; });

        setCeo(prev => ({
          ...prev,
          name: map.ceo_name || prev.name,
          role: map.ceo_role || prev.role,
          location: map.ceo_location || prev.location,
          background: map.ceo_background || prev.background,
          focus: map.ceo_focus || prev.focus,
          bio1: map.ceo_bio_1 || prev.bio1,
          bio2: map.ceo_bio_2 || prev.bio2,
          speech: map.ceo_speech || prev.speech,
          avatarUrl: map.ceo_avatar_url || prev.avatarUrl,
          flyerUrl: map.ceo_flyer_url || defaultCeoFlyer,
          whatsapp: map.ceo_whatsapp || map.admin_whatsapp || prev.whatsapp,
          email: map.ceo_email || prev.email,
        }));
      }

      // Check Firestore admin_settings/about_page as complementary sync
      try {
        const fsDoc = await getDoc(doc(db, 'admin_settings', 'about_page'));
        if (fsDoc.exists()) {
          const fsData = fsDoc.data();
        }
      } catch (e) {
        // non-fatal
      }
    } catch (err) {
      console.warn("Could not load dynamic CEO settings, using default profile:", err);
    }
  };

  // Schema.org JSON-LD Structured Data for search indexing
  const organizationJsonLd = [
    {
      "@context": "https://schema.org",
      "@type": "Organization",
      "name": "GGD Ad Network",
      "url": typeof window !== "undefined" ? window.location.origin : "https://ggdadnetwork.com.ng",
      "description": "GGD Ad Network is a Nigerian digital advertising network powered by people, local connections and trust, helping businesses build visibility through WhatsApp promotions, banner advertising, YouTube video promotion and business discovery.",
      "parentOrganization": {
        "@type": "Organization",
        "name": "Goodgift Digital"
      }
    }
  ];

  const personAndProfileJsonLd = [
    {
      "@context": "https://schema.org",
      "@type": "Person",
      "name": ceo.name,
      "jobTitle": ceo.role,
      "worksFor": {
        "@type": "Organization",
        "name": "GGD Ad Network",
        "url": typeof window !== "undefined" ? window.location.origin : "https://ggdadnetwork.com.ng",
        "parentOrganization": {
          "@type": "Organization",
          "name": "Goodgift Digital"
        }
      },
      "description": `${ceo.bio1} ${ceo.bio2}`,
      "alumniOf": {
        "@type": "EducationalOrganization",
        "name": "Miva Open University"
      },
      "address": {
        "@type": "PostalAddress",
        "addressLocality": "Lagos",
        "addressCountry": "Nigeria"
      },
      "knowsAbout": [
        "Digital Tools & Business Growth",
        "Automated Advertising Platforms",
        "Graphic Design & Creative Layout",
        "AI Video Creation & Digital Marketing",
        "AI-Powered Website and App Building",
        "Mass Communication",
        "Nigerian Digital Advertising & People-Powered Promotion"
      ],
      "image": ceo.avatarUrl || ceo.flyerUrl
    },
    {
      "@context": "https://schema.org",
      "@type": "ProfilePage",
      "name": `About ${ceo.name} - ${ceo.role} of GGD Ad Network`,
      "headline": `Meet ${ceo.name}, ${ceo.role} of GGD Ad Network`,
      "description": `Meet ${ceo.name}, Founder of Goodgift Digital and GGD Ad Network, building digital solutions and a people-powered advertising network for Nigerian businesses.`,
      "mainEntity": {
        "@type": "Person",
        "name": ceo.name,
        "jobTitle": ceo.role
      }
    }
  ];

  return (
    <div className="space-y-8 max-w-4xl mx-auto pb-12">
      {/* SEO Meta Tags for indexing */}
      <MetaTags
        title={showCeoSection 
          ? "Bethel Chukwunyere - Founder & CEO | GGD Ad Network"
          : "About GGD Ad Network - A People-Powered Advertising Network in Nigeria"}
        description={showCeoSection
          ? "Meet Bethel Chukwunyere, Founder of Goodgift Digital and GGD Ad Network, building digital solutions and a people-powered advertising network for Nigerian businesses."
          : "GGD Ad Network is a Nigerian digital advertising network powered by people, local connections and trust. It helps businesses build visibility through WhatsApp promotions, banner ads, YouTube video promotion and business discovery."}
        badge={showCeoSection ? "ABOUT & FOUNDER" : "ABOUT GGD AD NETWORK"}
        keywords={showCeoSection ? [
          'GGD Ad Network CEO',
          'Bethel Chukwunyere',
          'Digital Entrepreneur Lagos',
          'Founder of Goodgift Digital',
          'Digital advertising network Nigeria',
          'African web solutions',
          'Miva Open University Mass Communication',
          'African creator tools'
        ] : [
          'About GGD Ad Network',
          'African Digital Advertising',
          'Business Growth Platform Nigeria',
          'People-powered advertising Nigeria',
          'Goodgift Digital',
          'Online Ad Platform Lagos',
          'Promote Business Nigeria'
        ]}
        author={showCeoSection ? "Bethel Chukwunyere" : "GGD Ad Network"}
        jsonLd={showCeoSection ? personAndProfileJsonLd : organizationJsonLd}
      />

      {/* Page Title & Intro */}
      <div className="text-center space-y-3">
        <Badge variant="outline" className="px-3 py-1 bg-orange-500/10 text-orange-600 border-orange-500/30 text-xs font-bold gap-1.5 shadow-xs">
          <Sparkles className="h-3.5 w-3.5" /> GGD Ad Network & Goodgift Digital
        </Badge>
        <h1 className="text-3xl md:text-4xl font-black bg-gradient-to-r from-orange-600 via-amber-600 to-red-600 bg-clip-text text-transparent tracking-tight">
          About GGD Ad Network
        </h1>
        <p className="text-sm md:text-base text-muted-foreground max-w-2xl mx-auto leading-relaxed">
          GGD Ad Network is a Nigerian digital advertising network powered by people, local connections and trust. It helps businesses build visibility through WhatsApp promotions, banner ads, YouTube video promotion and business discovery.
        </p>
      </div>

      {/* Founder & CEO profile */}
      {showCeoSection && (
        <>
          {/* SECTION 1: PROFESSIONAL FOUNDER & EXECUTIVE FLYER BANNER */}
          <div className="relative group rounded-2xl overflow-hidden border border-orange-500/20 shadow-xl bg-slate-950">
            <div className="relative aspect-[16/9] w-full overflow-hidden bg-slate-900 flex items-center justify-center">
              <img
                src={ceo.flyerUrl}
                alt="Bethel Chukwunyere - Founder & CEO of GGD Ad Network Official Executive Flyer"
                className="w-full h-full object-cover group-hover:scale-[1.01] transition-transform duration-500"
                referrerPolicy="no-referrer"
              />
              
              {/* Action Overlay */}
              <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent flex flex-col justify-between p-4 sm:p-6 opacity-95 group-hover:opacity-100 transition-opacity">
                <div className="flex items-center justify-between">
                  <Badge className="bg-orange-500/90 hover:bg-orange-600 text-white font-black text-[11px] uppercase tracking-wider backdrop-blur-md px-3 py-1 border-0 shadow-md">
                    Official Executive Keynote
                  </Badge>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => setShowFullFlyer(true)}
                    className="bg-white/20 hover:bg-white/40 text-white backdrop-blur-md rounded-xl text-xs font-bold gap-1.5 h-8 px-3 border border-white/30"
                  >
                    <Maximize2 className="h-3.5 w-3.5" /> Expand Flyer
                  </Button>
                </div>

                <div className="space-y-1">
                  <p className="text-xs text-orange-400 font-bold uppercase tracking-wider">Leadership & Vision</p>
                  <h2 className="text-lg sm:text-2xl font-black text-white tracking-tight drop-shadow-md">
                    Connecting Nigerian Businesses with People, Communities & Local Audiences
                  </h2>
                  <p className="text-[11px] sm:text-xs text-slate-300 line-clamp-1">
                    Bethel Chukwunyere • Founder & CEO, GGD Ad Network & Goodgift Digital
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* SECTION 2: MEET THE FOUNDER & CEO */}
          <Card className="border-orange-500/30 bg-gradient-to-br from-orange-50/60 via-background to-amber-50/40 dark:from-orange-950/20 dark:via-background dark:to-amber-950/10 shadow-lg rounded-2xl overflow-hidden">
            <div className="bg-gradient-to-r from-orange-600 via-amber-600 to-red-600 p-4 text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Award className="h-5 w-5 text-amber-200" />
                <h2 className="text-base sm:text-lg font-black tracking-tight">Meet the Founder & CEO</h2>
              </div>
              <Badge className="bg-white/20 text-white text-[10px] font-bold border-white/30 px-2.5 py-0.5">
                Executive Profile
              </Badge>
            </div>

            <CardContent className="p-6 sm:p-8 space-y-6">
              {/* Header Row with Avatar & Key Badges */}
              <div className="flex flex-col sm:flex-row items-start sm:items-center gap-5 pb-6 border-b border-border/60">
                <div className="relative shrink-0">
                  {ceo.avatarUrl ? (
                    <img
                      src={ceo.avatarUrl}
                      alt={ceo.name}
                      className="h-24 w-24 sm:h-28 sm:w-28 rounded-2xl object-cover ring-4 ring-orange-500/20 shadow-md"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <div className="h-24 w-24 sm:h-28 sm:w-28 rounded-2xl bg-gradient-to-br from-orange-500 to-red-600 text-white flex flex-col items-center justify-center font-black text-3xl shadow-md ring-4 ring-orange-500/20">
                      <span>BC</span>
                      <span className="text-[9px] uppercase tracking-widest font-bold opacity-80 mt-1">Founder</span>
                    </div>
                  )}
                  <div className="absolute -bottom-2 -right-2 bg-emerald-500 text-white p-1 rounded-full ring-2 ring-white dark:ring-slate-900 shadow-xs" title="Verified Founder">
                    <CheckCircle2 className="h-4 w-4" />
                  </div>
                </div>

                <div className="space-y-2 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-2xl sm:text-3xl font-black text-foreground tracking-tight">
                      {ceo.name}
                    </h3>
                    <Badge className="bg-orange-500 text-white font-bold text-xs py-0.5 px-2.5">
                      {ceo.role}
                    </Badge>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-muted-foreground">
                    <span className="inline-flex items-center gap-1 font-medium">
                      <MapPin className="h-3.5 w-3.5 text-orange-500" />
                      {ceo.location}
                    </span>
                    <span className="inline-flex items-center gap-1 font-medium">
                      <GraduationCap className="h-3.5 w-3.5 text-blue-500" />
                      Mass Communication • Miva Open University
                    </span>
                    <span className="inline-flex items-center gap-1 font-medium">
                      <Globe className="h-3.5 w-3.5 text-emerald-500" />
                      Goodgift Digital
                    </span>
                  </div>

                  <p className="text-xs font-semibold text-orange-600 dark:text-orange-400">
                    Graphic Designer • Digital Creator • AI-Powered Digital Solutions Creator
                  </p>
                </div>
              </div>

              {/* 2-Paragraph Third-Person Bio */}
              <div className="space-y-4 text-sm sm:text-base text-foreground/90 leading-relaxed">
                <p className="first-letter:text-3xl first-letter:font-black first-letter:text-orange-600 first-letter:mr-1">
                  {ceo.bio1}
                </p>
                <p>
                  {ceo.bio2}
                </p>
              </div>

              {/* Founder Story: Why GGD Ad Network Exists */}
              <div className="rounded-2xl border border-orange-500/20 bg-gradient-to-br from-orange-500/[0.07] via-background to-amber-500/[0.05] p-5 sm:p-6 space-y-3">
                <div className="flex items-center gap-2">
                  <div className="h-9 w-9 rounded-xl bg-orange-500/10 text-orange-600 flex items-center justify-center">
                    <Heart className="h-5 w-5" />
                  </div>
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-wider text-orange-600 dark:text-orange-400">The Idea Behind the Network</p>
                    <h3 className="text-lg sm:text-xl font-black text-foreground">Why I Started GGD Ad Network</h3>
                  </div>
                </div>
                <p className="text-sm sm:text-base text-foreground/90 leading-relaxed">
                  I believe a good business should not have to remain unseen simply because it does not have the reach of a big brand. Across Nigeria, small businesses, entrepreneurs and creators have valuable products, services and ideas—but getting those ideas in front of the right people can be difficult.
                </p>
                <p className="text-sm sm:text-base text-foreground/90 leading-relaxed">
                  That belief is part of what inspired GGD Ad Network: to build a local advertising network where businesses can connect with people, communities and audiences through practical digital channels. Instead of treating advertising as just a space to display an advert, we are building around the power of people, local connections and trust.
                </p>
                <p className="text-sm sm:text-base text-foreground/90 leading-relaxed">
                  The goal is to make business visibility more accessible, create meaningful ways for people to participate in promotion, and help every connection count. We are building this step by step, with the belief that every business deserves an opportunity to be seen.
                </p>
                <p className="text-xs font-bold text-orange-600 dark:text-orange-400">— {ceo.name}, Founder & CEO</p>
              </div>

              {/* Keynote Speech Quote Box */}
              <div className="p-5 sm:p-6 rounded-2xl bg-gradient-to-r from-orange-500/10 via-amber-500/10 to-transparent border-l-4 border-orange-500 relative">
                <Quote className="h-8 w-8 text-orange-500/30 absolute top-4 right-4" />
                <p className="text-xs font-bold uppercase tracking-wider text-orange-600 dark:text-orange-400 mb-1.5 flex items-center gap-1.5">
                  <Sparkles className="h-3.5 w-3.5" /> Founder's Keynote Message
                </p>
                <p className="text-sm sm:text-base italic text-foreground font-medium leading-relaxed">
                  "{ceo.speech}"
                </p>
                <div className="mt-3 flex items-center gap-2">
                  <span className="text-xs font-bold text-foreground">— {ceo.name}</span>
                  <span className="text-[11px] text-muted-foreground">({ceo.role}, GGD Ad Network)</span>
                </div>
              </div>

              {/* Key Strategic Focus Pillars */}
              <div className="space-y-2.5 pt-2">
                <h4 className="text-xs font-black uppercase tracking-wider text-muted-foreground">Core Strategic Focus</h4>
                <div className="grid sm:grid-cols-2 gap-2.5">
                  {(isEnabled('blog_creator') || (!togglesLoading && aiChatEnabled)) && (
                    <div className="p-3 rounded-xl bg-background border border-border/80 flex items-start gap-2.5 shadow-xs">
                      <div className="p-1.5 rounded-lg bg-orange-500/10 text-orange-600 shrink-0">
                        <Rocket className="h-4 w-4" />
                      </div>
                      <div>
                        <h5 className="text-xs font-bold text-foreground">AI-Driven Digital Tools</h5>
                        <p className="text-[11px] text-muted-foreground">Practical digital tools and resources that support business promotion, communication and growth.</p>
                      </div>
                    </div>
                  )}

                  {isEnabled('banner_ads') && (
                    <div className="p-3 rounded-xl bg-background border border-border/80 flex items-start gap-2.5 shadow-xs">
                      <div className="p-1.5 rounded-lg bg-blue-500/10 text-blue-600 shrink-0">
                        <Megaphone className="h-4 w-4" />
                      </div>
                      <div>
                        <h5 className="text-xs font-bold text-foreground">People-Powered Advertising</h5>
                        <p className="text-[11px] text-muted-foreground">Advertising channels that connect businesses with participating people, communities and local audiences.</p>
                      </div>
                    </div>
                  )}

                  {(isEnabled('storefronts') || isEnabled('business_directory')) && (
                    <div className="p-3 rounded-xl bg-background border border-border/80 flex items-start gap-2.5 shadow-xs">
                      <div className="p-1.5 rounded-lg bg-emerald-500/10 text-emerald-600 shrink-0">
                        <Code className="h-4 w-4" />
                      </div>
                      <div>
                        <h5 className="text-xs font-bold text-foreground">Web Solutions for Creators</h5>
                        <p className="text-[11px] text-muted-foreground">Scalable storefronts, responsive digital portfolios, and seamless direct customer communication.</p>
                      </div>
                    </div>
                  )}

                  <div className="p-3 rounded-xl bg-background border border-border/80 flex items-start gap-2.5 shadow-xs">
                    <div className="p-1.5 rounded-lg bg-purple-500/10 text-purple-600 shrink-0">
                      <Users className="h-4 w-4" />
                    </div>
                    <div>
                      <h5 className="text-xs font-bold text-foreground">Direct Team & Promotion Partners</h5>
                      <p className="text-[11px] text-muted-foreground">
                        {isEnabled('syndicate_non_whatsapp_channels')
                          ? 'Connecting participating promoters and local communities with businesses that need greater visibility.'
                          : 'Connecting participating people and local communities with businesses through the promotional channels available to each campaign.'}
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              {/* Social / Connect Footer Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-border/60">
                <div className="flex items-center gap-2">
                  <span className="text-xs text-muted-foreground font-medium">Connect with Bethel:</span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {ceo.whatsapp && (
                    <a
                      href={buildWhatsAppLink(ceo.whatsapp, { message: `Hello Bethel! Reaching out to you from GGD Ad Network platform.` })}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-600 text-xs font-bold transition border border-emerald-500/20"
                    >
                      <MessageCircle className="h-3.5 w-3.5" /> WhatsApp Founder
                    </a>
                  )}
                  {ceo.email && (
                    <a
                      href={`mailto:${ceo.email}`}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-secondary hover:bg-secondary/80 text-foreground text-xs font-bold transition border border-border"
                    >
                      <Mail className="h-3.5 w-3.5" /> Email
                    </a>
                  )}
                </div>
              </div>
            </CardContent>
          </Card>
        </>
      )}

      {/* About Video */}
      <YouTubeEmbed section="about" />

      {/* Mission & Vision */}
      <div className="grid md:grid-cols-2 gap-4">
        <Card className="border-border">
          <CardContent className="p-6 space-y-3">
            <div className="flex items-center gap-2.5">
              <div className="h-9 w-9 rounded-xl bg-orange-500/10 flex items-center justify-center text-orange-600">
                <Compass className="h-5 w-5" />
              </div>
              <h2 className="text-lg font-bold text-foreground">Our Mission</h2>
            </div>
            <p className="text-sm text-muted-foreground leading-relaxed">
              To make business visibility more accessible by connecting Nigerian businesses with people, communities and digital advertising channels.
            </p>
          </CardContent>
        </Card>

        <Card className="border-border">
          <CardContent className="p-6 space-y-3">
            <div className="flex items-center gap-2.5">
              <div className="h-9 w-9 rounded-xl bg-red-500/10 flex items-center justify-center text-red-600">
                <Heart className="h-5 w-5" />
              </div>
              <h2 className="text-lg font-bold text-foreground">Our Vision</h2>
            </div>
            <p className="text-sm text-muted-foreground leading-relaxed">
              To grow a trusted Nigerian advertising network where every business can build visibility and every person can contribute through meaningful connections.
            </p>
          </CardContent>
        </Card>
      </div>

      {/* What We Help Businesses Do */}
      <div className="space-y-3">
        <div className="text-center md:text-left">
          <h2 className="text-lg font-bold text-foreground">What We Help Businesses Do</h2>
          <p className="text-xs text-muted-foreground">Practical growth channels designed for measurable outcomes.</p>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {[
            {
              feature: 'business_directory',
              icon: Building2,
              title: "Get Discovered",
              desc: "Businesses can establish a presence and showcase their business, contact details, and location in the directory.",
              color: "text-blue-500 bg-blue-500/10",
            },
            {
              feature: 'products_services',
              icon: Store,
              title: "Showcase Offerings",
              desc: "Highlight products and services directly on your profile so customer discovery converts into real inquiries.",
              color: "text-emerald-500 bg-emerald-500/10",
            },
            {
              feature: 'banner_ads',
              icon: Megaphone,
              title: "Get Visibility",
              desc: "Use available Banner Ads and featured placements to build visibility for your business.",
              color: "text-orange-500 bg-orange-500/10",
            },
            {
              feature: 'syndicate_campaigns',
              icon: Users,
              title: "Promote & Reach",
              desc: isEnabled('credit_tasks')
                ? "Use eligible Credit Tasks for community participation or work with the GGD Direct Team for managed promotion."
                : isEnabled('syndicate_non_whatsapp_channels')
                ? "Work with the GGD Direct Team for managed promotion across the channels available for your campaign."
                : "Work with the GGD Direct Team for managed promotion through the supported channels available to your campaign.",
              color: "text-purple-500 bg-purple-500/10",
            },
            {
              feature: 'blogmate_ai',
              icon: Sparkles,
              title: "Create Marketing Content",
              desc: "Use practical marketing and content creation tools, including BlogMate AI, to craft compelling copy and articles.",
              color: "text-pink-500 bg-pink-500/10",
            },
            {
              feature: 'wallet_funding',
              icon: TrendingUp,
              title: "Scale & Grow",
              desc: "The goal is to turn visibility, customer reach, and promotion into real, sustainable business opportunities.",
              color: "text-amber-500 bg-amber-500/10",
            },
          ]
            .filter(item => !item.feature || isEnabled(item.feature))
            .map((item, i) => (
              <Card key={i} className="border-border hover:border-orange-500/30 transition-colors">
                <CardContent className="p-4 space-y-2">
                  <div className={`h-8 w-8 rounded-lg flex items-center justify-center ${item.color}`}>
                    <item.icon className="h-4 w-4" />
                  </div>
                  <h3 className="text-sm font-bold text-foreground">{item.title}</h3>
                  <p className="text-xs text-muted-foreground leading-relaxed">{item.desc}</p>
                </CardContent>
              </Card>
            ))}
        </div>
      </div>

      {/* Growth Journey */}
      <Card className="border-border">
        <CardContent className="p-6 space-y-4">
          <h2 className="text-lg font-bold text-foreground">How GGD Helps You Grow</h2>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              {
                step: '01',
                title: isEnabled('business_directory') ? 'Get Discovered' : 'Verified Setup',
                desc: isEnabled('business_directory')
                  ? 'Create your business profile with contact links, products, and services in the directory.'
                  : 'Establish your verified business account with direct WhatsApp contact and verification.',
              },
              {
                step: '02',
                title: 'Create & Promote',
                desc: (() => {
                  const items: string[] = [];
                  if (isEnabled('blog_creator')) items.push('tools like AI Content Assistant');
                  if (isEnabled('banner_ads')) items.push('launch Banner Ads');
                  if (isEnabled('credit_tasks')) items.push('post promotional tasks');
                  if (items.length > 0) return `Craft marketing content with ${items.join(', ')}.`;
                  return 'Choose an available campaign option and review its audience, delivery requirements and pricing before launch.';
                })(),
              },
              {
                step: '03',
                title: 'Reach Customers',
                desc: isEnabled('syndicate_non_whatsapp_channels')
                  ? 'Participating people and local communities help extend campaign visibility across supported channels.'
                  : 'The GGD Direct Team helps coordinate campaign distribution through supported channels and relevant communities.',
              },
              {
                step: '04',
                title: 'Grow',
                desc: 'Convert increased visibility into direct inquiries, sales, and long-term customer relationships.',
              },
            ].map((s, i) => (
              <div key={i} className="space-y-1.5">
                <div className="text-xs font-black text-orange-500">{s.step}</div>
                <h4 className="text-sm font-bold text-foreground">{s.title}</h4>
                <p className="text-xs text-muted-foreground leading-relaxed">{s.desc}</p>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Footer Attribution */}
      <div className="text-center py-4 border-t border-border">
        <p className="text-xs text-muted-foreground">Engineered with passion by</p>
        <p className="text-sm font-bold bg-gradient-to-r from-orange-600 to-red-600 bg-clip-text text-transparent">
          Goodgift Digital
        </p>
        <p className="text-[10px] text-muted-foreground mt-1">
          © {new Date().getFullYear()} GGD Ad Network • Founded by Bethel Chukwunyere • Lagos, Nigeria. All rights reserved.
        </p>
      </div>

      {/* FULL FLYER MODAL */}
      {showFullFlyer && (
        <div className="fixed inset-0 z-50 bg-black/90 backdrop-blur-md flex items-center justify-center p-4">
          <div className="relative max-w-4xl w-full bg-slate-950 border border-slate-800 rounded-2xl overflow-hidden shadow-2xl">
            <div className="flex items-center justify-between p-3 border-b border-slate-800 bg-slate-900 text-white">
              <span className="text-xs font-bold text-orange-400">Bethel Chukwunyere - Official Executive Flyer</span>
              <button
                type="button"
                onClick={() => setShowFullFlyer(false)}
                className="p-1 rounded-lg hover:bg-white/10 text-white transition"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="p-2 sm:p-4 max-h-[80vh] overflow-auto flex items-center justify-center bg-black">
              <img
                src={ceo.flyerUrl}
                alt="Executive Keynote Flyer"
                className="max-h-[75vh] w-auto object-contain rounded-xl shadow-lg"
                referrerPolicy="no-referrer"
              />
            </div>
            <div className="p-3 bg-slate-900 border-t border-slate-800 flex items-center justify-between">
              <span className="text-[11px] text-slate-400">GGD Ad Network & Goodgift Digital</span>
              <Button
                size="sm"
                variant="outline"
                onClick={() => setShowFullFlyer(false)}
                className="rounded-xl text-xs h-8"
              >
                Close
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default AboutPage;


