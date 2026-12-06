-- Daily Tasks Identity, Creator Analytics, Acceptance Persistence & Link Click Tracking
-- Reuses existing public.tasks, public.task_proof_submissions, public.task_completions,
-- public.short_links, public.link_clicks, public.task_share_links, public.task_share_clicks,
-- public.profiles, and public.business_profiles without duplicating engines.

-- 1. Persistent Task Views (creator-excluded, daily visitor-deduped)
CREATE TABLE IF NOT EXISTS public.task_views (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id uuid NOT NULL REFERENCES public.tasks(id) ON DELETE CASCADE,
  viewer_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  viewer_key text NOT NULL,
  view_date date NOT NULL DEFAULT ((now() AT TIME ZONE 'UTC')::date),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_task_views_unique_daily
  ON public.task_views(task_id, viewer_key, view_date);

CREATE INDEX IF NOT EXISTS idx_task_views_task_created
  ON public.task_views(task_id, created_at DESC);

ALTER TABLE public.task_views ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Creators can view own task views" ON public.task_views;
CREATE POLICY "Creators can view own task views"
  ON public.task_views FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.tasks t
      WHERE t.id = task_id AND t.creator_id = auth.uid()
    )
    OR public.has_role(auth.uid(), 'admin')
  );

-- 2. Persistent Task Acceptances (replaces browser-only localStorage tracking)
CREATE TABLE IF NOT EXISTS public.task_acceptances (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id uuid NOT NULL REFERENCES public.tasks(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'in_progress' CHECK (status IN ('in_progress', 'submitted', 'approved', 'rejected')),
  platform_used text,
  accepted_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (task_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_task_acceptances_task_accepted
  ON public.task_acceptances(task_id, accepted_at DESC);

CREATE INDEX IF NOT EXISTS idx_task_acceptances_user_status
  ON public.task_acceptances(user_id, status);

ALTER TABLE public.task_acceptances ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view own task acceptances" ON public.task_acceptances;
CREATE POLICY "Users can view own task acceptances"
  ON public.task_acceptances FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS "Users can insert own task acceptances" ON public.task_acceptances;
CREATE POLICY "Users can insert own task acceptances"
  ON public.task_acceptances FOR INSERT
  TO authenticated
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "Users can update own task acceptances" ON public.task_acceptances;
CREATE POLICY "Users can update own task acceptances"
  ON public.task_acceptances FOR UPDATE
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "Creators can view acceptances for own tasks" ON public.task_acceptances;
CREATE POLICY "Creators can view acceptances for own tasks"
  ON public.task_acceptances FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.tasks t
      WHERE t.id = task_id AND t.creator_id = auth.uid()
    )
    OR public.has_role(auth.uid(), 'admin')
  );

-- Keep task_acceptances automatically synced whenever proofs or completions are written
CREATE OR REPLACE FUNCTION public.sync_task_acceptance_from_proof()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_mapped_status text;
BEGIN
  v_mapped_status := CASE NEW.status
    WHEN 'approved' THEN 'approved'
    WHEN 'rejected' THEN 'rejected'
    ELSE 'submitted'
  END;

  INSERT INTO public.task_acceptances (task_id, user_id, status, accepted_at, updated_at)
  VALUES (NEW.task_id, NEW.user_id, v_mapped_status, COALESCE(NEW.created_at, now()), now())
  ON CONFLICT (task_id, user_id) DO UPDATE
    SET status = CASE
      WHEN public.task_acceptances.status = 'approved' THEN 'approved'
      ELSE EXCLUDED.status
    END,
    updated_at = now();

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_task_acceptance_from_proof ON public.task_proof_submissions;
CREATE TRIGGER trg_sync_task_acceptance_from_proof
  AFTER INSERT OR UPDATE OF status ON public.task_proof_submissions
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_task_acceptance_from_proof();

CREATE OR REPLACE FUNCTION public.sync_task_acceptance_from_completion()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.task_acceptances (task_id, user_id, status, accepted_at, updated_at)
  VALUES (NEW.task_id, NEW.user_id, 'approved', COALESCE(NEW.created_at, now()), now())
  ON CONFLICT (task_id, user_id) DO UPDATE
    SET status = 'approved',
        updated_at = now();

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_task_acceptance_from_completion ON public.task_completions;
CREATE TRIGGER trg_sync_task_acceptance_from_completion
  AFTER INSERT ON public.task_completions
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_task_acceptance_from_completion();

-- Backfill existing submissions & completions cleanly into task_acceptances
INSERT INTO public.task_acceptances (task_id, user_id, status, accepted_at, updated_at)
SELECT
  tps.task_id,
  tps.user_id,
  CASE tps.status
    WHEN 'approved' THEN 'approved'
    WHEN 'rejected' THEN 'rejected'
    ELSE 'submitted'
  END,
  tps.created_at,
  COALESCE(tps.reviewed_at, tps.created_at)
FROM public.task_proof_submissions tps
ON CONFLICT (task_id, user_id) DO UPDATE
  SET status = CASE
    WHEN public.task_acceptances.status = 'approved' THEN 'approved'
    ELSE EXCLUDED.status
  END;

INSERT INTO public.task_acceptances (task_id, user_id, status, accepted_at, updated_at)
SELECT
  tc.task_id,
  tc.user_id,
  'approved',
  tc.created_at,
  tc.created_at
FROM public.task_completions tc
ON CONFLICT (task_id, user_id) DO UPDATE
  SET status = 'approved';

-- 3. Extend short_links, link_clicks, and task_share_clicks for Daily Task attribution & unique/bot filtering
ALTER TABLE public.short_links
  ADD COLUMN IF NOT EXISTS task_id uuid REFERENCES public.tasks(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_short_links_task_id
  ON public.short_links(task_id)
  WHERE task_id IS NOT NULL;

ALTER TABLE public.link_clicks
  ADD COLUMN IF NOT EXISTS visitor_token text,
  ADD COLUMN IF NOT EXISTS is_bot boolean NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS idx_link_clicks_short_link_created
  ON public.link_clicks(short_link_id, created_at DESC);

ALTER TABLE public.task_share_clicks
  ADD COLUMN IF NOT EXISTS visitor_token text,
  ADD COLUMN IF NOT EXISTS is_bot boolean NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS idx_task_share_clicks_link_created
  ON public.task_share_clicks(share_link_id, created_at DESC);

-- Ensure task creators can inspect short_links / link_clicks bound to their tasks
DROP POLICY IF EXISTS "Task creators can view task short link clicks" ON public.link_clicks;
CREATE POLICY "Task creators can view task short link clicks"
  ON public.link_clicks FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.short_links sl
      LEFT JOIN public.tasks t ON t.id = sl.task_id
      WHERE sl.id = short_link_id
        AND (sl.user_id = auth.uid() OR t.creator_id = auth.uid())
    )
    OR public.has_role(auth.uid(), 'admin')
  );

