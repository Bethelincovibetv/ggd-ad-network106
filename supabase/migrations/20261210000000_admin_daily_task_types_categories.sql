-- =============================================================================
-- GGD AD NETWORK — ADMIN DAILY TASK TYPE & CATEGORY MANAGEMENT
-- =============================================================================
-- 1. Creates normalized config tables `public.daily_task_categories` and
--    `public.daily_task_types` specifically for peer-to-peer Daily Tasks
--    (`public.tasks`), leaving Syndicate Tasks completely untouched.
-- 2. Seeds all canonical TASK_CATEGORIES and CREDIT_TASK_GOALS idempotently.
-- 3. Enforces case-insensitive uniqueness on category & type labels so
--    duplicate categories cannot be created even via direct API calls.
-- 4. Preserves existing task-category relationships when categories are renamed
--    because `category_key` is an immutable/cascading key separate from `label`.
-- 5. Protects configuration tables with strict Admin-only write RLS & RPCs.
-- 6. Enforces disabled task types & disabled categories on `public.tasks`
--    INSERT and UPDATE OF task_type via BEFORE trigger, while preserving
--    all existing tasks, acceptances, proofs, completions, and rewards.
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.daily_task_categories (
  key text PRIMARY KEY,
  label text NOT NULL,
  short_label text NOT NULL,
  description text NOT NULL DEFAULT '',
  icon_name text NOT NULL DEFAULT 'Layers',
  color_theme text NOT NULL DEFAULT 'orange',
  display_order integer NOT NULL DEFAULT 100,
  is_enabled boolean NOT NULL DEFAULT true,
  is_system boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT daily_task_categories_key_format CHECK (key ~ '^[a-z0-9_]{2,50}$'),
  CONSTRAINT daily_task_categories_label_len CHECK (length(trim(label)) BETWEEN 2 AND 60),
  CONSTRAINT daily_task_categories_short_label_len CHECK (length(trim(short_label)) BETWEEN 2 AND 30)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_daily_task_categories_unique_label_ci
  ON public.daily_task_categories (lower(trim(label)));

CREATE INDEX IF NOT EXISTS idx_daily_task_categories_order
  ON public.daily_task_categories (display_order ASC, created_at ASC);

CREATE TABLE IF NOT EXISTS public.daily_task_types (
  key text PRIMARY KEY,
  label text NOT NULL,
  hint text NOT NULL DEFAULT '',
  category_key text NOT NULL REFERENCES public.daily_task_categories(key) ON UPDATE CASCADE ON DELETE RESTRICT,
  icon_name text NOT NULL DEFAULT 'Share2',
  url_label text NOT NULL DEFAULT 'Destination link',
  is_youtube boolean NOT NULL DEFAULT false,
  is_timed boolean NOT NULL DEFAULT false,
  is_enabled boolean NOT NULL DEFAULT true,
  show_in_creator boolean NOT NULL DEFAULT true,
  display_order integer NOT NULL DEFAULT 100,
  is_system boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT daily_task_types_key_format CHECK (key ~ '^[a-z0-9_]{2,50}$'),
  CONSTRAINT daily_task_types_label_len CHECK (length(trim(label)) BETWEEN 2 AND 80)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_daily_task_types_unique_label_ci
  ON public.daily_task_types (lower(trim(label)));

CREATE INDEX IF NOT EXISTS idx_daily_task_types_category_order
  ON public.daily_task_types (category_key, display_order ASC);

-- Seed canonical Daily Task categories matching TASK_CATEGORIES
INSERT INTO public.daily_task_categories (
  key, label, short_label, description, icon_name, color_theme, display_order, is_enabled, is_system
) VALUES
  ('social_promo', 'Social & Flyer', 'Social', 'Share flyers, links & promos on WhatsApp, Facebook & X', 'Share2', 'orange', 1, true, true),
  ('youtube_video', 'Video & YouTube', 'Video', 'Watch videos, subscribe, like & comment on YouTube', 'Youtube', 'red', 2, true, true),
  ('website_visit', 'Website Visits', 'Websites', 'Visit landing pages, stores & partner websites', 'Globe', 'blue', 3, true, true),
  ('content_copy', 'Copy & Content', 'Content', 'Copy marketing captions, pitches & announcements', 'FileText', 'purple', 4, true, true),
  ('app_promo', 'App & Sign-up', 'Apps', 'Try mobile apps, register & complete user sign-ups', 'Smartphone', 'emerald', 5, true, true)
ON CONFLICT (key) DO NOTHING;

-- Seed canonical Daily Task types matching CREDIT_TASK_GOALS + legacy task_type keys
INSERT INTO public.daily_task_types (
  key, label, hint, category_key, icon_name, url_label, is_youtube, is_timed, is_enabled, show_in_creator, display_order, is_system
) VALUES
  ('flyer_link', 'Main Flyer & Link', 'Users share your promotional flyer and link', 'social_promo', 'Image', 'Destination link to share', false, false, true, true, 1, true),
  ('description', 'Description & Copy', 'Users copy & broadcast your text caption/copy', 'content_copy', 'FileText', 'Optional link to include', false, false, true, true, 2, true),
  ('share', 'Full Promo Package', 'Users share flyer, description and link', 'social_promo', 'Share2', 'Link to share', false, false, true, true, 3, true),
  ('youtube_views', 'YouTube Views', 'Users watch your video in the feed', 'youtube_video', 'Youtube', 'YouTube video URL', true, true, true, true, 4, true),
  ('youtube_watch', 'YouTube Watch Time', 'Users watch for a set duration', 'youtube_video', 'Timer', 'YouTube video URL', true, true, true, true, 5, true),
  ('youtube_likes', 'YouTube Likes', 'Users watch then like your video', 'youtube_video', 'ThumbsUp', 'YouTube video URL', true, true, true, true, 6, true),
  ('youtube_comments', 'YouTube Comments', 'Users watch then comment', 'youtube_video', 'MessageSquare', 'YouTube video URL', true, true, true, true, 7, true),
  ('youtube_subscribe', 'YouTube Subscribers', 'Users watch then subscribe', 'youtube_video', 'UserPlus', 'YouTube channel / video URL', true, true, true, true, 8, true),
  ('website_visit', 'Website Visits', 'Users visit your website or landing page', 'website_visit', 'Globe', 'Website URL', false, false, true, true, 9, true),
  ('app_promo', 'App & Sign-up Promo', 'Users install your app or sign up via link', 'app_promo', 'Smartphone', 'App store or sign-up URL', false, false, true, true, 10, true),
  ('youtube', 'YouTube Video (Legacy)', 'Legacy YouTube video watch task', 'youtube_video', 'Youtube', 'YouTube video URL', true, true, true, false, 90, true),
  ('video', 'Video Watch (Legacy)', 'Legacy video watch task', 'youtube_video', 'Video', 'Video URL', true, true, true, false, 91, true),
  ('social', 'Social Share (Legacy)', 'Legacy social share task', 'social_promo', 'Share2', 'Link to share', false, false, true, false, 92, true)
ON CONFLICT (key) DO NOTHING;

-- Strict RLS: everyone can read configuration, ONLY admins can create/update/delete
ALTER TABLE public.daily_task_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.daily_task_types ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public can read daily task categories" ON public.daily_task_categories;
CREATE POLICY "Public can read daily task categories"
  ON public.daily_task_categories
  FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "Admins can insert daily task categories" ON public.daily_task_categories;
CREATE POLICY "Admins can insert daily task categories"
  ON public.daily_task_categories
  FOR INSERT
  TO authenticated
  WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role));

