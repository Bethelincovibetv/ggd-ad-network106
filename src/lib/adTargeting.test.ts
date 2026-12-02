import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeNigerianState, rankEligibleAds } from '../../supabase/functions/_shared/adTargeting';

const ads = [
  { id: 'lagos', title: 'Lagos Fashion Offer', description: 'Ankara clothing', target_state: 'Lagos' },
  { id: 'national', title: 'Nationwide Fashion Offer', description: 'Ankara styles', target_state: null },
  { id: 'kano', title: 'Kano Phone Deals', description: 'Affordable devices', target_state: 'Kano' },
];

test('normalizes Nigerian state names, FCT aliases, and edge region codes', () => {
  assert.equal(normalizeNigerianState('Lagos State'), 'Lagos');
  assert.equal(normalizeNigerianState('Abuja'), 'FCT');
  assert.equal(normalizeNigerianState('NG-LA'), 'Lagos');
  assert.equal(normalizeNigerianState('not-a-state'), null);
});

test('only returns campaigns nationwide or targeted to the visitor state', () => {
  const result = rankEligibleAds(ads, { state: 'Lagos' });
  assert.deepEqual(result.map((ad) => ad.id), ['lagos', 'national']);
});

test('prefers state campaigns, then ranks relevant campaign copy within the eligible set', () => {
  const result = rankEligibleAds(ads, { state: 'Lagos', q: 'Ankara clothing' });
  assert.deepEqual(result.map((ad) => ad.id), ['lagos', 'national']);
});

test('without a known state, excludes state-only campaigns', () => {
  const result = rankEligibleAds(ads, { q: 'phone deals' });
  assert.deepEqual(result.map((ad) => ad.id), ['national']);
});

test('uses approved plain creative metadata keywords for contextual matching', () => {
  const result = rankEligibleAds([
    { id: 'meta', title: 'Local special', target_state: null, creative_meta: { context_keywords: ['solar power'] } },
    { id: 'other', title: 'Local special', target_state: null },
  ], { keywords: 'solar power' });
  assert.deepEqual(result.map((ad) => ad.id), ['meta', 'other']);
});