-- 4. Bot User-Agent Helper
CREATE OR REPLACE FUNCTION public._is_bot_user_agent(p_ua text)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT COALESCE(p_ua, '') ~* '(bot|crawler|spider|slurp|facebookexternalhit|facebot|twitterbot|linkedinbot|whatsapp|slackbot|telegrambot|discordbot|pinterest|redditbot|embedly|applebot|googlebot|bingbot|duckduckbot|yandexbot|vkshare|w3c_validator|skypeuripreview|iframely|headlesschrome|phantomjs|curl|wget|python-requests|go-http-client)';
$$;

-- 5. Safe Task View Recorder RPC
CREATE OR REPLACE FUNCTION public.record_task_view(
  p_task_id uuid,
  p_viewer_key text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_task public.tasks%ROWTYPE;
  v_key text;
BEGIN
  IF p_task_id IS NULL THEN
    RETURN jsonb_build_object('recorded', false, 'reason', 'missing_task_id');
  END IF;

  SELECT * INTO v_task FROM public.tasks WHERE id = p_task_id;
  IF v_task.id IS NULL THEN
    RETURN jsonb_build_object('recorded', false, 'reason', 'not_found');
  END IF;

  -- Do not inflate metrics with creator self-views
  IF v_uid IS NOT NULL AND v_task.creator_id = v_uid THEN
    RETURN jsonb_build_object('recorded', false, 'reason', 'creator_self_view');
  END IF;

  v_key := COALESCE(
    NULLIF(left(trim(COALESCE(p_viewer_key, '')), 120), ''),
    CASE WHEN v_uid IS NOT NULL THEN 'uid:' || v_uid::text ELSE NULL END
  );

  IF v_key IS NULL THEN
    RETURN jsonb_build_object('recorded', false, 'reason', 'missing_viewer_key');
  END IF;

  INSERT INTO public.task_views (task_id, viewer_id, viewer_key)
  VALUES (p_task_id, v_uid, v_key)
  ON CONFLICT (task_id, viewer_key, view_date) DO NOTHING;

  RETURN jsonb_build_object('recorded', true);
END;
$$;
GRANT EXECUTE ON FUNCTION public.record_task_view(uuid, text) TO anon, authenticated;

-- 6. Server-side Task Acceptance RPC (persists In Progress state cleanly)
CREATE OR REPLACE FUNCTION public.accept_credit_task(
  p_task_id uuid,
  p_platform_used text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_task public.tasks%ROWTYPE;
  v_existing public.task_acceptances%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Please sign in to accept tasks');
  END IF;

  SELECT * INTO v_task FROM public.tasks WHERE id = p_task_id;
  IF v_task.id IS NULL OR NOT COALESCE(v_task.is_active, true) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Task is not available');
  END IF;

  IF v_task.creator_id = v_uid THEN
    RETURN jsonb_build_object('success', false, 'error', 'Cannot accept your own task');
  END IF;

  IF v_task.max_completions IS NOT NULL AND COALESCE(v_task.completions_count, 0) >= v_task.max_completions THEN
    RETURN jsonb_build_object('success', false, 'error', 'This task has reached its maximum completions');
  END IF;

  IF NOT public.user_matches_task_state(v_task.target_state_scope, v_task.target_states, v_uid) THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'This task is restricted to users in: ' || COALESCE(NULLIF(array_to_string(v_task.target_states, ', '), ''), 'targeted states')
    );
  END IF;

  SELECT * INTO v_existing
  FROM public.task_acceptances
  WHERE task_id = p_task_id AND user_id = v_uid;

  IF v_existing.id IS NULL THEN
    INSERT INTO public.task_acceptances (task_id, user_id, status, platform_used)
    VALUES (p_task_id, v_uid, 'in_progress', NULLIF(trim(COALESCE(p_platform_used, '')), ''))
    RETURNING * INTO v_existing;
  ELSE
    UPDATE public.task_acceptances
    SET platform_used = COALESCE(NULLIF(trim(COALESCE(p_platform_used, '')), ''), platform_used),
        status = CASE WHEN status = 'rejected' THEN 'rejected' WHEN status IN ('submitted', 'approved') THEN status ELSE 'in_progress' END,
        updated_at = now()
    WHERE id = v_existing.id
    RETURNING * INTO v_existing;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'acceptance', jsonb_build_object(
      'id', v_existing.id,
      'status', v_existing.status,
      'accepted_at', v_existing.accepted_at,
      'platform_used', v_existing.platform_used
    )
  );