DROP POLICY IF EXISTS "Admins can update daily task categories" ON public.daily_task_categories;
CREATE POLICY "Admins can update daily task categories"
  ON public.daily_task_categories
  FOR UPDATE
  TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::public.app_role))
  WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role));

DROP POLICY IF EXISTS "Admins can delete custom daily task categories" ON public.daily_task_categories;
CREATE POLICY "Admins can delete custom daily task categories"
  ON public.daily_task_categories
  FOR DELETE
  TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::public.app_role) AND is_system = false);

DROP POLICY IF EXISTS "Public can read daily task types" ON public.daily_task_types;
CREATE POLICY "Public can read daily task types"
  ON public.daily_task_types
  FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "Admins can insert daily task types" ON public.daily_task_types;
CREATE POLICY "Admins can insert daily task types"
  ON public.daily_task_types
  FOR INSERT
  TO authenticated
  WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role));

DROP POLICY IF EXISTS "Admins can update daily task types" ON public.daily_task_types;
CREATE POLICY "Admins can update daily task types"
  ON public.daily_task_types
  FOR UPDATE
  TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::public.app_role))
  WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role));

DROP POLICY IF EXISTS "Admins can delete custom daily task types" ON public.daily_task_types;
CREATE POLICY "Admins can delete custom daily task types"
  ON public.daily_task_types
  FOR DELETE
  TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::public.app_role) AND is_system = false);

