-- =============================================================================
-- GGD AD NETWORK — SECURITY HARDENING, DECIMAL EXCHANGE RATE & FINANCIAL PARITY
-- =============================================================================
-- 1. Mirrors 0007_campaign_revenue_and_reward_pool_backend.sql idempotently in
--    supabase/migrations/ (allocations, reward ledger, revenue share settings,
--    and RPCs).
-- 2. Fixes integer truncation bug in credit_exchange_rate SQL regexes (^\d+$
--    rejected decimal rate 0.48 and fell back to 100).
-- 3. Enhances admin_process_withdrawal to support payment references and
--    prevents duplicate payouts across pending/processing/completed states.
-- 4. Restricts anonymous/non-admin reads on sensitive keys in app_settings.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. Hardening app_settings RLS (protect secrets while keeping public config readable)
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "Anon can read settings" ON public.app_settings;
DROP POLICY IF EXISTS "Anyone can read settings" ON public.app_settings;
DROP POLICY IF EXISTS "Admins can read all settings" ON public.app_settings;
DROP POLICY IF EXISTS "Public can read non-sensitive settings" ON public.app_settings;

CREATE POLICY "Admins can read all settings"
  ON public.app_settings
  FOR SELECT
  TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE POLICY "Public can read non-sensitive settings"
  ON public.app_settings
  FOR SELECT
  TO anon, authenticated
  USING (
    key NOT IN (
      'paystack_secret_key',
      'paystack_live_secret_key',
      'paystack_test_secret_key',
      'gemini_api_key',
      'admin_gemini_key',
      'google_ai_key',
      'ai_api_key',
      'pexels_api_key',
      'sabuss_api_key',
      'eco_api_key',
      'smtp_pass',
      'email_password',
      'admin_email_accounts'
    )
    AND key NOT LIKE 'biz_memory_%'
    AND key NOT LIKE 'dgt_order_%'
  );

-- ---------------------------------------------------------------------------
-- 2. Campaign Revenue Share & Reward Pool Parity (mirrors drizzle 0007)
-- ---------------------------------------------------------------------------
INSERT INTO public.app_settings (key, value)
VALUES
  ('revenue_share_user_pool_pct', '80'),
  ('revenue_share_admin_pct', '20'),
  ('credit_exchange_rate', '0.48')
ON CONFLICT (key) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.campaign_financial_allocations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  funding_source text NOT NULL CHECK (length(trim(funding_source)) BETWEEN 1 AND 40),
  campaign_reference text NOT NULL CHECK (length(trim(campaign_reference)) BETWEEN 1 AND 200),
  external_reference text NOT NULL CHECK (length(trim(external_reference)) BETWEEN 1 AND 200),
  funded_by uuid NOT NULL,
  gross_amount_naira numeric(14,2) NOT NULL CHECK (gross_amount_naira > 0),
  user_pool_amount_naira numeric(14,2) NOT NULL CHECK (user_pool_amount_naira >= 0),
  admin_revenue_amount_naira numeric(14,2) NOT NULL CHECK (admin_revenue_amount_naira >= 0),
  user_pool_percentage numeric(5,2) NOT NULL CHECK (user_pool_percentage BETWEEN 0 AND 100),
  admin_revenue_percentage numeric(5,2) NOT NULL CHECK (admin_revenue_percentage BETWEEN 0 AND 100),
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT campaign_financial_allocations_split_total_check
    CHECK (round(user_pool_amount_naira + admin_revenue_amount_naira, 2) = gross_amount_naira),
  CONSTRAINT campaign_financial_allocations_external_reference_key
    UNIQUE (funding_source, external_reference)
);

GRANT SELECT ON public.campaign_financial_allocations TO authenticated;
GRANT ALL ON public.campaign_financial_allocations TO service_role;
ALTER TABLE public.campaign_financial_allocations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins can view campaign financial allocations" ON public.campaign_financial_allocations;
CREATE POLICY "Admins can view campaign financial allocations"
  ON public.campaign_financial_allocations
  FOR SELECT TO authenticated
  USING ((select public.has_role((select auth.uid()), 'admin'::public.app_role)));

CREATE TABLE IF NOT EXISTS public.campaign_reward_ledger (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  allocation_id uuid NOT NULL REFERENCES public.campaign_financial_allocations(id) ON DELETE RESTRICT,
  task_id uuid NOT NULL REFERENCES public.tasks(id) ON DELETE RESTRICT,
  proof_submission_id uuid REFERENCES public.task_proof_submissions(id) ON DELETE RESTRICT,
  user_id uuid NOT NULL,
  credits integer NOT NULL CHECK (credits > 0),
  naira_per_credit numeric(12,4) NOT NULL CHECK (naira_per_credit > 0),
  naira_value numeric(14,2) NOT NULL DEFAULT 0 CHECK (naira_value >= 0),
  status text NOT NULL CHECK (status IN ('pending', 'approved', 'rejected', 'reversed')),
  idempotency_key text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  approved_at timestamptz,
  reversed_at timestamptz,
  reversed_by uuid,
  reversal_reason text
);

