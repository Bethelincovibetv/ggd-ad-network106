import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders })
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!
    const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    const supabase = createClient(supabaseUrl, supabaseKey)

    const url = new URL(req.url)
    const adId = url.searchParams.get('ad_id')
    const trackEvent = url.searchParams.get('event')

    // Track impression or click
    if (trackEvent && adId) {
      await supabase.from('ad_events').insert({
        ad_id: adId,
        event_type: trackEvent,
      })

      // Update counters on ads table
      if (trackEvent === 'click') {
        const { data: ad } = await supabase.from('ads').select('clicks').eq('id', adId).single()
        if (ad) {
          await supabase.from('ads').update({ clicks: (ad.clicks || 0) + 1 }).eq('id', adId)
        }
      } else if (trackEvent === 'impression') {
        const { data: ad } = await supabase.from('ads').select('impressions').eq('id', adId).single()
        if (ad) {
          await supabase.from('ads').update({ impressions: (ad.impressions || 0) + 1 }).eq('id', adId)
        }
      }

      return new Response(JSON.stringify({ success: true }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    // Serve active ads
    const now = new Date().toISOString()
    const { data: ads, error } = await supabase
      .from('ads')
      .select('id, title, description, image_url, target_url, target_state, ad_type, approved, animation_type, creative_meta')
      .eq('is_active', true)
      .eq('approved', true)
      .eq('ad_type', 'banner')
      .or(`expires_at.is.null,expires_at.gt.${now}`)
      .limit(20)

    if (error) throw error

    const allowedAnimations = new Set(['none', 'pulse_glow', 'cube_3d', 'scratch_reveal'])
    const sanitizedAds = (ads || []).map((item) => {
      const anim = typeof item.animation_type === 'string' && allowedAnimations.has(item.animation_type)
        ? item.animation_type
        : 'none'
      const rawMeta = item.creative_meta && typeof item.creative_meta === 'object' && !Array.isArray(item.creative_meta)
        ? (item.creative_meta as Record<string, unknown>)
        : null
      const revealMsg = anim === 'scratch_reveal' && rawMeta && typeof rawMeta.reveal_message === 'string'
        ? rawMeta.reveal_message.replace(/[<>]/g, '').trim().slice(0, 180)
        : ''
      return {
        id: item.id,
        title: item.title,
        description: item.description,
        image_url: item.image_url,
        target_url: item.target_url,
        target_state: item.target_state,
        ad_type: item.ad_type,
        approved: item.approved,
        animation_type: anim,
        creative_meta: revealMsg ? { reveal_message: revealMsg } : {},
      }
    })

    const list = sanitizedAds.length > 0 ? sanitizedAds : [{
      id: 'fallback',
      title: 'Promote Your Business on GGD Ad Network',
      description: 'Reach thousands of Nigerians daily. Create your first ad in seconds.',
      image_url: null,
      target_url: 'https://ggdadnetwork.com',
      animation_type: 'pulse_glow',
      creative_meta: {},
    }]

    return new Response(JSON.stringify({ ads: list }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    return new Response(JSON.stringify({ error: message }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  }
})