-- Backend validation trigger on public.tasks:
-- Prevents creating tasks (or changing task_type) with a disabled/unknown task type
-- or disabled category, even via manipulated API/REST requests.
-- Crucially preserves all existing tasks when updating completions_count, status,
-- descriptions, rewards, proofs, or acceptances (when task_type is unchanged).
CREATE OR REPLACE FUNCTION public.validate_daily_task_type_availability()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_type_key text := lower(trim(COALESCE(NULLIF(NEW.task_type, ''), 'share')));
  v_old_key text;
  v_type_enabled boolean;
  v_type_label text;
  v_cat_enabled boolean;
  v_cat_label text;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    v_old_key := lower(trim(COALESCE(NULLIF(OLD.task_type, ''), 'share')));
    IF v_type_key = v_old_key THEN
      RETURN NEW;
    END IF;
  END IF;

  NEW.task_type := v_type_key;

  SELECT t.is_enabled, t.label, c.is_enabled, c.label
  INTO v_type_enabled, v_type_label, v_cat_enabled, v_cat_label
  FROM public.daily_task_types t
  JOIN public.daily_task_categories c ON c.key = t.category_key
  WHERE t.key = v_type_key;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Daily task type "%" is invalid or not configured.', v_type_key;
  END IF;

  IF COALESCE(v_cat_enabled, false) = false THEN
    RAISE EXCEPTION 'Task category "%" is currently disabled by an administrator.', COALESCE(v_cat_label, v_type_key);
  END IF;

  IF COALESCE(v_type_enabled, false) = false THEN
    RAISE EXCEPTION 'Task type "%" is currently disabled by an administrator.', COALESCE(v_type_label, v_type_key);
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.validate_daily_task_type_availability() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS tasks_validate_type_availability_trigger ON public.tasks;
CREATE TRIGGER tasks_validate_type_availability_trigger
  BEFORE INSERT OR UPDATE OF task_type ON public.tasks
  FOR EACH ROW
  EXECUTE FUNCTION public.validate_daily_task_type_availability();

-- Admin RPC: Create or Rename/Update a Daily Task Category (preserving key & existing relationships)
CREATE OR REPLACE FUNCTION public.admin_upsert_daily_task_category(
  p_key text DEFAULT NULL,
  p_label text DEFAULT NULL,
  p_short_label text DEFAULT NULL,
  p_description text DEFAULT '',
  p_icon_name text DEFAULT 'Layers',
  p_color_theme text DEFAULT 'orange',
  p_display_order integer DEFAULT NULL,
  p_is_enabled boolean DEFAULT true
)
RETURNS public.daily_task_categories
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller uuid := auth.uid();
  v_clean_label text := trim(regexp_replace(COALESCE(p_label, ''), '\s+', ' ', 'g'));
  v_clean_short text := trim(regexp_replace(COALESCE(NULLIF(p_short_label, ''), v_clean_label), '\s+', ' ', 'g'));
  v_key text := lower(trim(COALESCE(p_key, '')));
  v_existing public.daily_task_categories%ROWTYPE;
  v_next_order integer;
  v_result public.daily_task_categories%ROWTYPE;