GRANT SELECT ON public.campaign_reward_ledger TO authenticated;
GRANT ALL ON public.campaign_reward_ledger TO service_role;
ALTER TABLE public.campaign_reward_ledger ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users and admins can view campaign reward ledger" ON public.campaign_reward_ledger;
CREATE POLICY "Users and admins can view campaign reward ledger"
  ON public.campaign_reward_ledger
  FOR SELECT TO authenticated
  USING (
    user_id = (select auth.uid())
    OR (select public.has_role((select auth.uid()), 'admin'::public.app_role))
  );

CREATE INDEX IF NOT EXISTS campaign_financial_allocations_campaign_idx
  ON public.campaign_financial_allocations (funding_source, campaign_reference, created_at DESC);
CREATE INDEX IF NOT EXISTS campaign_reward_ledger_user_created_idx
  ON public.campaign_reward_ledger (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS campaign_reward_ledger_allocation_status_idx
  ON public.campaign_reward_ledger (allocation_id, status);
CREATE UNIQUE INDEX IF NOT EXISTS campaign_reward_ledger_one_approved_per_task_user_idx
  ON public.campaign_reward_ledger (task_id, user_id)
  WHERE status = 'approved';

ALTER TABLE public.tasks
  ADD COLUMN IF NOT EXISTS financial_allocation_id uuid;
CREATE INDEX IF NOT EXISTS tasks_financial_allocation_id_idx
  ON public.tasks (financial_allocation_id);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'tasks_financial_allocation_id_fkey'
      AND conrelid = 'public.tasks'::regclass
  ) THEN
    ALTER TABLE public.tasks
      ADD CONSTRAINT tasks_financial_allocation_id_fkey
      FOREIGN KEY (financial_allocation_id)
      REFERENCES public.campaign_financial_allocations(id)
      ON DELETE RESTRICT;
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.validate_revenue_share_settings()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_key text;
  v_user_setting text;
  v_admin_setting text;
  v_user_pct numeric;
  v_admin_pct numeric;
BEGIN
  IF TG_OP = 'DELETE' THEN
    v_key := OLD.key;
  ELSE
    v_key := NEW.key;
  END IF;

  IF v_key NOT IN ('revenue_share_user_pool_pct', 'revenue_share_admin_pct')
     AND (TG_OP <> 'UPDATE' OR OLD.key NOT IN ('revenue_share_user_pool_pct', 'revenue_share_admin_pct')) THEN
    RETURN NULL;
  END IF;

  SELECT value INTO v_user_setting FROM public.app_settings WHERE key = 'revenue_share_user_pool_pct';
  SELECT value INTO v_admin_setting FROM public.app_settings WHERE key = 'revenue_share_admin_pct';
  IF v_user_setting IS NULL OR v_admin_setting IS NULL
     OR v_user_setting !~ '^([0-9]+)(\.[0-9]{1,2})?$'
     OR v_admin_setting !~ '^([0-9]+)(\.[0-9]{1,2})?$' THEN
    RAISE EXCEPTION 'Both revenue-sharing percentages must be valid numbers.';
  END IF;
  v_user_pct := v_user_setting::numeric;
  v_admin_pct := v_admin_setting::numeric;
  IF v_user_pct < 0 OR v_user_pct > 100 OR v_admin_pct < 0 OR v_admin_pct > 100
     OR round(v_user_pct + v_admin_pct, 2) <> 100 THEN
    RAISE EXCEPTION 'User reward and admin revenue percentages must total 100.';
  END IF;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS validate_revenue_share_settings_trigger ON public.app_settings;
CREATE CONSTRAINT TRIGGER validate_revenue_share_settings_trigger
AFTER INSERT OR UPDATE OR DELETE ON public.app_settings
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION public.validate_revenue_share_settings();

CREATE OR REPLACE FUNCTION public.admin_set_revenue_share(p_user_pool_pct numeric, p_admin_revenue_pct numeric)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin_id uuid := auth.uid();
BEGIN
  IF v_admin_id IS NULL OR NOT public.has_role(v_admin_id, 'admin'::public.app_role) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Admin role required.');
  END IF;
  IF p_user_pool_pct IS NULL OR p_admin_revenue_pct IS NULL
     OR p_user_pool_pct < 0 OR p_user_pool_pct > 100
     OR p_admin_revenue_pct < 0 OR p_admin_revenue_pct > 100
     OR round(p_user_pool_pct + p_admin_revenue_pct, 2) <> 100 THEN
    RETURN jsonb_build_object('success', false, 'error', 'Revenue-sharing percentages must total 100.');
  END IF;

  INSERT INTO public.app_settings (key, value, updated_at)
  VALUES ('revenue_share_user_pool_pct', p_user_pool_pct::text, now())
  ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now();
  INSERT INTO public.app_settings (key, value, updated_at)
  VALUES ('revenue_share_admin_pct', p_admin_revenue_pct::text, now())
  ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now();
  RETURN jsonb_build_object('success', true, 'user_pool_pct', p_user_pool_pct, 'admin_revenue_pct', p_admin_revenue_pct);
