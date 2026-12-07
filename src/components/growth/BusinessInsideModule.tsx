import React, { useEffect, useMemo, useState } from 'react';
import {
  Sprout,
  Car,
  Scissors,
  Hammer,
  Globe,
  GraduationCap,
  Music,
  Shirt,
  Landmark,
  Utensils,
  HeartPulse,
  Hotel,
  Truck,
  Smartphone,
  Briefcase,
  Building2,
  ShoppingBag,
  Cpu,
  Search,
  X,
  ArrowRight,
  RotateCcw,
  SlidersHorizontal,
  Megaphone,
  Minus,
  Plus,
  CheckCircle2,
} from 'lucide-react';
import {
  HIDDEN_BUSINESS_INDUSTRIES,
  HiddenBusinessIdea,
  IndustryIconKey,
  IndustryPlaybook,
  calculateMonthlyNairaSimulation,
  filterIndustries,
  formatNaira,
} from '@/lib/hiddenBusinessData';
import PromoteHiddenBusinessModal from '@/components/growth/PromoteHiddenBusinessModal';

interface BusinessInsideModuleProps {
  onNavigate?: (tab: string) => void;
  initialIndustryId?: string;
}

const INDUSTRY_ICONS: Record<IndustryIconKey, React.ComponentType<{ className?: string }>> = {
  sprout: Sprout,
  car: Car,
  scissors: Scissors,
  hammer: Hammer,
  globe: Globe,
  'graduation-cap': GraduationCap,
  music: Music,
  shirt: Shirt,
  landmark: Landmark,
  utensils: Utensils,
  'heart-pulse': HeartPulse,
  hotel: Hotel,
  truck: Truck,
  smartphone: Smartphone,
  briefcase: Briefcase,
  building: Building2,
  'shopping-bag': ShoppingBag,
  cpu: Cpu,
};