BEGIN
  IF v_caller IS NULL OR NOT public.has_role(v_caller, 'admin'::public.app_role) THEN
    RAISE EXCEPTION 'Unauthorized: Administrator role required to manage task categories.';
  END IF;

  IF length(v_clean_label) < 2 OR length(v_clean_label) > 60 THEN
    RAISE EXCEPTION 'Category name must be between 2 and 60 characters.';
  END IF;

  IF length(v_clean_short) > 30 THEN
    v_clean_short := left(v_clean_short, 30);
  END IF;

  IF v_key = '' THEN
    v_key := regexp_replace(lower(v_clean_label), '[^a-z0-9]+', '_', 'g');
    v_key := regexp_replace(v_key, '^_+|_+$', '', 'g');
    IF length(v_key) < 2 THEN
      v_key := 'cat_' || substr(md5(v_clean_label || now()::text), 1, 8);
    END IF;
    v_key := left(v_key, 50);
  END IF;

  IF v_key !~ '^[a-z0-9_]{2,50}$' THEN
    RAISE EXCEPTION 'Category key must contain only lowercase letters, numbers, and underscores.';
  END IF;

  -- Prevent duplicate category labels (case-insensitive)
  IF EXISTS (
    SELECT 1 FROM public.daily_task_categories
    WHERE lower(trim(label)) = lower(v_clean_label)
      AND key <> v_key
  ) THEN
    RAISE EXCEPTION 'A category named "%" already exists.', v_clean_label;
  END IF;

  SELECT * INTO v_existing FROM public.daily_task_categories WHERE key = v_key;

  IF FOUND THEN
    UPDATE public.daily_task_categories
    SET
      label = v_clean_label,
      short_label = v_clean_short,
      description = COALESCE(p_description, description),
      icon_name = COALESCE(NULLIF(trim(p_icon_name), ''), icon_name),
      color_theme = COALESCE(NULLIF(trim(p_color_theme), ''), color_theme),
      display_order = COALESCE(p_display_order, display_order),
      is_enabled = COALESCE(p_is_enabled, is_enabled),
      updated_at = now()
    WHERE key = v_key
    RETURNING * INTO v_result;
  ELSE
    SELECT COALESCE(MAX(display_order), 0) + 1 INTO v_next_order FROM public.daily_task_categories;
    INSERT INTO public.daily_task_categories (
      key, label, short_label, description, icon_name, color_theme, display_order, is_enabled, is_system
    ) VALUES (
      v_key,
      v_clean_label,
      v_clean_short,
      COALESCE(p_description, ''),
      COALESCE(NULLIF(trim(p_icon_name), ''), 'Layers'),
      COALESCE(NULLIF(trim(p_color_theme), ''), 'orange'),
      COALESCE(p_display_order, v_next_order),
      COALESCE(p_is_enabled, true),
      false
    )
    RETURNING * INTO v_result;
  END IF;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_upsert_daily_task_category(text, text, text, text, text, text, integer, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_upsert_daily_task_category(text, text, text, text, text, text, integer, boolean) TO authenticated;

-- Admin RPC: Reorder Daily Task Categories atomically
CREATE OR REPLACE FUNCTION public.admin_reorder_daily_task_categories(
  p_ordered_keys text[]
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller uuid := auth.uid();
  v_idx integer := 1;
  v_key text;
BEGIN
  IF v_caller IS NULL OR NOT public.has_role(v_caller, 'admin'::public.app_role) THEN
    RAISE EXCEPTION 'Unauthorized: Administrator role required to reorder task categories.';
  END IF;

  IF p_ordered_keys IS NULL OR cardinality(p_ordered_keys) = 0 THEN
    RETURN;
  END IF;

  FOREACH v_key IN ARRAY p_ordered_keys LOOP
    UPDATE public.daily_task_categories
    SET display_order = v_idx, updated_at = now()
    WHERE key = v_key;
    v_idx := v_idx + 1;
  END LOOP;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_reorder_daily_task_categories(text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_reorder_daily_task_categories(text[]) TO authenticated;

-- Admin RPC: Enable / Disable or Update a Daily Task Type
CREATE OR REPLACE FUNCTION public.admin_upsert_daily_task_type(
  p_key text,
  p_label text DEFAULT NULL,
  p_hint text DEFAULT NULL,
  p_category_key text DEFAULT NULL,
  p_icon_name text DEFAULT NULL,
  p_url_label text DEFAULT NULL,
  p_is_youtube boolean DEFAULT NULL,
  p_is_timed boolean DEFAULT NULL,
  p_is_enabled boolean DEFAULT NULL,
  p_show_in_creator boolean DEFAULT NULL,
  p_display_order integer DEFAULT NULL
)
RETURNS public.daily_task_types
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller uuid := auth.uid();
  v_key text := lower(trim(COALESCE(p_key, '')));
  v_clean_label text;
  v_existing public.daily_task_types%ROWTYPE;
  v_next_order integer;
  v_result public.daily_task_types%ROWTYPE;
BEGIN
  IF v_caller IS NULL OR NOT public.has_role(v_caller, 'admin'::public.app_role) THEN
    RAISE EXCEPTION 'Unauthorized: Administrator role required to manage task types.';
  END IF;

  IF v_key !~ '^[a-z0-9_]{2,50}$' THEN
    RAISE EXCEPTION 'Task type key must be 2-50 lowercase alphanumeric/underscore characters.';
  END IF;

  SELECT * INTO v_existing FROM public.daily_task_types WHERE key = v_key;

  IF FOUND THEN
    v_clean_label := COALESCE(NULLIF(trim(regexp_replace(COALESCE(p_label, ''), '\s+', ' ', 'g')), ''), v_existing.label);

    IF EXISTS (
      SELECT 1 FROM public.daily_task_types
      WHERE lower(trim(label)) = lower(v_clean_label) AND key <> v_key
    ) THEN
      RAISE EXCEPTION 'A task type named "%" already exists.', v_clean_label;
    END IF;

    IF p_category_key IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM public.daily_task_categories WHERE key = p_category_key
    ) THEN
      RAISE EXCEPTION 'Target category "%" does not exist.', p_category_key;
    END IF;

    UPDATE public.daily_task_types
    SET
      label = v_clean_label,
      hint = COALESCE(p_hint, hint),
      category_key = COALESCE(p_category_key, category_key),
      icon_name = COALESCE(NULLIF(trim(p_icon_name), ''), icon_name),
      url_label = COALESCE(NULLIF(trim(p_url_label), ''), url_label),
      is_youtube = COALESCE(p_is_youtube, is_youtube),
      is_timed = COALESCE(p_is_timed, is_timed),
      is_enabled = COALESCE(p_is_enabled, is_enabled),
      show_in_creator = COALESCE(p_show_in_creator, show_in_creator),
      display_order = COALESCE(p_display_order, display_order),
      updated_at = now()
    WHERE key = v_key
    RETURNING * INTO v_result;
  ELSE
    v_clean_label := trim(regexp_replace(COALESCE(p_label, ''), '\s+', ' ', 'g'));
    IF length(v_clean_label) < 2 OR length(v_clean_label) > 80 THEN
      RAISE EXCEPTION 'Task type name must be between 2 and 80 characters.';
    END IF;
    IF p_category_key IS NULL OR NOT EXISTS (
      SELECT 1 FROM public.daily_task_categories WHERE key = p_category_key
    ) THEN
      RAISE EXCEPTION 'Please select a valid category for the new task type.';
    END IF;
    IF EXISTS (
      SELECT 1 FROM public.daily_task_types WHERE lower(trim(label)) = lower(v_clean_label)
    ) THEN
      RAISE EXCEPTION 'A task type named "%" already exists.', v_clean_label;
    END IF;

    SELECT COALESCE(MAX(display_order), 0) + 1 INTO v_next_order FROM public.daily_task_types;

    INSERT INTO public.daily_task_types (
      key, label, hint, category_key, icon_name, url_label, is_youtube, is_timed, is_enabled, show_in_creator, display_order, is_system
    ) VALUES (
      v_key,
      v_clean_label,
      COALESCE(p_hint, ''),
      p_category_key,
      COALESCE(NULLIF(trim(p_icon_name), ''), 'Share2'),
      COALESCE(NULLIF(trim(p_url_label), ''), 'Destination link'),
      COALESCE(p_is_youtube, false),
      COALESCE(p_is_timed, false),
      COALESCE(p_is_enabled, true),
      COALESCE(p_show_in_creator, true),
      COALESCE(p_display_order, v_next_order),
      false
    )
    RETURNING * INTO v_result;
  END IF;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_upsert_daily_task_type(text, text, text, text, text, text, boolean, boolean, boolean, boolean, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_upsert_daily_task_type(text, text, text, text, text, text, boolean, boolean, boolean, boolean, integer) TO authenticated;