END;
$$;
REVOKE ALL ON FUNCTION public.admin_set_revenue_share(numeric, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_revenue_share(numeric, numeric) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_record_confirmed_campaign_funding(
  p_funding_source text,
  p_campaign_reference text,
  p_external_reference text,
  p_funded_by uuid,
  p_gross_amount_naira numeric
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin_id uuid := auth.uid();
  v_user_pct numeric;
  v_admin_pct numeric;
  v_user_amount numeric(14,2);
  v_admin_amount numeric(14,2);
  v_allocation public.campaign_financial_allocations%ROWTYPE;
  v_created boolean := false;
BEGIN
  IF v_admin_id IS NULL OR NOT public.has_role(v_admin_id, 'admin'::public.app_role) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Admin role required.');
  END IF;
  IF p_funding_source IS NULL OR length(trim(p_funding_source)) NOT BETWEEN 1 AND 40
     OR p_campaign_reference IS NULL OR length(trim(p_campaign_reference)) NOT BETWEEN 1 AND 200
     OR p_external_reference IS NULL OR length(trim(p_external_reference)) NOT BETWEEN 1 AND 200
     OR p_funded_by IS NULL OR p_gross_amount_naira IS NULL OR p_gross_amount_naira <= 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'Funding source, campaign reference, external reference, advertiser and positive amount are required.');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE user_id = p_funded_by) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Advertiser profile not found.');
  END IF;

  SELECT value::numeric INTO v_user_pct FROM public.app_settings WHERE key = 'revenue_share_user_pool_pct';
  SELECT value::numeric INTO v_admin_pct FROM public.app_settings WHERE key = 'revenue_share_admin_pct';
  IF v_user_pct IS NULL OR v_admin_pct IS NULL OR round(v_user_pct + v_admin_pct, 2) <> 100 THEN
    RETURN jsonb_build_object('success', false, 'error', 'Revenue-sharing settings are missing or invalid.');
  END IF;
  v_user_amount := round(p_gross_amount_naira * v_user_pct / 100, 2);
  v_admin_amount := round(p_gross_amount_naira - v_user_amount, 2);

  INSERT INTO public.campaign_financial_allocations (
    funding_source, campaign_reference, external_reference, funded_by,
    gross_amount_naira, user_pool_amount_naira, admin_revenue_amount_naira,
    user_pool_percentage, admin_revenue_percentage, created_by
  ) VALUES (
    trim(p_funding_source), trim(p_campaign_reference), trim(p_external_reference), p_funded_by,
    round(p_gross_amount_naira, 2), v_user_amount, v_admin_amount,
    v_user_pct, v_admin_pct, v_admin_id
  )
  ON CONFLICT (funding_source, external_reference) DO NOTHING
  RETURNING * INTO v_allocation;
  v_created := FOUND;

  IF NOT v_created THEN
    SELECT * INTO v_allocation
    FROM public.campaign_financial_allocations
    WHERE funding_source = trim(p_funding_source)
      AND external_reference = trim(p_external_reference)
    FOR UPDATE;
    IF v_allocation.campaign_reference IS DISTINCT FROM trim(p_campaign_reference)
       OR v_allocation.funded_by IS DISTINCT FROM p_funded_by
       OR v_allocation.gross_amount_naira IS DISTINCT FROM round(p_gross_amount_naira, 2) THEN
      RETURN jsonb_build_object('success', false, 'error', 'External reference already belongs to a different funding record.');
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'allocation_id', v_allocation.id,
    'idempotent_replay', NOT v_created,
    'gross_amount_naira', v_allocation.gross_amount_naira,
    'user_pool_amount_naira', v_allocation.user_pool_amount_naira,
    'admin_revenue_amount_naira', v_allocation.admin_revenue_amount_naira,
    'user_pool_percentage', v_allocation.user_pool_percentage,
    'admin_revenue_percentage', v_allocation.admin_revenue_percentage
  );
