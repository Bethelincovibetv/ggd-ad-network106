import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { getStateTargetAliases, normalizeNigerianState, rankEligibleAds } from '../_shared/adTargeting.ts'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
}

const responseHeaders = { ...corsHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }
const TRACKABLE_EVENTS = new Set([
  'click',
  'cta_click',
  'impression',
  'view',
  'scratch_reveal',
  'cube_interaction',
  'glitter_spark',
  'swipe',
  'reveal',
  'wheel_spin',
  'expand',
  'collapse',
  'game_start',
  'game_complete',
  'drag_drop',
  'tap_pop',
  'carousel_spin',
  'parallax_move',
])
const ALLOWED_ANIMATIONS = new Set([
  'none',
  'pulse_glow',
  'cube_3d',
  'scratch_reveal',
  'glitter_ad',
  'swipe_deck',
  'drag_drop',
  'shake_reveal',
  'swipe_reveal',
  'spin_wheel',
  'tap_pop',
  'parallax_3d',
  'carousel_3d',
  'mini_game',
  'expandable_banner',
])
const AD_FIELDS = 'id, title, description, image_url, target_url, target_state, ad_type, approved, animation_type, creative_meta'

function cleanText(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return ''
  return Array.from(value.replace(/[<>]/g, ''), (ch) => {
    const code = ch.charCodeAt(0)
    return code <= 31 || code === 127 ? ' ' : ch
  }).join('').trim().slice(0, maxLen)
}

function cleanHex(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  const t = value.trim()
  return /^#[0-9a-fA-F]{6}$/.test(t) ? t.toLowerCase() : undefined
}

function cleanMediaUrl(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  const t = value.trim()
  if (!t || t.length > 600) return undefined
  if (t.startsWith('/') && !t.startsWith('//')) return t
  try {
    const u = new URL(t)
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString() : undefined
  } catch {
    return undefined
  }
}

function sanitizeCreativeMeta(rawMeta: unknown): Record<string, unknown> {
  if (!rawMeta || typeof rawMeta !== 'object' || Array.isArray(rawMeta)) return {}
  const src = rawMeta as Record<string, unknown>
  const out: Record<string, unknown> = {}
  const accent = cleanHex(src.accent_color)
  if (accent) out.accent_color = accent
  const cta = cleanText(src.cta_label, 40)
  if (cta) out.cta_label = cta
  const reveal = cleanText(src.reveal_message, 180)
  if (reveal) out.reveal_message = reveal
  const secImg = cleanMediaUrl(src.secondary_image_url)
  if (secImg) out.secondary_image_url = secImg
  const before = cleanText(src.before_label, 32)
  if (before) out.before_label = before
  const after = cleanText(src.after_label, 32)
  if (after) out.after_label = after
  const expHead = cleanText(src.expanded_headline, 90)
  if (expHead) out.expanded_headline = expHead
  const expBody = cleanText(src.expanded_body, 280)
  if (expBody) out.expanded_body = expBody
  const dragPrompt = cleanText(src.drag_prompt, 64)
  if (dragPrompt) out.drag_prompt = dragPrompt
  const rewardLabel = cleanText(src.game_reward_label, 80)
  if (rewardLabel) out.game_reward_label = rewardLabel
  if (typeof src.game_goal === 'number' && Number.isFinite(src.game_goal)) {
    out.game_goal = Math.max(3, Math.min(8, Math.round(src.game_goal)))
  }
  if (Array.isArray(src.wheel_prizes)) {
    const prizes = src.wheel_prizes.slice(0, 6).map((p) => cleanText(p, 28)).filter(Boolean)
    if (prizes.length >= 2) out.wheel_prizes = prizes
  }
  if (Array.isArray(src.cards)) {
    const cards = src.cards.slice(0, 5)
      .filter((c) => c && typeof c === 'object' && !Array.isArray(c))
      .map((c) => {
        const rec = c as Record<string, unknown>
        const title = cleanText(rec.title, 70)
        const subtitle = cleanText(rec.subtitle, 120)
        return title ? (subtitle ? { title, subtitle } : { title }) : null
      })
      .filter(Boolean)
    if (cards.length > 0) out.cards = cards
  }
  return out
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: responseHeaders })
}

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
}

function getHeaderState(req: Request): string | null {
  const country = (req.headers.get('x-vercel-ip-country') || req.headers.get('cf-ipcountry') || '').toUpperCase()
  if (country && country !== 'NG') return null
  const region = req.headers.get('x-vercel-ip-country-region') || req.headers.get('cf-region-code')
  return normalizeNigerianState(region)
}