END;
$$;
GRANT EXECUTE ON FUNCTION public.accept_credit_task(uuid, text) TO authenticated;

-- 7. Safe Short Link Click Recorder RPC (bot filter, preview/self guard, 10s double-fire dedupe)
CREATE OR REPLACE FUNCTION public.record_short_link_click(
  p_slug text,
  p_visitor_token text DEFAULT NULL,
  p_referrer text DEFAULT NULL,
  p_user_agent text DEFAULT NULL,
  p_device text DEFAULT NULL,
  p_is_preview boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_link public.short_links%ROWTYPE;
  v_task_creator uuid;
  v_token text;
  v_is_bot boolean;
  v_recent_dup boolean := false;
BEGIN
  IF COALESCE(trim(p_slug), '') = '' THEN
    RETURN jsonb_build_object('found', false, 'error', 'Invalid link');
  END IF;

  SELECT * INTO v_link FROM public.short_links WHERE slug = trim(p_slug) LIMIT 1;
  IF v_link.id IS NULL THEN
    RETURN jsonb_build_object('found', false, 'error', 'Link not found');
  END IF;

  IF NOT COALESCE(v_link.is_active, false) THEN
    RETURN jsonb_build_object('found', true, 'is_active', false, 'error', 'This link is no longer active');
  END IF;

  IF COALESCE(v_link.target_url, '') !~* '^https?://' THEN
    RETURN jsonb_build_object('found', true, 'is_active', false, 'error', 'Unsafe destination URL');
  END IF;

  IF v_link.task_id IS NOT NULL THEN
    SELECT creator_id INTO v_task_creator FROM public.tasks WHERE id = v_link.task_id;
  END IF;

  v_is_bot := public._is_bot_user_agent(p_user_agent);
  v_token := NULLIF(left(trim(COALESCE(p_visitor_token, '')), 120), '');

  -- Skip counting previews, bots, or creator/owner self-tests
  IF p_is_preview OR v_is_bot OR (v_uid IS NOT NULL AND (v_uid = v_link.user_id OR v_uid = v_task_creator)) THEN
    RETURN jsonb_build_object(
      'found', true,
      'is_active', true,
      'target_url', v_link.target_url,
      'task_id', v_link.task_id,
      'counted', false,
      'skip_reason', CASE WHEN p_is_preview THEN 'preview' WHEN v_is_bot THEN 'bot' ELSE 'creator_self' END
    );
  END IF;

  IF v_token IS NOT NULL THEN
    SELECT EXISTS (
      SELECT 1 FROM public.link_clicks
      WHERE short_link_id = v_link.id
        AND visitor_token = v_token
        AND created_at >= (now() - interval '10 seconds')
    ) INTO v_recent_dup;
  END IF;

  IF v_recent_dup THEN
    RETURN jsonb_build_object(
      'found', true,
      'is_active', true,
      'target_url', v_link.target_url,
      'task_id', v_link.task_id,
      'counted', false,
      'skip_reason', 'deduped'
    );
  END IF;

  INSERT INTO public.link_clicks (short_link_id, referrer, user_agent, device, visitor_token, is_bot)
  VALUES (
    v_link.id,
    NULLIF(left(trim(COALESCE(p_referrer, '')), 500), ''),
    NULLIF(left(trim(COALESCE(p_user_agent, '')), 500), ''),
    COALESCE(NULLIF(left(trim(COALESCE(p_device, '')), 32), ''), 'desktop'),
    v_token,
    false
  );

  UPDATE public.short_links
  SET clicks = COALESCE(clicks, 0) + 1
  WHERE id = v_link.id;

  RETURN jsonb_build_object(
    'found', true,
    'is_active', true,
    'target_url', v_link.target_url,
    'task_id', v_link.task_id,
    'counted', true
  );
END;
$$;
GRANT EXECUTE ON FUNCTION public.record_short_link_click(text, text, text, text, text, boolean) TO anon, authenticated;

-- 8. Safe Task Share Preview Click Recorder RPC
CREATE OR REPLACE FUNCTION public.record_task_share_click(
  p_slug text,
  p_visitor_token text DEFAULT NULL,
  p_referrer text DEFAULT NULL,
  p_user_agent text DEFAULT NULL,
  p_is_preview boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_share public.task_share_links%ROWTYPE;
  v_task_creator uuid;
  v_token text;
  v_is_bot boolean;
  v_recent_dup boolean := false;
BEGIN
  IF COALESCE(trim(p_slug), '') = '' THEN
    RETURN jsonb_build_object('found', false);
  END IF;

  SELECT * INTO v_share FROM public.task_share_links WHERE slug = trim(p_slug) LIMIT 1;
  IF v_share.id IS NULL THEN
    RETURN jsonb_build_object('found', false);
  END IF;

  SELECT creator_id INTO v_task_creator FROM public.tasks WHERE id = v_share.task_id;
  v_is_bot := public._is_bot_user_agent(p_user_agent);
  v_token := NULLIF(left(trim(COALESCE(p_visitor_token, '')), 120), '');

  IF p_is_preview OR v_is_bot OR (v_uid IS NOT NULL AND (v_uid = v_share.sharer_user_id OR v_uid = v_task_creator)) THEN
    RETURN jsonb_build_object('found', true, 'counted', false);
  END IF;

  IF v_token IS NOT NULL THEN
    SELECT EXISTS (
      SELECT 1 FROM public.task_share_clicks
      WHERE share_link_id = v_share.id
        AND visitor_token = v_token
        AND created_at >= (now() - interval '10 seconds')
    ) INTO v_recent_dup;
  END IF;

  IF v_recent_dup THEN
    RETURN jsonb_build_object('found', true, 'counted', false);
  END IF;

  INSERT INTO public.task_share_clicks (share_link_id, referrer, user_agent, visitor_token, is_bot)
  VALUES (
    v_share.id,
    NULLIF(left(trim(COALESCE(p_referrer, '')), 500), ''),
    NULLIF(left(trim(COALESCE(p_user_agent, '')), 500), ''),
    v_token,
    false
  );

  UPDATE public.task_share_links
  SET clicks = COALESCE(clicks, 0) + 1
  WHERE id = v_share.id;

  RETURN jsonb_build_object('found', true, 'counted', true);
END;
$$;
GRANT EXECUTE ON FUNCTION public.record_task_share_click(text, text, text, text, boolean) TO anon, authenticated;

-- 9. Safe Public Creator & Performer Attribution RPC (Zero PII exposed)
CREATE OR REPLACE FUNCTION public.get_daily_task_creators_public(p_user_ids uuid[])
RETURNS TABLE (
  user_id uuid,
  creator_type text,
  display_name text,
  avatar_url text,
  is_verified boolean,
  business_slug text,
  business_category text,
  state text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH requested AS (
    SELECT DISTINCT unnest(COALESCE(p_user_ids, ARRAY[]::uuid[])) AS uid
  )
  SELECT
    r.uid AS user_id,
    CASE
      WHEN bp.id IS NOT NULL OR NULLIF(trim(COALESCE(p.business_name, '')), '') IS NOT NULL
        THEN 'business'
      ELSE 'individual'
    END AS creator_type,
    CASE
      WHEN bp.id IS NOT NULL OR NULLIF(trim(COALESCE(p.business_name, '')), '') IS NOT NULL
        THEN COALESCE(NULLIF(trim(bp.business_name), ''), NULLIF(trim(p.business_name), ''), NULLIF(trim(p.display_name), ''), 'GGD Business')
      ELSE COALESCE(NULLIF(trim(p.display_name), ''), 'GGD Member')
    END AS display_name,
    CASE
      WHEN bp.id IS NOT NULL OR NULLIF(trim(COALESCE(p.business_name, '')), '') IS NOT NULL
        THEN COALESCE(NULLIF(trim(bp.logo_url), ''), NULLIF(trim(p.business_logo_url), ''), NULLIF(trim(p.avatar_url), ''))
      ELSE NULLIF(trim(p.avatar_url), '')
    END AS avatar_url,
    (COALESCE(bp.is_verified, false) OR COALESCE(p.is_verified, false)) AS is_verified,
    NULLIF(trim(COALESCE(p.business_slug, '')), '') AS business_slug,
    NULLIF(trim(COALESCE(p.business_category, '')), '') AS business_category,
    NULLIF(trim(COALESCE(p.state, '')), '') AS state
  FROM requested r
  LEFT JOIN public.profiles p ON p.user_id = r.uid
  LEFT JOIN public.business_profiles bp ON bp.user_id = r.uid;
$$;
GRANT EXECUTE ON FUNCTION public.get_daily_task_creators_public(uuid[]) TO anon, authenticated;

-- 10. Server-Side Aggregated Creator Task Analytics & Performer Hub RPC
CREATE OR REPLACE FUNCTION public.get_creator_task_analytics(
  p_task_id uuid DEFAULT NULL,
  p_from timestamptz DEFAULT NULL,
  p_to timestamptz DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_admin boolean;
  v_to timestamptz := COALESCE(p_to, now());
  v_from timestamptz := p_from;
  v_prev_from timestamptz;
  v_prev_to timestamptz;
  v_series_start date;
  v_series_end date;
  v_result jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('error', 'Unauthorized');
  END IF;

  v_is_admin := public.has_role(v_uid, 'admin');

  IF v_from IS NOT NULL THEN
    v_prev_to := v_from;
    v_prev_from := v_from - GREATEST(v_to - v_from, interval '1 day');
  END IF;

  WITH scoped_tasks AS (
    SELECT t.*
    FROM public.tasks t
    WHERE (
      t.creator_id = v_uid
      OR (v_is_admin AND p_task_id IS NOT NULL AND t.id = p_task_id)
    )
    AND (p_task_id IS NULL OR t.id = p_task_id)
  ),
  views_in_range AS (
    SELECT tv.*
    FROM public.task_views tv
    JOIN scoped_tasks st ON st.id = tv.task_id
    WHERE (v_from IS NULL OR tv.created_at >= v_from)
      AND tv.created_at <= v_to
  ),
  acceptances_in_range AS (
    SELECT ta.*
    FROM public.task_acceptances ta
    JOIN scoped_tasks st ON st.id = ta.task_id
    WHERE (v_from IS NULL OR ta.accepted_at >= v_from)
      AND ta.accepted_at <= v_to
  ),
  submissions_in_range AS (
    SELECT tps.*
    FROM public.task_proof_submissions tps
    JOIN scoped_tasks st ON st.id = tps.task_id
    WHERE (v_from IS NULL OR tps.created_at >= v_from)
      AND tps.created_at <= v_to
  ),
  completions_in_range AS (
    SELECT tc.*, st.reward_credits
    FROM public.task_completions tc
    JOIN scoped_tasks st ON st.id = tc.task_id
    WHERE (v_from IS NULL OR tc.created_at >= v_from)
      AND tc.created_at <= v_to
  ),
  short_link_clicks_in_range AS (
    SELECT
      sl.id AS link_id,
      sl.task_id,
      sl.slug,
      sl.target_url,
      sl.title,
      'short_link'::text AS source_type,
      lc.id AS click_id,
      lc.visitor_token,
      lc.created_at AS click_at
    FROM public.short_links sl
    JOIN scoped_tasks st ON st.id = sl.task_id
    LEFT JOIN public.link_clicks lc
      ON lc.short_link_id = sl.id
      AND lc.is_bot = false
      AND (v_from IS NULL OR lc.created_at >= v_from)
      AND lc.created_at <= v_to
  ),
  share_link_clicks_in_range AS (
    SELECT
      tsl.id AS link_id,
      tsl.task_id,
      tsl.slug,
      st.share_url AS target_url,
      st.title AS title,
      'task_share_link'::text AS source_type,
      tsc.id AS click_id,
      tsc.visitor_token,
      tsc.created_at AS click_at
    FROM public.task_share_links tsl
    JOIN scoped_tasks st ON st.id = tsl.task_id
    LEFT JOIN public.task_share_clicks tsc
      ON tsc.share_link_id = tsl.id
      AND tsc.is_bot = false
      AND (v_from IS NULL OR tsc.created_at >= v_from)
      AND tsc.created_at <= v_to
  ),
  all_link_clicks AS (
    SELECT * FROM short_link_clicks_in_range
    UNION ALL
    SELECT * FROM share_link_clicks_in_range
  ),
  prev_period AS (
    SELECT
      CASE WHEN v_from IS NULL THEN 0 ELSE (
        SELECT count(*) FROM public.task_views tv JOIN scoped_tasks st ON st.id = tv.task_id
        WHERE tv.created_at >= v_prev_from AND tv.created_at < v_prev_to
      ) END AS views,
      CASE WHEN v_from IS NULL THEN 0 ELSE (
        SELECT count(*) FROM public.task_acceptances ta JOIN scoped_tasks st ON st.id = ta.task_id
        WHERE ta.accepted_at >= v_prev_from AND ta.accepted_at < v_prev_to
      ) END AS acceptances,
      CASE WHEN v_from IS NULL THEN 0 ELSE (
        SELECT count(*) FROM public.task_proof_submissions tps JOIN scoped_tasks st ON st.id = tps.task_id
        WHERE tps.created_at >= v_prev_from AND tps.created_at < v_prev_to
      ) END AS submissions,
      CASE WHEN v_from IS NULL THEN 0 ELSE (
        SELECT count(*) FROM public.task_completions tc JOIN scoped_tasks st ON st.id = tc.task_id
        WHERE tc.created_at >= v_prev_from AND tc.created_at < v_prev_to
      ) END AS approved,
      CASE WHEN v_from IS NULL THEN 0 ELSE (
        (SELECT count(*) FROM public.link_clicks lc JOIN public.short_links sl ON sl.id = lc.short_link_id JOIN scoped_tasks st ON st.id = sl.task_id WHERE lc.is_bot = false AND lc.created_at >= v_prev_from AND lc.created_at < v_prev_to)
        +
        (SELECT count(*) FROM public.task_share_clicks tsc JOIN public.task_share_links tsl ON tsl.id = tsc.share_link_id JOIN scoped_tasks st ON st.id = tsl.task_id WHERE tsc.is_bot = false AND tsc.created_at >= v_prev_from AND tsc.created_at < v_prev_to)
      ) END AS link_clicks
  ),
  series_bounds AS (
    SELECT
      COALESCE(
        (v_from AT TIME ZONE 'UTC')::date,
        LEAST(
          COALESCE((SELECT min(created_at AT TIME ZONE 'UTC')::date FROM scoped_tasks), ((v_to AT TIME ZONE 'UTC')::date - 29)),
          ((v_to AT TIME ZONE 'UTC')::date - 13)
        )
      ) AS start_day,
      (v_to AT TIME ZONE 'UTC')::date AS end_day
  ),
  day_axis AS (
    SELECT generate_series(
      GREATEST(sb.start_day, sb.end_day - 90),
      sb.end_day,
      '1 day'::interval
    )::date AS day
    FROM series_bounds sb
  ),
  daily_views AS (
    SELECT (created_at AT TIME ZONE 'UTC')::date AS day, count(*) AS cnt
    FROM views_in_range
    GROUP BY 1
  ),
  daily_acceptances AS (
    SELECT (accepted_at AT TIME ZONE 'UTC')::date AS day, count(*) AS cnt
    FROM acceptances_in_range
    GROUP BY 1
  ),
  daily_submissions AS (
    SELECT (created_at AT TIME ZONE 'UTC')::date AS day, count(*) AS cnt
    FROM submissions_in_range
    GROUP BY 1
  ),
  daily_approved AS (
    SELECT (created_at AT TIME ZONE 'UTC')::date AS day, count(*) AS cnt
    FROM completions_in_range
    GROUP BY 1
  ),
  daily_clicks AS (
    SELECT (click_at AT TIME ZONE 'UTC')::date AS day, count(*) AS cnt
    FROM all_link_clicks
    WHERE click_id IS NOT NULL
    GROUP BY 1
  ),
  per_task_metrics AS (
    SELECT
      st.id AS task_id,
      st.title,
      st.task_type,
      COALESCE(st.is_active, true) AS is_active,
      st.created_at,
      COALESCE(st.reward_credits, 5) AS reward_credits,
      st.max_completions,
      COALESCE(st.completions_count, 0) AS completions_count,
      CASE
        WHEN st.max_completions IS NULL THEN NULL
        ELSE GREATEST(0, st.max_completions - COALESCE(st.completions_count, 0))
      END AS remaining_spots,
      st.target_state_scope,
      st.target_states,
      st.share_url,
      (SELECT count(*) FROM views_in_range vr WHERE vr.task_id = st.id) AS views,
      (SELECT count(*) FROM acceptances_in_range ar WHERE ar.task_id = st.id) AS acceptances,
      (SELECT count(*) FROM acceptances_in_range ar WHERE ar.task_id = st.id AND ar.status = 'in_progress') AS in_progress_count,
      (SELECT count(*) FROM submissions_in_range sr WHERE sr.task_id = st.id) AS submissions,
      (SELECT count(*) FROM completions_in_range cr WHERE cr.task_id = st.id) AS approved,
      (SELECT count(*) FROM submissions_in_range sr WHERE sr.task_id = st.id AND sr.status = 'rejected') AS rejected,
      (SELECT count(*) FROM submissions_in_range sr WHERE sr.task_id = st.id AND sr.status = 'pending') AS pending_review,
      COALESCE(st.reward_credits, 5) * COALESCE(st.max_completions, 1) AS credits_funded,
      COALESCE(st.reward_credits, 5) * (
        CASE WHEN v_from IS NULL THEN COALESCE(st.completions_count, 0)
        ELSE (SELECT count(*) FROM completions_in_range cr WHERE cr.task_id = st.id)
        END
      ) AS credits_spent,
      (
        COALESCE(NULLIF(trim(COALESCE(st.share_url, '')), ''), '') <> ''
        OR EXISTS (SELECT 1 FROM public.short_links sl WHERE sl.task_id = st.id)
      ) AS has_trackable_link,
      (SELECT sl.id FROM public.short_links sl WHERE sl.task_id = st.id ORDER BY sl.created_at DESC LIMIT 1) AS short_link_id,
      (SELECT sl.slug FROM public.short_links sl WHERE sl.task_id = st.id ORDER BY sl.created_at DESC LIMIT 1) AS short_link_slug,
      (SELECT sl.target_url FROM public.short_links sl WHERE sl.task_id = st.id ORDER BY sl.created_at DESC LIMIT 1) AS short_link_target_url,
      (SELECT count(*) FROM all_link_clicks alc WHERE alc.task_id = st.id AND alc.click_id IS NOT NULL) AS link_clicks_total,
      (SELECT count(DISTINCT COALESCE(alc.visitor_token, alc.click_id::text)) FROM all_link_clicks alc WHERE alc.task_id = st.id AND alc.click_id IS NOT NULL) AS link_clicks_unique
    FROM scoped_tasks st
    ORDER BY st.created_at DESC
  ),
  short_link_summary AS (
    SELECT
      alc.link_id,
      alc.task_id,
      alc.slug,
      alc.target_url,
      alc.title,
      alc.source_type,
      count(alc.click_id) AS clicks_total,
      count(DISTINCT COALESCE(alc.visitor_token, alc.click_id::text)) FILTER (WHERE alc.click_id IS NOT NULL) AS clicks_unique
    FROM all_link_clicks alc
    GROUP BY alc.link_id, alc.task_id, alc.slug, alc.target_url, alc.title, alc.source_type
    ORDER BY count(alc.click_id) DESC
  ),
  unified_performers AS (
    SELECT DISTINCT ON (st.id, uid_union.user_id)
      st.id AS task_id,
      st.title AS task_title,
      COALESCE(st.reward_credits, 5) AS task_reward,
      COALESCE(st.task_type, 'share') AS task_type,
      uid_union.user_id,
      CASE
        WHEN tc.id IS NOT NULL OR tps.status = 'approved' THEN 'approved'
        WHEN tps.status = 'pending' THEN 'submitted'
        WHEN tps.status = 'rejected' THEN 'rejected'
        ELSE COALESCE(ta.status, 'in_progress')
      END AS status,
      ta.accepted_at,
      tps.created_at AS submitted_at,
      COALESCE(tps.reviewed_at, tc.created_at) AS reviewed_at,
      tps.expires_at,
      COALESCE(tps.auto_approved, false) AS auto_approved,
      tps.id AS submission_id,
      tps.proof_url,
      tps.proof_text,
      tps.rejection_reason,
      ta.platform_used,
      COALESCE(tps.created_at, tc.created_at, ta.accepted_at) AS activity_at,
      CASE
        WHEN bp.id IS NOT NULL OR NULLIF(trim(COALESCE(p.business_name, '')), '') IS NOT NULL THEN 'business'
        ELSE 'individual'
      END AS performer_type,
      CASE
        WHEN bp.id IS NOT NULL OR NULLIF(trim(COALESCE(p.business_name, '')), '') IS NOT NULL
          THEN COALESCE(NULLIF(trim(bp.business_name), ''), NULLIF(trim(p.business_name), ''), NULLIF(trim(p.display_name), ''), 'GGD Business')
        ELSE COALESCE(NULLIF(trim(p.display_name), ''), 'GGD Member')
      END AS performer_name,
      CASE
        WHEN bp.id IS NOT NULL OR NULLIF(trim(COALESCE(p.business_name, '')), '') IS NOT NULL
          THEN COALESCE(NULLIF(trim(bp.logo_url), ''), NULLIF(trim(p.business_logo_url), ''), NULLIF(trim(p.avatar_url), ''))
        ELSE NULLIF(trim(p.avatar_url), '')
      END AS performer_avatar,
      (COALESCE(bp.is_verified, false) OR COALESCE(p.is_verified, false)) AS performer_verified,
      NULLIF(trim(COALESCE(p.business_slug, '')), '') AS performer_business_slug,
      NULLIF(trim(COALESCE(p.state, '')), '') AS performer_state
    FROM scoped_tasks st
    JOIN (
      SELECT task_id, user_id FROM public.task_acceptances
      UNION
      SELECT task_id, user_id FROM public.task_proof_submissions
      UNION
      SELECT task_id, user_id FROM public.task_completions
    ) uid_union ON uid_union.task_id = st.id
    LEFT JOIN public.task_acceptances ta ON ta.task_id = st.id AND ta.user_id = uid_union.user_id
    LEFT JOIN public.task_proof_submissions tps ON tps.task_id = st.id AND tps.user_id = uid_union.user_id
    LEFT JOIN public.task_completions tc ON tc.task_id = st.id AND tc.user_id = uid_union.user_id
    LEFT JOIN public.profiles p ON p.user_id = uid_union.user_id
    LEFT JOIN public.business_profiles bp ON bp.user_id = uid_union.user_id
    ORDER BY st.id, uid_union.user_id, COALESCE(tps.created_at, tc.created_at, ta.accepted_at) DESC
  )
  SELECT jsonb_build_object(
    'overview', jsonb_build_object(
      'total_tasks', (SELECT count(*) FROM scoped_tasks),
      'active_tasks', (SELECT count(*) FROM scoped_tasks WHERE COALESCE(is_active, true)),
      'paused_or_closed_tasks', (SELECT count(*) FROM scoped_tasks WHERE NOT COALESCE(is_active, true)),
      'total_views', (SELECT count(*) FROM views_in_range),
      'total_acceptances', (SELECT count(*) FROM acceptances_in_range),
      'in_progress_count', (SELECT count(*) FROM acceptances_in_range WHERE status = 'in_progress'),
      'total_submissions', (SELECT count(*) FROM submissions_in_range),
      'approved_completions', (SELECT count(*) FROM completions_in_range),
      'rejected_submissions', (SELECT count(*) FROM submissions_in_range WHERE status = 'rejected'),
      'pending_review', (SELECT count(*) FROM submissions_in_range WHERE status = 'pending'),
      'total_credits_funded', COALESCE((SELECT sum(COALESCE(reward_credits, 5) * COALESCE(max_completions, 1)) FROM scoped_tasks), 0),
      'total_credits_spent', COALESCE((SELECT sum(credits_spent) FROM per_task_metrics), 0),
      'link_clicks_total', (SELECT count(*) FROM all_link_clicks WHERE click_id IS NOT NULL),
      'link_clicks_unique', (SELECT count(DISTINCT COALESCE(visitor_token, click_id::text)) FROM all_link_clicks WHERE click_id IS NOT NULL),
      'previous_period', (SELECT jsonb_build_object(
        'views', pp.views,
        'acceptances', pp.acceptances,
        'submissions', pp.submissions,
        'approved', pp.approved,
        'link_clicks', pp.link_clicks
      ) FROM prev_period pp)
    ),
    'timeseries', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'date', to_char(da.day, 'YYYY-MM-DD'),
          'views', COALESCE(dv.cnt, 0),
          'acceptances', COALESCE(dac.cnt, 0),
          'submissions', COALESCE(ds.cnt, 0),
          'approved', COALESCE(dap.cnt, 0),
          'link_clicks', COALESCE(dc.cnt, 0)
        )
        ORDER BY da.day ASC
      )
      FROM day_axis da
      LEFT JOIN daily_views dv ON dv.day = da.day
      LEFT JOIN daily_acceptances dac ON dac.day = da.day
      LEFT JOIN daily_submissions ds ON ds.day = da.day
      LEFT JOIN daily_approved dap ON dap.day = da.day
      LEFT JOIN daily_clicks dc ON dc.day = da.day
    ), '[]'::jsonb),
    'tasks', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'task_id', ptm.task_id,
          'title', ptm.title,
          'task_type', ptm.task_type,
          'is_active', ptm.is_active,
          'created_at', ptm.created_at,
          'reward_credits', ptm.reward_credits,
          'max_completions', ptm.max_completions,
          'completions_count', ptm.completions_count,
          'remaining_spots', ptm.remaining_spots,
          'target_state_scope', ptm.target_state_scope,
          'target_states', COALESCE(ptm.target_states, ARRAY[]::text[]),
          'share_url', ptm.share_url,
          'views', ptm.views,
          'acceptances', ptm.acceptances,
          'in_progress_count', ptm.in_progress_count,
          'submissions', ptm.submissions,
          'approved', ptm.approved,
          'rejected', ptm.rejected,
          'pending_review', ptm.pending_review,
          'credits_funded', ptm.credits_funded,
          'credits_spent', ptm.credits_spent,
          'has_trackable_link', ptm.has_trackable_link,
          'short_link_id', ptm.short_link_id,
          'short_link_slug', ptm.short_link_slug,
          'short_link_target_url', ptm.short_link_target_url,
          'link_clicks_total', ptm.link_clicks_total,
          'link_clicks_unique', ptm.link_clicks_unique,
          'link_clicks_repeat', GREATEST(0, ptm.link_clicks_total - ptm.link_clicks_unique)
        )
      )
      FROM per_task_metrics ptm
    ), '[]'::jsonb),
    'short_links', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'link_id', sls.link_id,
          'task_id', sls.task_id,
          'slug', sls.slug,
          'target_url', sls.target_url,
          'title', sls.title,
          'source_type', sls.source_type,
          'clicks_total', sls.clicks_total,
          'clicks_unique', sls.clicks_unique,
          'clicks_repeat', GREATEST(0, sls.clicks_total - sls.clicks_unique)
        )
      )
      FROM short_link_summary sls
    ), '[]'::jsonb),
    'performers', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'task_id', up.task_id,
          'task_title', up.task_title,
          'task_reward', up.task_reward,
          'task_type', up.task_type,
          'user_id', up.user_id,
          'status', up.status,
          'accepted_at', up.accepted_at,
          'submitted_at', up.submitted_at,
          'reviewed_at', up.reviewed_at,
          'expires_at', up.expires_at,
          'auto_approved', up.auto_approved,
          'submission_id', up.submission_id,
          'proof_url', up.proof_url,
          'proof_text', up.proof_text,
          'rejection_reason', up.rejection_reason,
          'platform_used', up.platform_used,
          'activity_at', up.activity_at,
          'performer_type', up.performer_type,
          'performer_name', up.performer_name,
          'performer_avatar', up.performer_avatar,
          'performer_verified', up.performer_verified,
          'performer_business_slug', up.performer_business_slug,
          'performer_state', up.performer_state
        )
        ORDER BY up.activity_at DESC
      )
      FROM (SELECT * FROM unified_performers ORDER BY activity_at DESC LIMIT 400) up
    ), '[]'::jsonb)
  ) INTO v_result;

  RETURN v_result;
END;
$$;
GRANT EXECUTE ON FUNCTION public.get_creator_task_analytics(uuid, timestamptz, timestamptz) TO authenticated;