END;
$$;
REVOKE ALL ON FUNCTION public.admin_record_confirmed_campaign_funding(text, text, text, uuid, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_record_confirmed_campaign_funding(text, text, text, uuid, numeric) TO authenticated;

CREATE OR REPLACE FUNCTION public.validate_task_financial_allocation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_funded_by uuid;
BEGIN
  IF NEW.financial_allocation_id IS NULL THEN
    RETURN NEW;
  END IF;
  IF NOT COALESCE(NEW.funded, false) OR NEW.creator_id IS NULL THEN
    RAISE EXCEPTION 'Only funded tasks owned by the advertiser can use a campaign reward allocation.';
  END IF;
  SELECT funded_by INTO v_funded_by
  FROM public.campaign_financial_allocations
  WHERE id = NEW.financial_allocation_id;
  IF v_funded_by IS NULL OR v_funded_by <> NEW.creator_id THEN
    RAISE EXCEPTION 'The task owner must match the advertiser who funded this allocation.';
  END IF;
  IF TG_OP = 'UPDATE'
     AND OLD.financial_allocation_id IS DISTINCT FROM NEW.financial_allocation_id
     AND EXISTS (SELECT 1 FROM public.campaign_reward_ledger WHERE task_id = OLD.id) THEN
    RAISE EXCEPTION 'A campaign allocation cannot be changed after task rewards are recorded.';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS validate_task_financial_allocation_trigger ON public.tasks;
CREATE TRIGGER validate_task_financial_allocation_trigger
BEFORE INSERT OR UPDATE OF financial_allocation_id, funded, creator_id ON public.tasks
FOR EACH ROW EXECUTE FUNCTION public.validate_task_financial_allocation();

CREATE OR REPLACE FUNCTION public.award_campaign_task_reward(p_task_id uuid, p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_task public.tasks%ROWTYPE;
  v_allocation public.campaign_financial_allocations%ROWTYPE;
  v_rate_setting text;
  v_rate numeric(12,4);
  v_reward_value numeric(14,2);
  v_spent numeric(14,2);
  v_existing_id uuid;
BEGIN
  SELECT * INTO v_task FROM public.tasks WHERE id = p_task_id FOR UPDATE;
  IF NOT FOUND OR v_task.financial_allocation_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Funded task allocation not found.');
  END IF;
  IF p_user_id IS NULL OR p_user_id = v_task.creator_id
     OR COALESCE(v_task.reward_credits, 0) <= 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'A valid task reward recipient and amount are required.');
  END IF;
  SELECT * INTO v_allocation
  FROM public.campaign_financial_allocations
  WHERE id = v_task.financial_allocation_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Campaign reward allocation not found.');
  END IF;

  SELECT id INTO v_existing_id
  FROM public.campaign_reward_ledger
  WHERE task_id = p_task_id AND user_id = p_user_id AND status = 'approved'
  LIMIT 1;
  IF v_existing_id IS NOT NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'This user has already received the reward for this task.');
  END IF;

  SELECT value INTO v_rate_setting FROM public.app_settings WHERE key = 'credit_exchange_rate';
  IF v_rate_setting IS NULL OR v_rate_setting !~ '^[0-9]+(\.[0-9]+)?$' THEN
    RETURN jsonb_build_object('success', false, 'error', 'The GGG-to-naira reference rate is not configured correctly.');
  END IF;
  v_rate := v_rate_setting::numeric;
  IF v_rate <= 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'The GGG-to-naira reference rate must be positive.');
  END IF;
  v_reward_value := round(v_task.reward_credits * v_rate, 2);
  SELECT COALESCE(sum(naira_value), 0)::numeric(14,2) INTO v_spent
  FROM public.campaign_reward_ledger
  WHERE allocation_id = v_allocation.id AND status = 'approved';
  IF v_spent + v_reward_value > v_allocation.user_pool_amount_naira THEN
    RETURN jsonb_build_object('success', false, 'error', 'The campaign user reward pool does not have enough remaining value.');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE user_id = p_user_id) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Reward recipient profile not found.');
  END IF;

  INSERT INTO public.campaign_reward_ledger (
    allocation_id, task_id, user_id, credits, naira_per_credit,
    naira_value, status, idempotency_key, approved_at
  ) VALUES (
    v_allocation.id, p_task_id, p_user_id, v_task.reward_credits, v_rate,
    v_reward_value, 'approved', 'task:' || p_task_id::text || ':user:' || p_user_id::text, now()
  );
  UPDATE public.profiles SET credits = credits + v_task.reward_credits WHERE user_id = p_user_id;
  RETURN jsonb_build_object('success', true, 'credits_awarded', v_task.reward_credits, 'naira_reference_value', v_reward_value);
