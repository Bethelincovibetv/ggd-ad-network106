INSERT INTO public.app_settings (key, value)
VALUES
  ('revenue_share_user_pool_pct', '80'),
  ('revenue_share_admin_pct', '20')
ON CONFLICT (key) DO NOTHING;

CREATE TABLE public.campaign_financial_allocations (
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
CREATE POLICY "Admins can view campaign financial allocations"
  ON public.campaign_financial_allocations
  FOR SELECT TO authenticated
  USING ((select public.has_role((select auth.uid()), 'admin'::public.app_role)));

CREATE TABLE public.campaign_reward_ledger (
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
CREATE POLICY "Users and admins can view campaign reward ledger"
  ON public.campaign_reward_ledger
  FOR SELECT TO authenticated
  USING (
    user_id = (select auth.uid())
    OR (select public.has_role((select auth.uid()), 'admin'::public.app_role))
  );
CREATE INDEX campaign_financial_allocations_campaign_idx
  ON public.campaign_financial_allocations (funding_source, campaign_reference, created_at DESC);
CREATE INDEX campaign_reward_ledger_user_created_idx
  ON public.campaign_reward_ledger (user_id, created_at DESC);
CREATE INDEX campaign_reward_ledger_allocation_status_idx
  ON public.campaign_reward_ledger (allocation_id, status);
CREATE UNIQUE INDEX campaign_reward_ledger_one_approved_per_task_user_idx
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
     OR v_user_setting !~ '^([0-9]+)(\\.[0-9]{1,2})?$'
     OR v_admin_setting !~ '^([0-9]+)(\\.[0-9]{1,2})?$' THEN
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
CREATE CONSTRAINT TRIGGER validate_revenue_share_settings_trigger
AFTER INSERT OR UPDATE OR DELETE ON public.app_settings
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION public.validate_revenue_share_settings();
DO $$
DECLARE
  v_user_pct numeric;
  v_admin_pct numeric;
BEGIN
  SELECT value::numeric INTO v_user_pct FROM public.app_settings WHERE key = 'revenue_share_user_pool_pct';
  SELECT value::numeric INTO v_admin_pct FROM public.app_settings WHERE key = 'revenue_share_admin_pct';
  IF v_user_pct IS NULL OR v_admin_pct IS NULL OR round(v_user_pct + v_admin_pct, 2) <> 100 THEN
    RAISE EXCEPTION 'Revenue-sharing settings must exist and total 100.';
  END IF;
END;
$$;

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
REVOKE ALL ON FUNCTION public.validate_task_financial_allocation() FROM PUBLIC, anon, authenticated, service_role;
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
  IF v_rate_setting IS NULL OR v_rate_setting !~ '^[0-9]+(\\.[0-9]+)?$' THEN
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

CREATE OR REPLACE FUNCTION public.sync_campaign_proof_reward_ledger()
RETURNS trigger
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
  v_profile_credits integer;
  v_ledger_id uuid;
BEGIN
  SELECT * INTO v_task FROM public.tasks WHERE id = NEW.task_id;
  IF NOT FOUND OR v_task.financial_allocation_id IS NULL THEN
    RETURN NEW;
  END IF;
  IF COALESCE(v_task.reward_credits, 0) <= 0 THEN
    RAISE EXCEPTION 'Funded task reward credits must be greater than zero.';
  END IF;

  IF TG_OP = 'INSERT' THEN
    SELECT value INTO v_rate_setting FROM public.app_settings WHERE key = 'credit_exchange_rate';
    IF v_rate_setting IS NULL OR v_rate_setting !~ '^[0-9]+(\\.[0-9]+)?$' THEN
      RAISE EXCEPTION 'The GGG-to-naira reference rate is not configured correctly.';
    END IF;
    v_rate := v_rate_setting::numeric;
    IF v_rate <= 0 THEN RAISE EXCEPTION 'The GGG-to-naira reference rate must be positive.'; END IF;
    INSERT INTO public.campaign_reward_ledger (
      allocation_id, task_id, proof_submission_id, user_id, credits,
      naira_per_credit, naira_value, status, idempotency_key
    ) VALUES (
      v_task.financial_allocation_id, NEW.task_id, NEW.id, NEW.user_id,
      v_task.reward_credits, v_rate, 0, 'pending', 'proof:' || NEW.id::text
    ) ON CONFLICT (idempotency_key) DO NOTHING;
    RETURN NEW;
  END IF;

  IF NEW.status IS NOT DISTINCT FROM OLD.status THEN
    RETURN NEW;
  END IF;
  IF NEW.status = 'rejected' THEN
    SELECT value INTO v_rate_setting FROM public.app_settings WHERE key = 'credit_exchange_rate';
    v_rate := CASE WHEN v_rate_setting ~ '^[0-9]+(\\.[0-9]+)?$' THEN v_rate_setting::numeric ELSE 0.48 END;
    INSERT INTO public.campaign_reward_ledger (
      allocation_id, task_id, proof_submission_id, user_id, credits,
      naira_per_credit, naira_value, status, idempotency_key
    ) VALUES (
      v_task.financial_allocation_id, NEW.task_id, NEW.id, NEW.user_id,
      v_task.reward_credits, v_rate, 0, 'rejected', 'proof:' || NEW.id::text
    ) ON CONFLICT (idempotency_key) DO NOTHING;
    UPDATE public.campaign_reward_ledger
    SET status = 'rejected'
    WHERE idempotency_key = 'proof:' || NEW.id::text AND status = 'pending';
    RETURN NEW;
  END IF;

  IF NEW.status = 'approved' AND OLD.status = 'pending' THEN
    SELECT * INTO v_allocation
    FROM public.campaign_financial_allocations
    WHERE id = v_task.financial_allocation_id
    FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Campaign reward allocation not found.'; END IF;
    SELECT value INTO v_rate_setting FROM public.app_settings WHERE key = 'credit_exchange_rate';
    IF v_rate_setting IS NULL OR v_rate_setting !~ '^[0-9]+(\\.[0-9]+)?$' THEN
      RAISE EXCEPTION 'The GGG-to-naira reference rate is not configured correctly.';
    END IF;
    v_rate := v_rate_setting::numeric;
    IF v_rate <= 0 THEN RAISE EXCEPTION 'The GGG-to-naira reference rate must be positive.'; END IF;
    v_reward_value := round(v_task.reward_credits * v_rate, 2);

    INSERT INTO public.campaign_reward_ledger (
      allocation_id, task_id, proof_submission_id, user_id, credits,
      naira_per_credit, naira_value, status, idempotency_key
    ) VALUES (
      v_allocation.id, NEW.task_id, NEW.id, NEW.user_id,
      v_task.reward_credits, v_rate, 0, 'pending', 'proof:' || NEW.id::text
    ) ON CONFLICT (idempotency_key) DO NOTHING;
    SELECT id INTO v_ledger_id FROM public.campaign_reward_ledger
    WHERE idempotency_key = 'proof:' || NEW.id::text FOR UPDATE;
    IF v_ledger_id IS NULL THEN RAISE EXCEPTION 'Reward audit record could not be created.'; END IF;
    IF EXISTS (
      SELECT 1 FROM public.campaign_reward_ledger
      WHERE task_id = NEW.task_id AND user_id = NEW.user_id AND status = 'approved'
    ) THEN
      RAISE EXCEPTION 'This user has already received the reward for this task.';
    END IF;
    SELECT COALESCE(sum(naira_value), 0)::numeric(14,2) INTO v_spent
    FROM public.campaign_reward_ledger
    WHERE allocation_id = v_allocation.id AND status = 'approved';
    IF v_spent + v_reward_value > v_allocation.user_pool_amount_naira THEN
      RAISE EXCEPTION 'The campaign user reward pool does not have enough remaining value.';
    END IF;
    UPDATE public.profiles
    SET credits = credits + v_task.reward_credits
    WHERE user_id = NEW.user_id
    RETURNING credits INTO v_profile_credits;
    IF v_profile_credits IS NULL THEN RAISE EXCEPTION 'Reward recipient profile not found.'; END IF;
    UPDATE public.campaign_reward_ledger
    SET status = 'approved', naira_value = v_reward_value,
        naira_per_credit = v_rate, approved_at = now()
    WHERE id = v_ledger_id AND status = 'pending';
    IF NOT FOUND THEN RAISE EXCEPTION 'Reward audit record was already processed.'; END IF;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.sync_campaign_proof_reward_ledger() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER sync_campaign_proof_reward_ledger_trigger
AFTER INSERT OR UPDATE OF status ON public.task_proof_submissions
FOR EACH ROW EXECUTE FUNCTION public.sync_campaign_proof_reward_ledger();

CREATE OR REPLACE FUNCTION public.complete_credit_task(p_task_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_task public.tasks%ROWTYPE;
  v_award jsonb;
BEGIN
  IF v_user_id IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'Unauthorized'); END IF;
  SELECT * INTO v_task FROM public.tasks WHERE id = p_task_id FOR UPDATE;
  IF v_task.id IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'Task not found'); END IF;
  IF NOT (COALESCE(v_task.task_type,'') ILIKE 'youtube%' OR COALESCE(v_task.share_url,'') ILIKE '%youtube.com%' OR COALESCE(v_task.share_url,'') ILIKE '%youtu.be%') THEN
    RETURN jsonb_build_object('success', false, 'error', 'This task requires proof submission', 'requires_proof', true);
  END IF;
  IF NOT COALESCE(v_task.is_active, true) THEN RETURN jsonb_build_object('success', false, 'error', 'Task is no longer active'); END IF;
  IF v_task.creator_id = v_user_id THEN RETURN jsonb_build_object('success', false, 'error', 'Cannot complete your own task'); END IF;
  IF v_task.max_completions IS NOT NULL AND COALESCE(v_task.completions_count, 0) >= v_task.max_completions THEN
    RETURN jsonb_build_object('success', false, 'error', 'Task has reached maximum completion limit'); END IF;
  IF EXISTS (SELECT 1 FROM public.task_completions WHERE task_id = p_task_id AND user_id = v_user_id) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Task already completed by you'); END IF;

  IF v_task.financial_allocation_id IS NOT NULL THEN
    v_award := public.award_campaign_task_reward(p_task_id, v_user_id);
    IF NOT COALESCE((v_award->>'success')::boolean, false) THEN RETURN v_award; END IF;
  ELSE
    UPDATE public.profiles SET credits = credits + COALESCE(v_task.reward_credits, 5) WHERE user_id = v_user_id;
  END IF;
  INSERT INTO public.task_completions (task_id, user_id) VALUES (p_task_id, v_user_id);
  UPDATE public.tasks SET completions_count = COALESCE(completions_count,0)+1,
    is_active = CASE WHEN max_completions IS NOT NULL AND COALESCE(completions_count,0)+1 >= max_completions THEN false ELSE is_active END
  WHERE id = p_task_id;
  RETURN jsonb_build_object('success', true, 'credits_awarded', COALESCE(v_task.reward_credits, 5));
END;
$$;
GRANT EXECUTE ON FUNCTION public.complete_credit_task(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public._approve_task_proof(p_id uuid, p_reviewer uuid, p_auto boolean)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_sub record;
  v_task public.tasks%ROWTYPE;
  v_reward integer;
BEGIN
  SELECT * INTO v_sub FROM public.task_proof_submissions WHERE id = p_id FOR UPDATE;
  IF v_sub.id IS NULL OR v_sub.status <> 'pending' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Submission already processed');
  END IF;
  SELECT * INTO v_task FROM public.tasks WHERE id = v_sub.task_id FOR UPDATE;
  IF v_task.id IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'Task not found'); END IF;
  v_reward := COALESCE(v_task.reward_credits, 5);
  UPDATE public.task_proof_submissions SET status='approved', reviewed_by=p_reviewer, reviewed_at=now(), auto_approved=p_auto WHERE id=p_id;
  INSERT INTO public.task_completions (task_id, user_id) VALUES (v_sub.task_id, v_sub.user_id) ON CONFLICT DO NOTHING;
  UPDATE public.tasks SET completions_count = COALESCE(completions_count,0)+1,
    is_active = CASE WHEN max_completions IS NOT NULL AND COALESCE(completions_count,0)+1 >= max_completions THEN false ELSE is_active END
  WHERE id = v_sub.task_id;
  IF v_task.financial_allocation_id IS NULL THEN
    UPDATE public.profiles SET credits = credits + v_reward WHERE user_id = v_sub.user_id;
  END IF;
  INSERT INTO public.notifications (user_id, title, message, type)
  VALUES (v_sub.user_id, '🎉 Task Proof Approved', 'Your proof for "' || v_task.title || '" was approved' || CASE WHEN p_auto THEN ' automatically after 48 hours' ELSE '' END || '. +' || v_reward || ' credits added.', 'credit');
  RETURN jsonb_build_object('success', true, 'credits_awarded', v_reward);
END;
$$;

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

REVOKE ALL ON FUNCTION public.award_campaign_task_reward(uuid, uuid) FROM PUBLIC, anon, authenticated, service_role;
