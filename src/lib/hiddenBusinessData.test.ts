import { describe, expect, it } from 'vitest';
import {
  GGD_INDUSTRY_CATEGORIES,
  HIDDEN_BUSINESS_INDUSTRIES,
  buildCampaignBriefText,
  calculateMonthlyNairaSimulation,
  filterIndustries,
  formatNaira,
} from './hiddenBusinessData';

describe('hiddenBusinessData — 18 GGD Ad Network Industries & Naira Simulator', () => {
  it('contains all 18 exact GGD Ad Network categories with 3–4 rich ideas each', () => {
    expect(HIDDEN_BUSINESS_INDUSTRIES).toHaveLength(18);
    const names = HIDDEN_BUSINESS_INDUSTRIES.map((item) => item.name);
    expect(names).toEqual([...GGD_INDUSTRY_CATEGORIES]);

    for (const industry of HIDDEN_BUSINESS_INDUSTRIES) {
      expect(industry.ideas.length).toBeGreaterThanOrEqual(3);
      expect(industry.ideas.length).toBeLessThanOrEqual(4);
      expect(industry.sectorSummary.trim().length).toBeGreaterThan(15);

      for (const idea of industry.ideas) {
        expect(idea.title.trim().length).toBeGreaterThan(5);
        expect(idea.leveragedAsset.trim().length).toBeGreaterThan(5);
        expect(idea.launchSteps).toHaveLength(3);
        expect(idea.syndicateHook.trim().length).toBeGreaterThan(15);
        expect(idea.bannerAdHeadline.trim().length).toBeGreaterThan(10);
        expect(idea.defaultVolume).toBeGreaterThanOrEqual(idea.minVolume);
        expect(idea.defaultVolume).toBeLessThanOrEqual(idea.maxVolume);
        expect(idea.defaultPriceNgn).toBeGreaterThanOrEqual(idea.minPriceNgn);
        expect(idea.defaultPriceNgn).toBeLessThanOrEqual(idea.maxPriceNgn);
      }
    }
  });

  it('filters industries accurately by industry name or hidden business keyword', () => {
    expect(filterIndustries('')).toHaveLength(18);
    expect(filterIndustries('   ')).toHaveLength(18);

    const posMatches = filterIndustries('POS & Fintech');
    expect(posMatches.map((i) => i.name)).toContain('POS & Fintech');

    const solarMatches = filterIndustries('solar');
    expect(solarMatches.length).toBeGreaterThan(0);

    expect(filterIndustries('xyznonexistentsector123')).toHaveLength(0);
  });

  it('calculates exact Naira monthly gross, net profit, annual profit, and payback months', () => {
    const res = calculateMonthlyNairaSimulation({
      volume: 50,
      priceNgn: 10000,
      marginPct: 40,
      startupCapitalNgn: 100000,
    });

    expect(res.grossMonthlyNgn).toBe(500000);
    expect(res.netMonthlyProfitNgn).toBe(200000);
    expect(res.annualExtraProfitNgn).toBe(2400000);
    expect(res.paybackMonths).toBe(0.5);

    const zeroRes = calculateMonthlyNairaSimulation({
      volume: 0,
      priceNgn: 5000,
      marginPct: 50,
      startupCapitalNgn: 20000,
    });
    expect(zeroRes.grossMonthlyNgn).toBe(0);
    expect(zeroRes.netMonthlyProfitNgn).toBe(0);
    expect(zeroRes.paybackMonths).toBeNull();
  });

  it('formats Naira currency and builds clean Syndicate/Banner brief text', () => {
    expect(formatNaira(185000)).toBe('₦185,000');

    const pos = HIDDEN_BUSINESS_INDUSTRIES.find((i) => i.name === 'POS & Fintech')!;
    const idea = pos.ideas[0];
    const sim = calculateMonthlyNairaSimulation({
      volume: 100,
      priceNgn: 1000,
      marginPct: 70,
      startupCapitalNgn: 25000,
    });

    const brief = buildCampaignBriefText({
      industryName: pos.name,
      idea,
      simulation: sim,
      volume: 100,
      priceNgn: 1000,
      marginPct: 70,
      channel: 'both',
    });

    expect(brief).toContain('POS & Fintech');
    expect(brief).toContain(idea.title);
    expect(brief).toContain('₦70,000');
    expect(brief).toContain(idea.syndicateHook);
  });
});