END;
$$;
REVOKE ALL ON FUNCTION public.award_campaign_task_reward(uuid, uuid) FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.admin_reverse_campaign_reward(p_reward_id uuid, p_reason text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin_id uuid := auth.uid();
  v_reward public.campaign_reward_ledger%ROWTYPE;
  v_balance integer;
BEGIN
  IF v_admin_id IS NULL OR NOT public.has_role(v_admin_id, 'admin'::public.app_role) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Admin role required.');
  END IF;
  SELECT * INTO v_reward FROM public.campaign_reward_ledger WHERE id = p_reward_id FOR UPDATE;
  IF NOT FOUND OR v_reward.status <> 'approved' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Only an approved reward can be reversed.');
  END IF;
  IF length(trim(COALESCE(p_reason, ''))) < 3 THEN
    RETURN jsonb_build_object('success', false, 'error', 'A reversal reason is required.');
  END IF;
  SELECT credits INTO v_balance FROM public.profiles WHERE user_id = v_reward.user_id FOR UPDATE;
  IF v_balance IS NULL OR v_balance < v_reward.credits THEN
    RETURN jsonb_build_object('success', false, 'error', 'The reward cannot be reversed because the user no longer has enough credits.');
  END IF;
  UPDATE public.profiles SET credits = credits - v_reward.credits WHERE user_id = v_reward.user_id;
  UPDATE public.campaign_reward_ledger
  SET status = 'reversed', reversed_at = now(), reversed_by = v_admin_id, reversal_reason = trim(p_reason)
  WHERE id = p_reward_id AND status = 'approved';
  RETURN jsonb_build_object('success', true, 'reversed_credits', v_reward.credits);
END;
$$;
REVOKE ALL ON FUNCTION public.admin_reverse_campaign_reward(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_reverse_campaign_reward(uuid, text) TO authenticated;

-- ---------------------------------------------------------------------------
-- 3. Fix Decimal credit_exchange_rate Parsing & Withdrawal Processing Hardening
-- ---------------------------------------------------------------------------
-- Note: User withdrawal submissions remain open 7 days a week (Sun-Sat).
-- Friday & Saturday apply to payout processing schedule only.

CREATE OR REPLACE FUNCTION public.refund_syndicate_withdrawal(
  p_request_id uuid,
  p_reason text DEFAULT 'Transfer failed'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_req record;
  v_refund_credits integer;
  v_exchange_rate numeric := 0.48;
  v_rate_setting text;
BEGIN
  SELECT * INTO v_req
  FROM public.withdrawal_requests
  WHERE id = p_request_id
  FOR UPDATE;

  IF v_req.id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Withdrawal request not found');
  END IF;

  IF v_req.status IN ('completed', 'failed', 'rejected', 'cancelled') THEN
    RETURN jsonb_build_object(
      'success', true,
      'message', 'Withdrawal is already in terminal state: ' || v_req.status,
      'status', v_req.status
    );
  END IF;

  IF v_req.credits_held IS NOT NULL AND v_req.credits_held > 0 THEN
    v_refund_credits := v_req.credits_held;
  ELSE
    SELECT value INTO v_rate_setting FROM public.app_settings WHERE key = 'credit_exchange_rate';
    IF v_rate_setting IS NOT NULL AND v_rate_setting ~ '^[0-9]+(\.[0-9]+)?$' THEN
      IF v_rate_setting::numeric > 0 THEN
        v_exchange_rate := v_rate_setting::numeric;
      END IF;
    END IF;
    v_refund_credits := ceil(v_req.amount / v_exchange_rate);
  END IF;

  UPDATE public.profiles
  SET credits = credits + v_refund_credits
  WHERE user_id = v_req.user_id;

  UPDATE public.withdrawal_requests
  SET
    status = 'failed',
    failure_reason = p_reason,
    processed_at = now(),
    updated_at = now()
  WHERE id = p_request_id;

  BEGIN
    INSERT INTO public.audit_logs (actor_id, action, target_type, target_id, details)
    VALUES (
      v_req.user_id,
      'WITHDRAWAL_REFUNDED',
      'withdrawal_request',
      p_request_id,
      jsonb_build_object(
        'amount', v_req.amount,
        'credits_restored', v_refund_credits,
        'reason', p_reason,
        'paystack_reference', v_req.paystack_reference
      )
    );
  EXCEPTION WHEN OTHERS THEN NULL;
  END;

  INSERT INTO public.notifications (user_id, title, message, type)
  VALUES (
    v_req.user_id,
    '⚠️ Withdrawal Refunded',
    'Your withdrawal of ₦' || v_req.amount || ' could not be completed (' || COALESCE(p_reason, 'Failed') || '). ' || v_refund_credits || ' GGG credits have been restored to your balance.',
    'warning'
  );

  RETURN jsonb_build_object(
    'success', true,
    'refunded_credits', v_refund_credits,
    'amount', v_req.amount
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.request_syndicate_withdrawal(
  p_amount numeric,
  p_bank_name text,
  p_account_number text,
  p_account_name text,
  p_pin_hash text DEFAULT NULL,
  p_bank_code text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_user_credits integer;
  v_login_bonus integer;
  v_exchange_rate numeric := 0.48;
  v_min_withdraw numeric := 500;
  v_cooldown_hours integer := 24;
  v_credits_needed integer;
  v_stored_pin text;
  v_last_withdrawal timestamptz;
  v_request_id uuid;
  v_rate_setting text;
  v_min_setting text;
  v_cooldown_setting text;
  v_auto_payout_setting text;
  v_max_auto_setting text;
  v_auto_payout_enabled boolean := false;
  v_max_auto_amount numeric := 50000;
  v_initial_status text := 'pending_admin';
  v_payout_mode text := 'manual';
  v_profile_bank_code text;
  v_recipient_code text;
BEGIN
  IF v_user_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Unauthorized');
  END IF;

  SELECT value INTO v_rate_setting FROM public.app_settings WHERE key = 'credit_exchange_rate';
  IF v_rate_setting IS NOT NULL AND v_rate_setting ~ '^[0-9]+(\.[0-9]+)?$' THEN
    IF v_rate_setting::numeric > 0 THEN
      v_exchange_rate := v_rate_setting::numeric;
    END IF;
  END IF;

  SELECT value INTO v_min_setting FROM public.app_settings WHERE key = 'syndicate_min_withdraw_amount';
  IF v_min_setting IS NOT NULL AND v_min_setting ~ '^[0-9]+(\.[0-9]+)?$' THEN
    v_min_withdraw := v_min_setting::numeric;
  END IF;

  SELECT value INTO v_cooldown_setting FROM public.app_settings WHERE key = 'syndicate_withdraw_cooldown_hours';
  IF v_cooldown_setting IS NOT NULL AND v_cooldown_setting ~ '^\d+$' THEN
    v_cooldown_hours := v_cooldown_setting::integer;
  END IF;

  SELECT value INTO v_auto_payout_setting FROM public.app_settings WHERE key = 'auto_payout_enabled';
  IF v_auto_payout_setting IS NOT NULL AND LOWER(v_auto_payout_setting) IN ('true', '1', 'on') THEN
    v_auto_payout_enabled := true;
  END IF;

  SELECT value INTO v_max_auto_setting FROM public.app_settings WHERE key = 'max_auto_payout_amount';
  IF v_max_auto_setting IS NOT NULL AND v_max_auto_setting ~ '^[0-9]+(\.[0-9]+)?$' THEN
    v_max_auto_amount := v_max_auto_setting::numeric;
  END IF;

  IF p_amount IS NULL OR p_amount < v_min_withdraw THEN
    RETURN jsonb_build_object('success', false, 'error', 'Minimum withdrawal amount is ₦' || v_min_withdraw);
  END IF;

  SELECT withdraw_pin_hash, bank_code, paystack_recipient_code
  INTO v_stored_pin, v_profile_bank_code, v_recipient_code
  FROM public.syndicate_profiles
  WHERE user_id = v_user_id;

  IF v_stored_pin IS NOT NULL AND v_stored_pin <> '' THEN
    IF p_pin_hash IS NULL OR p_pin_hash <> v_stored_pin THEN
      RETURN jsonb_build_object('success', false, 'error', 'Incorrect withdrawal PIN');
    END IF;
  END IF;

  SELECT created_at INTO v_last_withdrawal
  FROM public.withdrawal_requests
  WHERE user_id = v_user_id
    AND status NOT IN ('rejected', 'cancelled', 'failed')
  ORDER BY created_at DESC
  LIMIT 1;

  IF v_last_withdrawal IS NOT NULL AND (now() - v_last_withdrawal) < (v_cooldown_hours || ' hours')::interval THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'Withdrawal cooldown active. You can submit one withdrawal request every ' || v_cooldown_hours || ' hours.'
    );
  END IF;

  v_credits_needed := ceil(p_amount / v_exchange_rate);

  SELECT credits, COALESCE(login_bonus_credits, 0)
  INTO v_user_credits, v_login_bonus
  FROM public.profiles
  WHERE user_id = v_user_id
  FOR UPDATE;

  IF (v_user_credits - v_login_bonus) < v_credits_needed THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'Insufficient eligible credits. You need ' || v_credits_needed || ' credits (₦' || p_amount || '). Login bonus credits cannot be withdrawn.'
    );
  END IF;

  UPDATE public.profiles
  SET credits = credits - v_credits_needed
  WHERE user_id = v_user_id;

  IF v_auto_payout_enabled AND p_amount <= v_max_auto_amount THEN
    v_initial_status := 'pending_automatic';
    v_payout_mode := 'automatic';
  ELSE
    v_initial_status := 'pending_admin';
    v_payout_mode := 'manual';
  END IF;

  INSERT INTO public.withdrawal_requests (
    user_id,
    amount,
    bank_name,
    account_number,
    account_name,
    status,
    payout_mode,
    credits_held,
    paystack_recipient_code
  )
  VALUES (
    v_user_id,
    p_amount,
    p_bank_name,
    p_account_number,
    p_account_name,
    v_initial_status,
    v_payout_mode,
    v_credits_needed,
    v_recipient_code
  )
  RETURNING id INTO v_request_id;

  BEGIN
    INSERT INTO public.audit_logs (actor_id, action, target_type, target_id, details)
    VALUES (
      v_user_id,
      'WITHDRAWAL_REQUESTED',
      'withdrawal_request',
      v_request_id,
      jsonb_build_object(
        'amount', p_amount,
        'credits_held', v_credits_needed,
        'payout_mode', v_payout_mode,
        'status', v_initial_status,
        'auto_payout_enabled', v_auto_payout_enabled
      )
    );
  EXCEPTION WHEN OTHERS THEN NULL;
  END;

  INSERT INTO public.notifications (user_id, title, message, type)
  VALUES (
    v_user_id,
    '⏳ Withdrawal Submitted',
    CASE
      WHEN v_payout_mode = 'automatic' THEN
        'Your withdrawal of ₦' || p_amount || ' (' || v_credits_needed || ' credits) has been submitted for payout processing (Friday & Saturday schedule).'
      ELSE
        'Your withdrawal request for ₦' || p_amount || ' (' || v_credits_needed || ' credits) has been submitted for admin review and Friday & Saturday payout processing.'
    END,
    'info'
  );

  RETURN jsonb_build_object(
    'success', true,
    'request_id', v_request_id,
    'amount', p_amount,
    'credits_held', v_credits_needed,
    'status', v_initial_status,
    'payout_mode', v_payout_mode,
    'auto_payout_enabled', v_auto_payout_enabled,
    'new_credits', v_user_credits - v_credits_needed
  );
END;
$$;

DROP FUNCTION IF EXISTS public.admin_process_withdrawal(uuid, boolean, text);
CREATE OR REPLACE FUNCTION public.admin_process_withdrawal(
  p_request_id uuid,
  p_approve boolean,
  p_rejection_reason text DEFAULT NULL,
  p_payment_reference text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin_id uuid := auth.uid();
  v_req record;
  v_refund_res jsonb;
  v_clean_ref text := NULLIF(trim(COALESCE(p_payment_reference, '')), '');
BEGIN
  IF v_admin_id IS NULL OR NOT public.has_role(v_admin_id, 'admin'::public.app_role) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Unauthorized. Admin role required.');
  END IF;

  SELECT * INTO v_req
  FROM public.withdrawal_requests
  WHERE id = p_request_id
  FOR UPDATE;

  IF v_req.id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Withdrawal request not found');
  END IF;

  IF v_req.status IN ('completed', 'rejected', 'failed', 'cancelled') THEN
    RETURN jsonb_build_object('success', false, 'error', 'Withdrawal has already reached terminal status: ' || v_req.status);
  END IF;

  IF p_approve THEN
    UPDATE public.withdrawal_requests
    SET
      status = 'completed',
      processed_at = now(),
      updated_at = now(),
      payout_mode = COALESCE(payout_mode, 'manual'),
      paystack_reference = COALESCE(v_clean_ref, paystack_reference)
    WHERE id = p_request_id;

    BEGIN
      INSERT INTO public.audit_logs (actor_id, action, target_type, target_id, details)
      VALUES (
        v_admin_id,
        'WITHDRAWAL_APPROVED_MANUAL',
        'withdrawal_request',
        p_request_id,
        jsonb_build_object('amount', v_req.amount, 'user_id', v_req.user_id, 'payment_reference', v_clean_ref)
      );
    EXCEPTION WHEN OTHERS THEN NULL;
    END;

    INSERT INTO public.notifications (user_id, title, message, type)
    VALUES (
      v_req.user_id,
      '✅ Withdrawal Paid',
      'Your withdrawal of ₦' || v_req.amount || ' has been paid by admin.' || CASE WHEN v_clean_ref IS NOT NULL THEN ' Ref: ' || v_clean_ref ELSE '' END,
      'success'
    );

    RETURN jsonb_build_object(
      'success', true,
      'status', 'completed',
      'request_id', p_request_id,
      'payment_reference', v_clean_ref
    );
  ELSE
    v_refund_res := public.refund_syndicate_withdrawal(
      p_request_id,
      COALESCE(NULLIF(trim(COALESCE(p_rejection_reason, '')), ''), 'Rejected by Administrator')
    );

    UPDATE public.withdrawal_requests
    SET status = 'rejected'
    WHERE id = p_request_id;

    BEGIN
      INSERT INTO public.audit_logs (actor_id, action, target_type, target_id, details)
      VALUES (
        v_admin_id,
        'WITHDRAWAL_REJECTED_ADMIN',
        'withdrawal_request',
        p_request_id,
        jsonb_build_object(
          'amount', v_req.amount,
          'user_id', v_req.user_id,
          'reason', p_rejection_reason
        )
      );
    EXCEPTION WHEN OTHERS THEN NULL;
    END;

    RETURN jsonb_build_object(
      'success', true,
      'status', 'rejected',
      'request_id', p_request_id,
      'refund_details', v_refund_res
    );
  END IF;
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_process_withdrawal(uuid, boolean, text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.create_syndicate_task(
  p_title text,
  p_description text,
  p_share_link text,
  p_flyer_url text,
  p_placements text[],
  p_target_state text,
  p_max_syndicates integer,
  p_approval_mode text DEFAULT 'manual',
  p_campaign_date date DEFAULT CURRENT_DATE
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_total_cost numeric := 0;
  v_cost_per_syndicate numeric := 0;
  v_payout_amount numeric := 0;
  v_exchange_rate numeric := 0.48;
  v_payout_pct integer := 70;
  v_credits_needed integer;
  v_user_credits integer;
  v_login_bonus integer;
  v_placement_key text;
  v_item_price numeric;
  v_task_id uuid;
  v_rate_setting text;
  v_pct_setting text;
  v_effective_date date := COALESCE(p_campaign_date, CURRENT_DATE);
BEGIN
  IF v_user_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Unauthorized');
  END IF;

  IF p_title IS NULL OR trim(p_title) = '' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Task title is required');
  END IF;

  IF p_placements IS NULL OR array_length(p_placements, 1) = 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'At least one placement platform is required');
  END IF;

  IF p_max_syndicates <= 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'Max syndicates must be at least 1');
  END IF;

  FOREACH v_placement_key IN ARRAY p_placements LOOP
    SELECT price_per_task INTO v_item_price
    FROM public.platform_pricing
    WHERE platform_key = v_placement_key;

    v_cost_per_syndicate := v_cost_per_syndicate + COALESCE(v_item_price, 50);
  END LOOP;

  IF v_cost_per_syndicate <= 0 THEN
    v_cost_per_syndicate := 50;
  END IF;

  v_total_cost := v_cost_per_syndicate * p_max_syndicates;

  SELECT value INTO v_rate_setting FROM public.app_settings WHERE key = 'credit_exchange_rate';
  IF v_rate_setting IS NOT NULL AND v_rate_setting ~ '^[0-9]+(\.[0-9]+)?$' THEN
    IF v_rate_setting::numeric > 0 THEN
      v_exchange_rate := v_rate_setting::numeric;
    END IF;
  END IF;

  SELECT value INTO v_pct_setting FROM public.app_settings WHERE key = 'syndicate_payout_percentage';
  IF v_pct_setting IS NOT NULL AND v_pct_setting ~ '^\d+$' THEN
    v_payout_pct := v_pct_setting::integer;
  END IF;

  v_payout_amount := v_cost_per_syndicate * (v_payout_pct::numeric / 100.0);
  v_credits_needed := ceil(v_total_cost / v_exchange_rate);

  SELECT credits, COALESCE(login_bonus_credits, 0)
  INTO v_user_credits, v_login_bonus
  FROM public.profiles
  WHERE user_id = v_user_id
  FOR UPDATE;

  IF (v_user_credits - v_login_bonus) < v_credits_needed THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'Insufficient eligible credits. Need ' || v_credits_needed || ' credits (₦' || v_total_cost || ').'
    );
  END IF;

  UPDATE public.profiles
  SET credits = credits - v_credits_needed
  WHERE user_id = v_user_id;

  INSERT INTO public.syndicate_tasks (
    business_user_id,
    title,
    description,
    share_link,
    flyer_url,
    placements,
    target_state,
    max_syndicates,
    cost_per_syndicate,
    total_cost,
    payout_amount,
    approval_mode,
    status,
    campaign_date
  )
  VALUES (
    v_user_id,
    trim(p_title),
    trim(p_description),
    p_share_link,
    p_flyer_url,
    p_placements,
    p_target_state,
    p_max_syndicates,
    v_cost_per_syndicate,
    v_total_cost,
    v_payout_amount,
    COALESCE(p_approval_mode, 'manual'),
    'active',
    v_effective_date
  )
  RETURNING id INTO v_task_id;

  RETURN jsonb_build_object(
    'success', true,
    'task_id', v_task_id,
    'credits_debited', v_credits_needed,
    'total_cost', v_total_cost,
    'campaign_date', v_effective_date
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.create_syndicate_task(text,text,text,text,text[],text,integer,text,date) TO authenticated;

CREATE OR REPLACE FUNCTION public.review_syndicate_assignment(
  p_assignment_id uuid,
  p_approve boolean,
  p_rejection_reason text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_id uuid := auth.uid();
  v_assignment record;
  v_task record;
  v_exchange_rate numeric := 0.48;
  v_rate_setting text;
  v_payout_credits integer;
  v_payout_naira numeric;
BEGIN
  IF v_caller_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Unauthorized');
  END IF;

  SELECT * INTO v_assignment
  FROM public.syndicate_task_assignments
  WHERE id = p_assignment_id
  FOR UPDATE;

  IF v_assignment.id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Assignment not found');
  END IF;

  SELECT * INTO v_task
  FROM public.syndicate_tasks
  WHERE id = v_assignment.task_id;

  IF v_task.id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Task not found');
  END IF;

  IF v_task.business_user_id <> v_caller_id AND NOT public.has_role(v_caller_id, 'admin'::app_role) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Unauthorized. Only task owner or admin can review.');
  END IF;

  IF v_assignment.status = 'approved' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Assignment is already approved');
  END IF;

  IF p_approve THEN
    SELECT value INTO v_rate_setting FROM public.app_settings WHERE key = 'credit_exchange_rate';
    IF v_rate_setting IS NOT NULL AND v_rate_setting ~ '^[0-9]+(\.[0-9]+)?$' THEN
      IF v_rate_setting::numeric > 0 THEN
        v_exchange_rate := v_rate_setting::numeric;
      END IF;
    END IF;

    v_payout_naira := COALESCE(v_task.payout_amount, v_task.cost_per_syndicate * 0.7);
    v_payout_credits := floor(v_payout_naira / v_exchange_rate);
    IF v_payout_credits < 1 THEN
      v_payout_credits := 1;
    END IF;

    UPDATE public.syndicate_task_assignments
    SET status = 'approved',
        reviewed_at = now()
    WHERE id = p_assignment_id;

    UPDATE public.profiles
    SET credits = credits + v_payout_credits
    WHERE user_id = v_assignment.syndicate_user_id;

    UPDATE public.syndicate_profiles
    SET tasks_completed = tasks_completed + 1,
        ranking_score = ranking_score + 5
    WHERE user_id = v_assignment.syndicate_user_id;

    INSERT INTO public.notifications (user_id, title, message, type)
    VALUES (
      v_assignment.syndicate_user_id,
      '🎉 Task Approved & Credits Paid!',
      'Your task submission was approved! You earned ' || v_payout_credits || ' GGG credits.',
      'credit'
    );

    RETURN jsonb_build_object(
      'success', true,
      'payout_credits', v_payout_credits,
      'payout_naira', v_payout_naira
    );
  ELSE
    UPDATE public.syndicate_task_assignments
    SET status = 'rejected',
        reviewed_at = now()
    WHERE id = p_assignment_id;

    INSERT INTO public.notifications (user_id, title, message, type)
    VALUES (
      v_assignment.syndicate_user_id,
      '❌ Task Submission Rejected',
      'Your submission for "' || v_task.title || '" was rejected: ' || COALESCE(p_rejection_reason, 'Proof does not meet requirements'),
      'warning'
    );

    RETURN jsonb_build_object('success', true);
  END IF;
END;
$$;

GRANT EXECUTE ON FUNCTION public.review_syndicate_assignment(uuid,boolean,text) TO authenticated;