export const BusinessInsideModule: React.FC<BusinessInsideModuleProps> = ({
  onNavigate,
  initialIndustryId,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedIndustryId, setSelectedIndustryId] = useState<string>(
    initialIndustryId || HIDDEN_BUSINESS_INDUSTRIES[0].id
  );

  const filteredIndustries = useMemo(
    () => filterIndustries(searchQuery, HIDDEN_BUSINESS_INDUSTRIES),
    [searchQuery]
  );

  const activeIndustry: IndustryPlaybook | null = useMemo(() => {
    if (filteredIndustries.length === 0) return null;
    return (
      filteredIndustries.find((ind) => ind.id === selectedIndustryId) ||
      filteredIndustries[0]
    );
  }, [filteredIndustries, selectedIndustryId]);

  const [selectedIdeaId, setSelectedIdeaId] = useState<string>(
    HIDDEN_BUSINESS_INDUSTRIES[0].ideas[0].id
  );

  const activeIdea: HiddenBusinessIdea | null = useMemo(() => {
    if (!activeIndustry) return null;
    return (
      activeIndustry.ideas.find((idea) => idea.id === selectedIdeaId) ||
      activeIndustry.ideas[0]
    );
  }, [activeIndustry, selectedIdeaId]);

  const [volume, setVolume] = useState<number>(
    HIDDEN_BUSINESS_INDUSTRIES[0].ideas[0].defaultVolume
  );
  const [priceNgn, setPriceNgn] = useState<number>(
    HIDDEN_BUSINESS_INDUSTRIES[0].ideas[0].defaultPriceNgn
  );
  const [marginPct, setMarginPct] = useState<number>(
    HIDDEN_BUSINESS_INDUSTRIES[0].ideas[0].defaultMarginPct
  );
  const [promoModalOpen, setPromoModalOpen] = useState(false);

  // Sync simulator sliders whenever the active Hidden Business changes
  useEffect(() => {
    if (!activeIdea) return;
    setSelectedIdeaId(activeIdea.id);
    setVolume(activeIdea.defaultVolume);
    setPriceNgn(activeIdea.defaultPriceNgn);
    setMarginPct(activeIdea.defaultMarginPct);
  }, [activeIdea?.id]);

  const simulation = useMemo(() => {
    if (!activeIdea) {
      return calculateMonthlyNairaSimulation({
        volume: 0,
        priceNgn: 0,
        marginPct: 40,
        startupCapitalNgn: 0,
      });
    }
    return calculateMonthlyNairaSimulation({
      volume,
      priceNgn,
      marginPct,
      startupCapitalNgn: activeIdea.startupCapitalNgn,
    });
  }, [activeIdea, volume, priceNgn, marginPct]);

  const handleSelectIndustry = (industry: IndustryPlaybook) => {
    setSelectedIndustryId(industry.id);
    const firstIdea = industry.ideas[0];
    if (firstIdea) {
      setSelectedIdeaId(firstIdea.id);
      setVolume(firstIdea.defaultVolume);
      setPriceNgn(firstIdea.defaultPriceNgn);
      setMarginPct(firstIdea.defaultMarginPct);
    }
  };

  const handleSelectIdea = (idea: HiddenBusinessIdea) => {
    setSelectedIdeaId(idea.id);
    setVolume(idea.defaultVolume);
    setPriceNgn(idea.defaultPriceNgn);
    setMarginPct(idea.defaultMarginPct);
  };

  const handleResetSimulator = () => {
    if (!activeIdea) return;
    setVolume(activeIdea.defaultVolume);
    setPriceNgn(activeIdea.defaultPriceNgn);
    setMarginPct(activeIdea.defaultMarginPct);
  };

  const stepVolume = (delta: number) => {
    if (!activeIdea) return;
    setVolume((prev) =>
      Math.min(activeIdea.maxVolume, Math.max(activeIdea.minVolume, prev + delta))
    );
  };

  const stepPrice = (delta: number) => {
    if (!activeIdea) return;
    setPriceNgn((prev) =>
      Math.min(activeIdea.maxPriceNgn, Math.max(activeIdea.minPriceNgn, prev + delta))
    );
  };

  return (
    <section
      aria-label="The Business Inside Your Business"
      className="relative overflow-hidden rounded-2xl sm:rounded-3xl bg-[#06090F] text-slate-100 border border-white/10 shadow-[0_24px_80px_-24px_rgba(0,0,0,0.85)] font-['Plus_Jakarta_Sans',ui-sans-serif,system-ui,sans-serif]"
    >
      {/* Subtle Ambient Emerald & Gold Atmospheric Gradient */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_75%_45%_at_15%_0%,rgba(16,185,129,0.14),transparent_65%),radial-gradient(ellipse_60%_40%_at_90%_12%,rgba(245,158,11,0.11),transparent_60%)]"
      />

      <div className="relative p-4 sm:p-6 lg:p-8 space-y-6">
        {/* Top Module Header */}
        <header className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-white/10 pb-5">
          <div className="space-y-2 max-w-2xl">
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-emerald-400">
              GGD Ad Network · 18-Sector Revenue Lab
            </p>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
              The Business Inside Your Business
            </h1>
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              Discover hidden Nigerian revenue streams you can launch immediately using your existing customers, floor space, or equipment—then simulate your monthly Naira (₦) upside.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              disabled={!activeIdea}
              onClick={() => setPromoModalOpen(true)}
              className="min-h-[44px] px-4 py-2.5 rounded-xl bg-gradient-to-r from-emerald-400 via-emerald-500 to-amber-400 hover:brightness-105 disabled:opacity-45 text-slate-950 font-bold text-xs sm:text-sm inline-flex items-center justify-center gap-2 transition-all cursor-pointer shadow-[0_12px_30px_-10px_rgba(16,185,129,0.55)]"
            >
              <Megaphone className="h-4 w-4 shrink-0" />
              Promote via GGD Syndicate &amp; Banner Ads
            </button>
          </div>
        </header>

        {/* Searchable 18-Category Industry Selector */}
        <div className="space-y-3.5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-xl">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search all 18 industries or ideas (e.g. POS, Salon, Solar, Food)..."
                aria-label="Search industries"
                className="w-full min-h-[44px] pl-10 pr-10 py-2.5 rounded-xl bg-white/[0.04] border border-white/12 text-sm text-white placeholder:text-slate-400 focus:outline-none focus:border-emerald-400/70 focus:bg-white/[0.07] transition-colors"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 h-8 w-8 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 inline-flex items-center justify-center cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            <p className="text-xs text-slate-400 tabular-nums">
              Showing{' '}
              <span className="font-semibold text-emerald-300">
                {filteredIndustries.length}
              </span>{' '}
              of {HIDDEN_BUSINESS_INDUSTRIES.length} GGD industries
            </p>
          </div>

          {filteredIndustries.length === 0 ? (
            <div className="rounded-2xl border border-white/10 bg-white/[0.03] backdrop-blur-xl p-6 sm:p-8 text-center space-y-3">
              <p className="text-sm font-semibold text-white">
                No industries matched &ldquo;{searchQuery}&rdquo;
              </p>
              <p className="text-xs text-slate-400">
                Try searching by sector (like Agriculture, Logistics, POS &amp; Fintech) or clear your filter to browse all 18 categories.
              </p>
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-emerald-400/40 bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-200 text-xs font-semibold cursor-pointer transition-colors"
              >
                Reset Industry Filter
              </button>
            </div>
          ) : (
            <div
              role="tablist"
              aria-label="GGD Ad Network Industries"
              className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2"
            >
              {filteredIndustries.map((industry) => {
                const Icon = INDUSTRY_ICONS[industry.iconKey];
                const isSelected = activeIndustry?.id === industry.id;
                return (
                  <button
                    key={industry.id}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    onClick={() => handleSelectIndustry(industry)}
                    className={`min-h-[48px] px-3 py-2.5 rounded-xl border text-left transition-all cursor-pointer flex items-center gap-2.5 min-w-0 ${
                      isSelected
                        ? 'border-emerald-400/70 bg-gradient-to-br from-emerald-500/20 via-emerald-500/10 to-amber-500/15 text-white shadow-[0_8px_24px_-12px_rgba(16,185,129,0.6)]'
                        : 'border-white/10 bg-white/[0.03] hover:bg-white/[0.06] hover:border-white/20 text-slate-300'
                    }`}
                  >
                    <span
                      className={`h-8 w-8 rounded-lg shrink-0 grid place-items-center transition-colors ${
                        isSelected
                          ? 'bg-emerald-400/20 text-emerald-300'
                          : 'bg-white/[0.05] text-slate-400'
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-xs font-semibold leading-tight truncate">
                        {industry.name}
                      </span>
                      <span className="block text-[10px] text-slate-400 tabular-nums mt-0.5">
                        {industry.ideas.length} streams
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Main Split Workspace: Hidden Business Cards + Naira Simulator */}
        {activeIndustry && activeIdea && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start pt-1">
            {/* Left Column: Selected Industry & 3–4 Hidden Business Opportunities */}
            <div className="lg:col-span-7 space-y-4 min-w-0">
              <div className="rounded-2xl border border-white/10 bg-white/[0.03] backdrop-blur-xl p-4 sm:p-5 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-lg sm:text-xl font-bold text-white">
                    {activeIndustry.name}
                  </h2>
                  <span className="text-xs text-amber-300 font-medium tabular-nums">
                    {activeIndustry.ideas.length} Hidden Businesses Ready
                  </span>
                </div>
                <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                  {activeIndustry.sectorSummary}
                </p>
                <p className="text-[11px] text-slate-400 pt-1">
                  Existing Assets Leveraged: <span className="text-slate-200">{activeIndustry.existingAssetAnchor}</span>
                </p>
              </div>

              <div className="space-y-3">
                {activeIndustry.ideas.map((idea, idx) => {
                  const isActive = idea.id === activeIdea.id;
                  const baseline = calculateMonthlyNairaSimulation({
                    volume: idea.defaultVolume,
                    priceNgn: idea.defaultPriceNgn,
                    marginPct: idea.defaultMarginPct,
                    startupCapitalNgn: idea.startupCapitalNgn,
                  });

                  return (
                    <article
                      key={idea.id}
                      className={`rounded-2xl border backdrop-blur-xl p-4 sm:p-5 transition-all ${
                        isActive
                          ? 'border-emerald-400/60 bg-white/[0.06] shadow-[0_14px_40px_-18px_rgba(16,185,129,0.45)]'
                          : 'border-white/10 bg-white/[0.03] hover:border-white/20 hover:bg-white/[0.045]'
                      }`}
                    >
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                        <div className="space-y-1 min-w-0">
                          <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-amber-300/90 tabular-nums">
                            Stream 0{idx + 1} · {idea.effortLevel} · Est. Setup {formatNaira(idea.startupCapitalNgn)}
                          </p>
                          <h3 className="text-base sm:text-lg font-bold text-white leading-snug">
                            {idea.title}
                          </h3>
                          <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                            {idea.tagline}
                          </p>
                        </div>

                        <div className="sm:text-right shrink-0 pt-1 sm:pt-0">
                          <p className="text-[11px] text-slate-400">Baseline Profit / mo</p>
                          <p className="text-base sm:text-lg font-bold text-emerald-400 tabular-nums font-mono">
                            {formatNaira(baseline.netMonthlyProfitNgn)}
                          </p>
                        </div>
                      </div>

                      <p className="text-xs text-slate-400 mt-3 pt-3 border-t border-white/10">
                        Uses: <span className="text-slate-200">{idea.leveragedAsset}</span>
                      </p>

                      <ol className="mt-3 space-y-1.5">
                        {idea.launchSteps.map((step, sIdx) => (
                          <li
                            key={sIdx}
                            className="text-xs text-slate-300 flex items-start gap-2 leading-relaxed"
                          >
                            <span className="font-mono text-[11px] font-semibold text-emerald-400 shrink-0 mt-0.5 tabular-nums">
                              {sIdx + 1}.
                            </span>
                            <span>{step}</span>
                          </li>
                        ))}
                      </ol>

                      <div className="mt-4 pt-3 border-t border-white/10 flex flex-wrap items-center gap-2.5">
                        <button
                          type="button"
                          onClick={() => handleSelectIdea(idea)}
                          className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-all cursor-pointer ${
                            isActive
                              ? 'bg-emerald-500/20 border border-emerald-400/50 text-emerald-200'
                              : 'bg-white/[0.05] border border-white/12 text-slate-100 hover:bg-white/[0.1]'
                          }`}
                        >
                          {isActive ? (
                            <>
                              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                              Loaded in Simulator
                            </>
                          ) : (
                            <>
                              <SlidersHorizontal className="h-3.5 w-3.5 text-amber-300" />
                              Simulate in Naira (₦)
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            handleSelectIdea(idea);
                            setPromoModalOpen(true);
                          }}
                          className="min-h-[44px] px-3.5 py-2 rounded-xl border border-amber-400/30 bg-amber-400/10 hover:bg-amber-400/20 text-amber-200 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                        >
                          Promote This Stream
                          <ArrowRight className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            </div>

            {/* Right Column: Interactive Naira (₦) Revenue Simulator */}
            <aside
              aria-label="Interactive Naira Revenue Simulator"
              className="lg:col-span-5 lg:sticky lg:top-6 rounded-2xl border border-amber-400/25 bg-[#0A101C]/90 backdrop-blur-2xl p-4 sm:p-6 space-y-5 shadow-[0_20px_60px_-24px_rgba(245,158,11,0.22)]"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-amber-300">
                    Interactive Naira (₦) Simulator
                  </p>
                  <h2 className="text-base sm:text-lg font-bold text-white mt-0.5 leading-snug">
                    {activeIdea.title}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={handleResetSimulator}
                  title="Reset sliders to industry baseline"
                  className="min-h-[38px] px-2.5 py-1.5 rounded-lg border border-white/10 bg-white/[0.04] hover:bg-white/[0.09] text-[11px] font-medium text-slate-300 inline-flex items-center gap-1 shrink-0 cursor-pointer transition-colors"
                >
                  <RotateCcw className="h-3 w-3" />
                  Reset
                </button>
              </div>

              {/* Hero Focal Output: Estimated Extra Monthly Profit */}
              <div className="rounded-xl border border-emerald-400/25 bg-gradient-to-br from-emerald-500/12 via-emerald-950/30 to-amber-500/10 p-4 space-y-3">
                <div>
                  <p className="text-xs text-slate-300">
                    Estimated Extra Monthly Profit
                  </p>
                  <p
                    data-testid="sim-monthly-profit"
                    className="text-3xl sm:text-4xl font-extrabold tracking-tight bg-gradient-to-r from-emerald-300 via-emerald-200 to-amber-300 bg-clip-text text-transparent tabular-nums font-mono mt-1"
                  >
                    {formatNaira(simulation.netMonthlyProfitNgn)}
                  </p>
                </div>

                <div className="grid grid-cols-3 gap-2 pt-3 border-t border-white/10">
                  <div>
                    <p className="text-[10px] text-slate-400">Monthly Gross</p>
                    <p
                      data-testid="sim-monthly-gross"
                      className="text-xs sm:text-sm font-bold text-white tabular-nums font-mono mt-0.5"
                    >
                      {formatNaira(simulation.grossMonthlyNgn)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] text-slate-400">Annual Profit</p>
                    <p
                      data-testid="sim-annual-profit"
                      className="text-xs sm:text-sm font-bold text-amber-300 tabular-nums font-mono mt-0.5"
                    >
                      {formatNaira(simulation.annualExtraProfitNgn)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] text-slate-400">Est. Payback</p>
                    <p className="text-xs sm:text-sm font-bold text-emerald-300 tabular-nums font-mono mt-0.5">
                      {simulation.paybackMonths ? `${simulation.paybackMonths} mo` : '—'}
                    </p>
                  </div>
                </div>
              </div>

              {/* Slider 1: Customer / Sales Volume */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="sim-volume-slider"
                    className="text-xs font-semibold text-slate-200"
                  >
                    {activeIdea.volumeLabel}
                  </label>
                  <span className="text-sm font-bold text-emerald-300 tabular-nums font-mono">
                    {volume.toLocaleString('en-NG')}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    aria-label="Decrease volume"
                    onClick={() => stepVolume(-activeIdea.volumeStep)}
                    className="h-10 w-10 shrink-0 rounded-xl border border-white/12 bg-white/[0.04] hover:bg-white/[0.1] text-slate-200 grid place-items-center cursor-pointer transition-colors"
                  >
                    <Minus className="h-3.5 w-3.5" />
                  </button>
                  <input
                    id="sim-volume-slider"
                    type="range"
                    min={activeIdea.minVolume}
                    max={activeIdea.maxVolume}
                    step={activeIdea.volumeStep}
                    value={volume}
                    onChange={(e) => setVolume(Number(e.target.value))}
                    className="w-full h-2 rounded-full accent-emerald-400 cursor-pointer bg-white/15"
                  />
                  <button
                    type="button"
                    aria-label="Increase volume"
                    onClick={() => stepVolume(activeIdea.volumeStep)}
                    className="h-10 w-10 shrink-0 rounded-xl border border-white/12 bg-white/[0.04] hover:bg-white/[0.1] text-slate-200 grid place-items-center cursor-pointer transition-colors"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="flex justify-between text-[10px] text-slate-400 tabular-nums font-mono">
                  <span>{activeIdea.minVolume.toLocaleString('en-NG')}</span>
                  <span>{activeIdea.maxVolume.toLocaleString('en-NG')}</span>
                </div>
              </div>

              {/* Slider 2: Unit Pricing in Naira */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="sim-price-slider"
                    className="text-xs font-semibold text-slate-200"
                  >
                    Unit Price (₦)
                  </label>
                  <span className="text-sm font-bold text-amber-300 tabular-nums font-mono">
                    {formatNaira(priceNgn)}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    aria-label="Decrease price"
                    onClick={() => stepPrice(-activeIdea.priceStepNgn)}
                    className="h-10 w-10 shrink-0 rounded-xl border border-white/12 bg-white/[0.04] hover:bg-white/[0.1] text-slate-200 grid place-items-center cursor-pointer transition-colors"
                  >
                    <Minus className="h-3.5 w-3.5" />
                  </button>
                  <input
                    id="sim-price-slider"
                    type="range"
                    min={activeIdea.minPriceNgn}
                    max={activeIdea.maxPriceNgn}
                    step={activeIdea.priceStepNgn}
                    value={priceNgn}
                    onChange={(e) => setPriceNgn(Number(e.target.value))}
                    className="w-full h-2 rounded-full accent-amber-400 cursor-pointer bg-white/15"
                  />
                  <button
                    type="button"
                    aria-label="Increase price"
                    onClick={() => stepPrice(activeIdea.priceStepNgn)}
                    className="h-10 w-10 shrink-0 rounded-xl border border-white/12 bg-white/[0.04] hover:bg-white/[0.1] text-slate-200 grid place-items-center cursor-pointer transition-colors"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="flex justify-between text-[10px] text-slate-400 tabular-nums font-mono">
                  <span>{formatNaira(activeIdea.minPriceNgn)}</span>
                  <span>{formatNaira(activeIdea.maxPriceNgn)}</span>
                </div>
              </div>

              {/* Slider 3: Net Operating Margin % */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="sim-margin-slider"
                    className="text-xs font-semibold text-slate-200"
                  >
                    Estimated Net Margin
                  </label>
                  <span className="text-sm font-bold text-slate-100 tabular-nums font-mono">
                    {marginPct}%
                  </span>
                </div>
                <input
                  id="sim-margin-slider"
                  type="range"
                  min={15}
                  max={92}
                  step={1}
                  value={marginPct}
                  onChange={(e) => setMarginPct(Number(e.target.value))}
                  className="w-full h-2 rounded-full accent-emerald-400 cursor-pointer bg-white/15"
                />
                <div className="flex justify-between text-[10px] text-slate-400 tabular-nums font-mono">
                  <span>15% conservative</span>
                  <span>Baseline: {activeIdea.defaultMarginPct}%</span>
                  <span>92%</span>
                </div>
              </div>

              {/* Primary Simulator CTA */}
              <button
                type="button"
                onClick={() => setPromoModalOpen(true)}
                className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-gradient-to-r from-emerald-400 via-emerald-500 to-amber-400 hover:brightness-105 text-slate-950 font-bold text-xs sm:text-sm inline-flex items-center justify-center gap-2 transition-all cursor-pointer shadow-[0_12px_30px_-10px_rgba(16,185,129,0.5)]"
              >
                <Megaphone className="h-4 w-4 shrink-0" />
                Promote via GGD Syndicate &amp; Banner Ads
              </button>
            </aside>
          </div>
        )}
      </div>

      {/* GGD Syndicate & Banner Ads Promotion Modal */}
      {activeIndustry && activeIdea && (
        <PromoteHiddenBusinessModal
          open={promoModalOpen}
          onOpenChange={setPromoModalOpen}
          industryName={activeIndustry.name}
          idea={activeIdea}
          simulation={simulation}
          volume={volume}
          priceNgn={priceNgn}
          marginPct={marginPct}
          onNavigate={onNavigate}
        />
      )}
    </section>
  );
};

export default BusinessInsideModule;
