import React, { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { callRpc } from '@/lib/supabaseRpc';
import { Loader2, ExternalLink } from 'lucide-react';
import MetaTags from '@/components/MetaTags';
import {
  getOrCreateVisitorToken,
  isLikelyBotUserAgent,
  isPreviewNavigation,
  isSafeHttpUrl,
  shouldDebounceClick,
} from '@/lib/taskAnalytics';

const detectDevice = (ua: string) => {
  if (/tablet|ipad/i.test(ua)) return 'tablet';
  if (/mobile|android|iphone/i.test(ua)) return 'mobile';
  return 'desktop';
};

const RedirectPage = () => {
  const { slug } = useParams<{ slug: string }>();
  const [error, setError] = useState<string | null>(null);
  const [target, setTarget] = useState<string | null>(null);

  useEffect(() => {
    if (!slug) {
      setError('Invalid link');
      return;
    }

    let cancelled = false;

    (async () => {
      const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
      const isPreview =
        typeof window !== 'undefined' ? isPreviewNavigation(window.location.search) : false;
      const isBot = isLikelyBotUserAgent(ua);
      const debounced = shouldDebounceClick(slug, 'short');
      const visitorToken = getOrCreateVisitorToken();

      const { data: rpcRes, error: rpcErr } = await callRpc<any>('record_short_link_click', {
        p_slug: slug,
        p_visitor_token: visitorToken,
        p_referrer: typeof document !== 'undefined' ? document.referrer || null : null,
        p_user_agent: ua,
        p_device: detectDevice(ua),
        p_is_preview: isPreview || isBot || debounced,
      });

      if (cancelled) return;

      if (!rpcErr && rpcRes) {
        if (!rpcRes.found) {
          setError('Link not found');
          return;
        }
        if (!rpcRes.is_active) {
          setError(rpcRes.error || 'This link is no longer active');
          return;
        }
        if (!isSafeHttpUrl(rpcRes.target_url)) {
          setError('Destination link is invalid');
          return;
        }
        setTarget(rpcRes.target_url);
        window.location.replace(rpcRes.target_url);
        return;
      }

      // Graceful fallback if the new RPC migration has not yet been pushed
      const { data, error: fetchError } = await supabase
        .from('short_links')
        .select('id, target_url, is_active, clicks, user_id')
        .eq('slug', slug)
        .maybeSingle();

      if (cancelled) return;
      if (fetchError || !data) {
        setError('Link not found');
        return;
      }
      if (!data.is_active) {
        setError('This link is no longer active');
        return;
      }
      if (!isSafeHttpUrl(data.target_url)) {
        setError('Destination link is invalid');
        return;
      }

      const { data: authData } = await supabase.auth.getUser().catch(() => ({ data: { user: null } }));
      const isCreatorSelf = Boolean(authData?.user?.id && authData.user.id === data.user_id);

      if (!isPreview && !isBot && !debounced && !isCreatorSelf) {
        supabase
          .from('link_clicks')
          .insert({
            short_link_id: data.id,
            referrer: document.referrer || null,
            user_agent: ua,
            device: detectDevice(ua),
            visitor_token: visitorToken,
            is_bot: false,
          })
          .then(() => {});
        supabase
          .from('short_links')
          .update({ clicks: (data.clicks || 0) + 1 })
          .eq('id', data.id)
          .then(() => {});
      }

      setTarget(data.target_url);
      window.location.replace(data.target_url);
    })();

    return () => {
      cancelled = true;
    };
  }, [slug]);

  if (error) {
    return (
      <div className="min-h-screen grid place-items-center bg-gradient-to-br from-orange-50 to-red-50 p-6">
        <MetaTags title="Link Expired — GGD Ad Network" noindex />
        <div className="text-center">
          <h1 className="text-xl font-bold text-foreground">{error}</h1>
          <a href="/" className="text-orange-600 text-sm mt-2 inline-block">
            Go home
          </a>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen grid place-items-center bg-gradient-to-br from-orange-50 to-red-50 p-6">
      <MetaTags title="Redirecting… — GGD Ad Network" noindex />
      <div className="text-center space-y-3">
        <Loader2 className="h-8 w-8 animate-spin text-orange-500 mx-auto" />
        <p className="text-sm text-muted-foreground">Redirecting…</p>
        {target && isSafeHttpUrl(target) && (
          <a href={target} className="text-xs text-orange-600 inline-flex items-center gap-1">
            <ExternalLink className="h-3 w-3" />
            Click here if not redirected
          </a>
        )}
      </div>
    </div>
  );
};

export default RedirectPage;
