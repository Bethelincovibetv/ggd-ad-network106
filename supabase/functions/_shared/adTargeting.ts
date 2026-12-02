export const NIGERIAN_STATES = [
  'Abia', 'Adamawa', 'Akwa Ibom', 'Anambra', 'Bauchi', 'Bayelsa', 'Benue', 'Borno',
  'Cross River', 'Delta', 'Ebonyi', 'Edo', 'Ekiti', 'Enugu', 'FCT', 'Gombe', 'Imo',
  'Jigawa', 'Kaduna', 'Kano', 'Katsina', 'Kebbi', 'Kogi', 'Kwara', 'Lagos',
  'Nasarawa', 'Niger', 'Ogun', 'Ondo', 'Osun', 'Oyo', 'Plateau', 'Rivers',
  'Sokoto', 'Taraba', 'Yobe', 'Zamfara',
] as const;

const STATE_CODES: Record<string, string> = {
  ab: 'Abia', ad: 'Adamawa', ak: 'Akwa Ibom', an: 'Anambra', ba: 'Bauchi',
  by: 'Bayelsa', be: 'Benue', bo: 'Borno', cr: 'Cross River', de: 'Delta',
  eb: 'Ebonyi', ed: 'Edo', ek: 'Ekiti', en: 'Enugu', fc: 'FCT', go: 'Gombe',
  im: 'Imo', ji: 'Jigawa', kd: 'Kaduna', kn: 'Kano', kt: 'Katsina', ke: 'Kebbi',
  ko: 'Kogi', kw: 'Kwara', la: 'Lagos', na: 'Nasarawa', ni: 'Niger', og: 'Ogun',
  on: 'Ondo', os: 'Osun', oy: 'Oyo', pl: 'Plateau', ri: 'Rivers', so: 'Sokoto',
  ta: 'Taraba', yo: 'Yobe', za: 'Zamfara',
};

const STATE_BY_NAME = new Map<string, string>();
for (const state of NIGERIAN_STATES) STATE_BY_NAME.set(state.toLowerCase(), state);
STATE_BY_NAME.set('abuja', 'FCT');
STATE_BY_NAME.set('federal capital territory', 'FCT');

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'this', 'that', 'your', 'you', 'are', 'was',
  'how', 'what', 'where', 'when', 'why', 'who', 'www', 'com', 'ng', 'about',
]);

export function normalizeNigerianState(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  let normalized = value.trim().toLowerCase().replace(/^ng-/, '');
  normalized = normalized.replace(/,\s*nigeria$/i, '').replace(/\s+state$/i, '').trim();
  if (normalized === 'fct' || normalized === 'federal capital territory') return 'FCT';
  if (STATE_CODES[normalized]) return STATE_CODES[normalized];
  return STATE_BY_NAME.get(normalized) || null;
}

export function getStateTargetAliases(state: string): string[] {
  if (state === 'FCT') return ['FCT', 'Abuja', 'Federal Capital Territory'];
  return [state, `${state} State`];
}

function isNationwideTarget(value: unknown): boolean {
  if (typeof value !== 'string' || value.trim() === '') return true;
  return new Set(['all', 'all nigeria', 'nigeria', 'nationwide']).has(value.trim().toLowerCase());
}

function tokenize(value: unknown): string[] {
  if (typeof value !== 'string') return [];
  return value
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((term) => term.length > 2 && !STOP_WORDS.has(term))
    .slice(0, 40);
}

function adContextTokens(ad: TargetableAd): { title: string[]; other: string[] } {
  const title = tokenize(ad.title);
  const other = tokenize(ad.description);
  if (ad.creative_meta && typeof ad.creative_meta === 'object' && !Array.isArray(ad.creative_meta)) {
    const meta = ad.creative_meta as Record<string, unknown>;
    other.push(...tokenize(meta.category));
    if (typeof meta.context_keywords === 'string') other.push(...tokenize(meta.context_keywords));
    if (Array.isArray(meta.context_keywords)) {
      for (const keyword of meta.context_keywords.slice(0, 12)) other.push(...tokenize(keyword));
    }
  }
  return { title, other };
}

export interface TargetableAd {
  id: string;
  title?: string | null;
  description?: string | null;
  target_state?: string | null;
  creative_meta?: unknown;
}

export interface AdTargetContext {
  state?: string | null;
  q?: string | null;
  category?: string | null;
  keywords?: string | null;
}

export function rankEligibleAds<T extends TargetableAd>(
  ads: T[],
  context: AdTargetContext,
): T[] {
  const visitorState = normalizeNigerianState(context.state);
  const terms = Array.from(new Set([
    ...tokenize(context.q),
    ...tokenize(context.category),
    ...tokenize(context.keywords),
  ])).slice(0, 24);

  return ads
    .map((ad, index) => {
      const target = ad.target_state;
      const nationwide = isNationwideTarget(target);
      const targetState = normalizeNigerianState(target);
      const eligible = nationwide || (!!visitorState && targetState === visitorState);
      const tokens = adContextTokens(ad);
      const contextScore = terms.reduce((score, term) => {
        if (tokens.title.includes(term)) return score + 5;
        if (tokens.other.includes(term)) return score + 2;
        return score;
      }, 0);
      return {
        ad,
        index,
        eligible,
        localScore: !nationwide && visitorState && targetState === visitorState ? 1 : 0,
        contextScore,
      };
    })
    .filter((item) => item.eligible)
    .sort((a, b) => b.localScore - a.localScore || b.contextScore - a.contextScore || a.index - b.index)
    .map((item) => item.ad);
}