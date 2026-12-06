-- =============================================================================
-- GGD AD NETWORK — USER LOCATION DETECTION & STATE SELECTION
-- =============================================================================
-- 1. Reuses existing public.profiles.state column and adds country, lga, city.
-- 2. Creates strictly private public.user_private_locations for street_address,
--    latitude, and longitude (since public.profiles has a public storefront
--    SELECT policy and must never expose exact residential addresses or GPS).
-- 3. Extends public.handle_new_user() to persist signup location metadata cleanly.
-- =============================================================================

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS country text DEFAULT 'Nigeria',
  ADD COLUMN IF NOT EXISTS lga text,
  ADD COLUMN IF NOT EXISTS city text;

UPDATE public.profiles
SET country = 'Nigeria'
WHERE country IS NULL;

CREATE INDEX IF NOT EXISTS idx_profiles_state ON public.profiles(state);

CREATE TABLE IF NOT EXISTS public.user_private_locations (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  street_address text,
  latitude double precision,
  longitude double precision,
  location_precision text NOT NULL DEFAULT 'manual',
  location_source text NOT NULL DEFAULT 'manual',
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.user_private_locations ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.user_private_locations FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_private_locations TO authenticated;
GRANT ALL ON public.user_private_locations TO service_role;

DROP POLICY IF EXISTS "Users can view own private location" ON public.user_private_locations;
CREATE POLICY "Users can view own private location"
  ON public.user_private_locations
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id OR public.has_role(auth.uid(), 'admin'::public.app_role));

DROP POLICY IF EXISTS "Users can insert own private location" ON public.user_private_locations;
CREATE POLICY "Users can insert own private location"
  ON public.user_private_locations
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update own private location" ON public.user_private_locations;
CREATE POLICY "Users can update own private location"
  ON public.user_private_locations
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id OR public.has_role(auth.uid(), 'admin'::public.app_role))
  WITH CHECK (auth.uid() = user_id OR public.has_role(auth.uid(), 'admin'::public.app_role));

DROP POLICY IF EXISTS "Users can delete own private location" ON public.user_private_locations;
CREATE POLICY "Users can delete own private location"
  ON public.user_private_locations
  FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id OR public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  bonus_amount numeric := 0;
  ref_code text;
  ref_user uuid;
  meta_country text;
  meta_state text;
  meta_lga text;
  meta_city text;
BEGIN
  ref_code := NEW.raw_user_meta_data->>'ref';
  IF ref_code IS NOT NULL AND ref_code <> '' THEN
    SELECT user_id INTO ref_user FROM public.profiles WHERE referral_code = ref_code LIMIT 1;
  END IF;

  meta_country := NULLIF(trim(COALESCE(NEW.raw_user_meta_data->>'country', '')), '');
  meta_state := NULLIF(trim(COALESCE(NEW.raw_user_meta_data->>'state', '')), '');
  meta_lga := NULLIF(trim(COALESCE(NEW.raw_user_meta_data->>'lga', '')), '');
  meta_city := NULLIF(trim(COALESCE(NEW.raw_user_meta_data->>'city', '')), '');

  INSERT INTO public.profiles (
    user_id,
    email,
    display_name,
    referral_code,
    referred_by_user_id,
    referred_by,
    country,
    state,
    lga,
    city
  )
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'display_name', split_part(NEW.email, '@', 1)),
    substring(replace(NEW.id::text, '-', ''), 1, 8),
    ref_user,
    ref_code,
    COALESCE(meta_country, 'Nigeria'),
    meta_state,
    meta_lga,
    meta_city
  )
  ON CONFLICT (user_id) DO UPDATE
    SET country = COALESCE(public.profiles.country, EXCLUDED.country),
        state = COALESCE(public.profiles.state, EXCLUDED.state),
        lga = COALESCE(public.profiles.lga, EXCLUDED.lga),
        city = COALESCE(public.profiles.city, EXCLUDED.city);

  INSERT INTO public.user_roles (user_id, role)
  VALUES (NEW.id, 'business')
  ON CONFLICT (user_id, role) DO NOTHING;

  INSERT INTO public.user_roles (user_id, role, premium_tier, premium_expires_at)
  VALUES (NEW.id, 'premium', 0, now() + interval '1 month')
  ON CONFLICT (user_id, role) DO NOTHING;

  BEGIN
    SELECT COALESCE(NULLIF(value, '')::numeric, 0) INTO bonus_amount
    FROM public.app_settings WHERE key = 'vendor_wallet_bonus';
  EXCEPTION WHEN OTHERS THEN
    bonus_amount := 0;
  END;

  INSERT INTO public.task_wallets (user_id, balance, total_funded)
  VALUES (NEW.id, COALESCE(bonus_amount, 0), COALESCE(bonus_amount, 0))
  ON CONFLICT (user_id) DO NOTHING;

  RETURN NEW;
END;
$function$;