function boundedParam(value: string | null, maxLength: number): string {
  return (value || '').trim().slice(0, maxLength)
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders })
  if (req.method !== 'GET' && req.method !== 'POST') return jsonResponse({ error: 'Method not allowed' }, 405)

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')
    const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
    if (!supabaseUrl || !supabaseKey) return jsonResponse({ error: 'Ad delivery is temporarily unavailable' }, 503)
    const supabase = createClient(supabaseUrl, supabaseKey)
    const url = new URL(req.url)

    let body: Record<string, unknown> = {}
    if (req.method === 'POST') {
      const parsed = await req.json().catch(() => null)
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return jsonResponse({ error: 'A valid JSON object is required' }, 400)
      }
      body = parsed as Record<string, unknown>
    }

    const adIdValue = typeof body.ad_id === 'string' ? body.ad_id : url.searchParams.get('ad_id')
    const eventValue = typeof body.event_type === 'string' ? body.event_type : url.searchParams.get('event')
    if (adIdValue || eventValue) {
      if (!adIdValue || !eventValue || !isUuid(adIdValue) || !TRACKABLE_EVENTS.has(eventValue)) {
        return jsonResponse({ error: 'A valid ad ID and supported event are required' }, 400)
      }
      const { error: eventError } = await supabase.from('ad_events').insert({
        ad_id: adIdValue,
        event_type: eventValue,
      })
      if (eventError) throw eventError

      if (eventValue === 'click' || eventValue === 'cta_click' || eventValue === 'impression') {
        const counter = eventValue === 'impression' ? 'impressions' : 'clicks'
        const { data: ad, error: readError } = await supabase.from('ads').select(counter).eq('id', adIdValue).maybeSingle()
        if (readError) throw readError
        if (ad) {
          const current = Number(ad[counter]) || 0
          const { error: updateError } = await supabase.from('ads').update({ [counter]: current + 1 }).eq('id', adIdValue)
          if (updateError) throw updateError
        }
      }
      return jsonResponse({ success: true })
    }

    const explicitState = normalizeNigerianState(url.searchParams.get('state'))
    const state = explicitState || getHeaderState(req)
    const q = boundedParam(url.searchParams.get('q'), 600)
    const category = boundedParam(url.searchParams.get('category'), 100)
    const keywords = boundedParam(url.searchParams.get('keywords'), 600)
    const now = new Date().toISOString()

    const baseQuery = () => supabase
      .from('ads')
      .select(AD_FIELDS)
      .eq('is_active', true)
      .eq('approved', true)
      .eq('ad_type', 'banner')
      .or(`expires_at.is.null,expires_at.gt.${now}`)

    const requests = [
      baseQuery().is('target_state', null).limit(100),
      baseQuery().in('target_state', ['all', 'All', 'ALL', 'All Nigeria', 'Nationwide', 'NATIONWIDE']).limit(100),
    ]
    if (state) requests.push(baseQuery().in('target_state', getStateTargetAliases(state)).limit(100))

    const results = await Promise.all(requests)
    const failed = results.find((result) => result.error)
    if (failed?.error) throw failed.error
    const uniqueAds = new Map<string, Record<string, unknown>>()
    for (const result of results) {
      for (const item of result.data || []) uniqueAds.set(item.id, item as Record<string, unknown>)
    }

    const eligibleAds = rankEligibleAds(Array.from(uniqueAds.values()) as Array<{
      id: string;
      title?: string | null;
      description?: string | null;
      target_state?: string | null;
      creative_meta?: unknown;
    }>, { state, q, category, keywords }).slice(0, 20)

    const sanitizedAds = eligibleAds.map((item) => {
      const rawAnimation = (item as Record<string, unknown>).animation_type
      const animation = typeof rawAnimation === 'string' && ALLOWED_ANIMATIONS.has(rawAnimation) ? rawAnimation : 'none'
      const rawMeta = (item as Record<string, unknown>).creative_meta
      return {
        id: item.id,
        title: item.title,
        description: item.description,
        image_url: item.image_url,
        target_url: item.target_url,
        target_state: item.target_state,
        ad_type: item.ad_type,
        approved: item.approved,
        animation_type: animation,
        creative_meta: sanitizeCreativeMeta(rawMeta),
      }
    })

    const ads = sanitizedAds.length > 0 ? sanitizedAds : [{
      id: 'fallback',
      title: 'Promote Your Business on GGD Ad Network',
      description: 'Reach customers across Nigeria. Create your first ad in seconds.',
      image_url: null,
      target_url: 'https://ggdadnetwork.com',
      target_state: null,
      animation_type: 'pulse_glow',
      creative_meta: {},
    }]
    return jsonResponse({ ads, targeting: { state: state || null, contextual: !!(q || category || keywords) } })
  } catch (error) {
    console.error('serve-ads request failed', error)
    return jsonResponse({ error: 'Unable to load ads right now' }, 500)
  }
})