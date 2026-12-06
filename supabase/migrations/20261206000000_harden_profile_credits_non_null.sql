-- =============================================================================
-- GGD AD NETWORK — HARDEN public.profiles.credits AGAINST NULL WRITES
-- =============================================================================
-- Prevents:
--   `null value in column "credits" of relation "profiles" violates not-null constraint`
-- 1. Guarantees DEFAULT 0 on public.profiles.credits and repairs any null rows.
-- 2. Installs a BEFORE INSERT OR UPDATE trigger that normalizes NULL on INSERT
--    to 0 and preserves OLD.credits if an UPDATE ever attempts to write NULL.
-- 3. Hardens credit-mutating RPCs & trigger functions with COALESCE guards so
--    NULL arithmetic or uninitialized variables can never propagate into credits.
-- =============================================================================

UPDATE public.profiles
SET credits = 0
WHERE credits IS NULL;

ALTER TABLE public.profiles
  ALTER COLUMN credits SET DEFAULT 0;

CREATE OR REPLACE FUNCTION public.ensure_profile_credits_non_null()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.credits := GREATEST(COALESCE(NEW.credits, 0), 0);
  ELSE
    IF NEW.credits IS NULL THEN
      NEW.credits := GREATEST(COALESCE(OLD.credits, 0), 0);
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.ensure_profile_credits_non_null() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS profiles_ensure_credits_non_null ON public.profiles;
CREATE TRIGGER profiles_ensure_credits_non_null
  BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.ensure_profile_credits_non_null();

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
  v_reward_credits integer;
BEGIN
  SELECT * INTO v_task FROM public.tasks WHERE id = p_task_id FOR UPDATE;
  IF NOT FOUND OR v_task.financial_allocation_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Funded task allocation not found.');
  END IF;
  v_reward_credits := COALESCE(v_task.reward_credits, 0);
  IF p_user_id IS NULL OR p_user_id = v_task.creator_id OR v_reward_credits <= 0 THEN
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
  v_reward_value := round(v_reward_credits * v_rate, 2);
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
    v_allocation.id, p_task_id, p_user_id, v_reward_credits, v_rate,
    v_reward_value, 'approved', 'task:' || p_task_id::text || ':user:' || p_user_id::text, now()
  );
  UPDATE public.profiles
  SET credits = COALESCE(credits, 0) + v_reward_credits
  WHERE user_id = p_user_id;
  RETURN jsonb_build_object('success', true, 'credits_awarded', v_reward_credits, 'naira_reference_value', v_reward_value);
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
  v_reward_credits integer;
BEGIN
  SELECT * INTO v_task FROM public.tasks WHERE id = NEW.task_id;
  IF NOT FOUND OR v_task.financial_allocation_id IS NULL THEN
    RETURN NEW;
  END IF;
  v_reward_credits := COALESCE(v_task.reward_credits, 0);
  IF v_reward_credits <= 0 THEN
    RAISE EXCEPTION 'Funded task reward credits must be greater than zero.';
  END IF;

  IF TG_OP = 'INSERT' THEN
    SELECT value INTO v_rate_setting FROM public.app_settings WHERE key = 'credit_exchange_rate';
    IF v_rate_setting IS NULL OR v_rate_setting !~ '^[0-9]+(\.[0-9]+)?$' THEN
      RAISE EXCEPTION 'The GGG-to-naira reference rate is not configured correctly.';
    END IF;
    v_rate := v_rate_setting::numeric;
    IF v_rate <= 0 THEN RAISE EXCEPTION 'The GGG-to-naira reference rate must be positive.'; END IF;
    INSERT INTO public.campaign_reward_ledger (
      allocation_id, task_id, proof_submission_id, user_id, credits,
      naira_per_credit, naira_value, status, idempotency_key
    ) VALUES (
      v_task.financial_allocation_id, NEW.task_id, NEW.id, NEW.user_id,
      v_reward_credits, v_rate, 0, 'pending', 'proof:' || NEW.id::text
    ) ON CONFLICT (idempotency_key) DO NOTHING;
    RETURN NEW;
  END IF;

  IF NEW.status IS NOT DISTINCT FROM OLD.status THEN
    RETURN NEW;
  END IF;
  IF NEW.status = 'rejected' THEN
    SELECT value INTO v_rate_setting FROM public.app_settings WHERE key = 'credit_exchange_rate';
    v_rate := CASE WHEN v_rate_setting ~ '^[0-9]+(\.[0-9]+)?$' THEN v_rate_setting::numeric ELSE 0.48 END;
    INSERT INTO public.campaign_reward_ledger (
      allocation_id, task_id, proof_submission_id, user_id, credits,
      naira_per_credit, naira_value, status, idempotency_key
    ) VALUES (
      v_task.financial_allocation_id, NEW.task_id, NEW.id, NEW.user_id,
      v_reward_credits, v_rate, 0, 'rejected', 'proof:' || NEW.id::text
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
    IF v_rate_setting IS NULL OR v_rate_setting !~ '^[0-9]+(\.[0-9]+)?$' THEN
      RAISE EXCEPTION 'The GGG-to-naira reference rate is not configured correctly.';
    END IF;
    v_rate := v_rate_setting::numeric;
    IF v_rate <= 0 THEN RAISE EXCEPTION 'The GGG-to-naira reference rate must be positive.'; END IF;
    v_reward_value := round(v_reward_credits * v_rate, 2);

    INSERT INTO public.campaign_reward_ledger (
      allocation_id, task_id, proof_submission_id, user_id, credits,
      naira_per_credit, naira_value, status, idempotency_key
    ) VALUES (
      v_allocation.id, NEW.task_id, NEW.id, NEW.user_id,
      v_reward_credits, v_rate, 0, 'pending', 'proof:' || NEW.id::text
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
    SET credits = COALESCE(credits, 0) + v_reward_credits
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
  v_reward integer;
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

  v_reward := GREATEST(COALESCE(v_task.reward_credits, 5), 0);

  IF v_task.financial_allocation_id IS NOT NULL THEN
    v_award := public.award_campaign_task_reward(p_task_id, v_user_id);
    IF NOT COALESCE((v_award->>'success')::boolean, false) THEN RETURN v_award; END IF;
  ELSE
    UPDATE public.profiles SET credits = COALESCE(credits, 0) + v_reward WHERE user_id = v_user_id;
  END IF;
  INSERT INTO public.task_completions (task_id, user_id) VALUES (p_task_id, v_user_id);
  UPDATE public.tasks SET completions_count = COALESCE(completions_count,0)+1,
    is_active = CASE WHEN max_completions IS NOT NULL AND COALESCE(completions_count,0)+1 >= max_completions THEN false ELSE is_active END
  WHERE id = p_task_id;
  RETURN jsonb_build_object('success', true, 'credits_awarded', v_reward);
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
  v_reward := GREATEST(COALESCE(v_task.reward_credits, 5), 0);
  UPDATE public.task_proof_submissions SET status='approved', reviewed_by=p_reviewer, reviewed_at=now(), auto_approved=p_auto WHERE id=p_id;
  INSERT INTO public.task_completions (task_id, user_id) VALUES (v_sub.task_id, v_sub.user_id) ON CONFLICT DO NOTHING;
  UPDATE public.tasks SET completions_count = COALESCE(completions_count,0)+1,
    is_active = CASE WHEN max_completions IS NOT NULL AND COALESCE(completions_count,0)+1 >= max_completions THEN false ELSE is_active END
  WHERE id = v_sub.task_id;
  IF v_task.financial_allocation_id IS NULL THEN
    UPDATE public.profiles SET credits = COALESCE(credits, 0) + v_reward WHERE user_id = v_sub.user_id;
  END IF;
  INSERT INTO public.notifications (user_id, title, message, type)
  VALUES (v_sub.user_id, '🎉 Task Proof Approved', 'Your proof for "' || v_task.title || '" was approved' || CASE WHEN p_auto THEN ' automatically after 48 hours' ELSE '' END || '. +' || v_reward || ' credits added.', 'credit');
  RETURN jsonb_build_object('success', true, 'credits_awarded', v_reward);
END;
$$;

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

  IF COALESCE(v_req.withdrawal_source, 'syndicate') = 'task_credits' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Use admin_process_task_credit_withdrawal for task credit withdrawals');
  END IF;

  IF v_req.status IN ('completed', 'paid', 'success', 'failed', 'rejected', 'cancelled') THEN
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
    v_refund_credits := GREATEST(COALESCE(ceil(COALESCE(v_req.amount, 0) / v_exchange_rate)::integer, 0), 0);
  END IF;

  UPDATE public.profiles
  SET credits = COALESCE(credits, 0) + COALESCE(v_refund_credits, 0)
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
    AND COALESCE(withdrawal_source, 'syndicate') <> 'task_credits'
    AND status NOT IN ('rejected', 'cancelled', 'failed')
  ORDER BY created_at DESC
  LIMIT 1;

  IF v_last_withdrawal IS NOT NULL AND (now() - v_last_withdrawal) < (v_cooldown_hours || ' hours')::interval THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'Withdrawal cooldown active. You can submit one withdrawal request every ' || v_cooldown_hours || ' hours.'
    );
  END IF;

  v_credits_needed := GREATEST(COALESCE(ceil(p_amount / v_exchange_rate)::integer, 0), 1);

  SELECT COALESCE(credits, 0), COALESCE(login_bonus_credits, 0)
  INTO v_user_credits, v_login_bonus
  FROM public.profiles
  WHERE user_id = v_user_id
  FOR UPDATE;

  IF v_user_credits IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'User profile not found.');
  END IF;

  IF (v_user_credits - v_login_bonus) < v_credits_needed THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'Insufficient eligible credits. You need ' || v_credits_needed || ' credits (₦' || p_amount || '). Login bonus credits cannot be withdrawn.'
    );
  END IF;

  UPDATE public.profiles
  SET credits = GREATEST(COALESCE(credits, 0) - v_credits_needed, 0)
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
    paystack_recipient_code,
    withdrawal_source,
    exchange_rate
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
    v_recipient_code,
    'syndicate',
    v_exchange_rate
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
        'withdrawal_source', 'syndicate',
        'auto_payout_enabled', v_auto_payout_enabled
      )
    );
  EXCEPTION WHEN OTHERS THEN NULL;
  END;

  INSERT INTO public.notifications (user_id, title, message, type)
  VALUES (
    v_user_id,
    '⏳ Syndicate Withdrawal Submitted',
    CASE
      WHEN v_payout_mode = 'automatic' THEN
        'Your Syndicate withdrawal of ₦' || p_amount || ' (' || v_credits_needed || ' credits) is queued for Paystack payout.'
      ELSE
        'Your Syndicate withdrawal request for ₦' || p_amount || ' (' || v_credits_needed || ' credits) has been submitted for admin payout review.'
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
    'new_credits', GREATEST(v_user_credits - v_credits_needed, 0)
  );
END;
$$;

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

  IF p_max_syndicates IS NULL OR p_max_syndicates <= 0 THEN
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
  v_credits_needed := GREATEST(COALESCE(ceil(v_total_cost / v_exchange_rate)::integer, 0), 1);

  SELECT COALESCE(credits, 0), COALESCE(login_bonus_credits, 0)
  INTO v_user_credits, v_login_bonus
  FROM public.profiles
  WHERE user_id = v_user_id
  FOR UPDATE;

  IF v_user_credits IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'User profile not found.');
  END IF;

  IF (v_user_credits - v_login_bonus) < v_credits_needed THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'Insufficient eligible credits. Need ' || v_credits_needed || ' credits (₦' || v_total_cost || ').'
    );
  END IF;

  UPDATE public.profiles
  SET credits = GREATEST(COALESCE(credits, 0) - v_credits_needed, 0)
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

    v_payout_naira := COALESCE(v_task.payout_amount, COALESCE(v_task.cost_per_syndicate, 0) * 0.7, 0);
    v_payout_credits := GREATEST(COALESCE(floor(v_payout_naira / v_exchange_rate)::integer, 1), 1);

    UPDATE public.syndicate_task_assignments
    SET status = 'approved',
        reviewed_at = now()
    WHERE id = p_assignment_id;

    UPDATE public.profiles
    SET credits = COALESCE(credits, 0) + v_payout_credits
    WHERE user_id = v_assignment.syndicate_user_id;

    UPDATE public.syndicate_profiles
    SET tasks_completed = COALESCE(tasks_completed, 0) + 1,
        ranking_score = COALESCE(ranking_score, 0) + 5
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

CREATE OR REPLACE FUNCTION public.request_task_credit_withdrawal(
  p_amount_credits integer,
  p_bank_name text,
  p_account_number text,
  p_account_name text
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
  v_eligible_credits integer;
  v_exchange_rate numeric := 0.48;
  v_rate_setting text;
  v_naira_amount numeric;
  v_clean_bank text := trim(COALESCE(p_bank_name, ''));
  v_clean_account_num text := regexp_replace(trim(COALESCE(p_account_number, '')), '\s+', '', 'g');
  v_clean_account_name text := trim(COALESCE(p_account_name, ''));
  v_active_id uuid;
  v_lagos_now timestamp;
  v_lagos_today date;
  v_dow integer;
  v_scheduled_friday date;
  v_request_id uuid;
BEGIN
  IF v_user_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Please sign in to withdraw GGG Credits.');
  END IF;

  IF p_amount_credits IS NULL OR p_amount_credits <= 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'Enter a valid GGG Credit amount greater than 0.');
  END IF;

  IF v_clean_bank = '' OR v_clean_account_name = '' OR v_clean_account_num !~ '^\d{10}$' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Please verify your 10-digit bank account in your Profile before requesting a withdrawal.');
  END IF;

  SELECT id INTO v_active_id
  FROM public.withdrawal_requests
  WHERE user_id = v_user_id
    AND withdrawal_source = 'task_credits'
    AND status IN ('pending', 'pending_admin', 'pending_automatic', 'processing')
  LIMIT 1;

  IF v_active_id IS NOT NULL THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'You already have an active Daily Task withdrawal request awaiting Friday/Saturday payout processing.'
    );
  END IF;

  SELECT COALESCE(credits, 0), COALESCE(login_bonus_credits, 0)
  INTO v_user_credits, v_login_bonus
  FROM public.profiles
  WHERE user_id = v_user_id
  FOR UPDATE;

  IF v_user_credits IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'User profile not found.');
  END IF;

  v_eligible_credits := GREATEST(v_user_credits - v_login_bonus, 0);

  IF v_eligible_credits < p_amount_credits THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'Insufficient eligible credits. You have ' || v_eligible_credits || ' withdrawable GGG credits (' || v_login_bonus || ' signup/login bonus credits cannot be withdrawn).'
    );
  END IF;

  SELECT value INTO v_rate_setting FROM public.app_settings WHERE key = 'credit_exchange_rate';
  IF v_rate_setting IS NOT NULL AND v_rate_setting ~ '^[0-9]+(\.[0-9]+)?$' THEN
    IF v_rate_setting::numeric > 0 THEN
      v_exchange_rate := v_rate_setting::numeric;
    END IF;
  END IF;

  v_naira_amount := round((p_amount_credits * v_exchange_rate)::numeric, 2);
  IF v_naira_amount <= 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'Withdrawal Naira value must be greater than ₦0.');
  END IF;

  v_lagos_now := now() AT TIME ZONE 'Africa/Lagos';
  v_lagos_today := v_lagos_now::date;
  v_dow := EXTRACT(DOW FROM v_lagos_now)::integer;
  v_scheduled_friday := v_lagos_today + CASE WHEN v_dow <= 5 THEN (5 - v_dow) ELSE 6 END;

  UPDATE public.profiles
  SET credits = GREATEST(COALESCE(credits, 0) - p_amount_credits, 0)
  WHERE user_id = v_user_id;

  INSERT INTO public.withdrawal_requests (
    user_id,
    amount,
    bank_name,
    account_number,
    account_name,
    status,
    payout_mode,
    credits_held,
    withdrawal_source,
    scheduled_payout_date,
    exchange_rate,
    updated_at
  )
  VALUES (
    v_user_id,
    v_naira_amount,
    v_clean_bank,
    v_clean_account_num,
    v_clean_account_name,
    'pending',
    'manual',
    p_amount_credits,
    'task_credits',
    v_scheduled_friday,
    v_exchange_rate,
    now()
  )
  RETURNING id INTO v_request_id;

  BEGIN
    INSERT INTO public.audit_logs (actor_id, action, target_type, target_id, details)
    VALUES (
      v_user_id,
      'TASK_CREDIT_WITHDRAWAL_REQUESTED',
      'withdrawal_request',
      v_request_id,
      jsonb_build_object(
        'credits_held', p_amount_credits,
        'amount_naira', v_naira_amount,
        'exchange_rate', v_exchange_rate,
        'scheduled_payout_date', v_scheduled_friday,
        'withdrawal_source', 'task_credits',
        'bank_name', v_clean_bank,
        'account_number_last4', right(v_clean_account_num, 4)
      )
    );
  EXCEPTION WHEN OTHERS THEN NULL;
  END;

  INSERT INTO public.notifications (user_id, title, message, type)
  VALUES (
    v_user_id,
    '⏳ Task Credit Withdrawal Submitted',
    'Your request to withdraw ' || p_amount_credits || ' GGG credits (₦' || to_char(v_naira_amount, 'FM999,999,990.00') || ') has been queued for Friday/Saturday payout (' || to_char(v_scheduled_friday, 'Mon DD, YYYY') || ').',
    'info'
  );

  RETURN jsonb_build_object(
    'success', true,
    'request_id', v_request_id,
    'amount', v_naira_amount,
    'credits_held', p_amount_credits,
    'exchange_rate', v_exchange_rate,
    'scheduled_payout_date', v_scheduled_friday,
    'new_credits', GREATEST(v_user_credits - p_amount_credits, 0)
  );
EXCEPTION WHEN unique_violation THEN
  RETURN jsonb_build_object(
    'success', false,
    'error', 'You already have an active Daily Task withdrawal request pending review.'
  );
END;
$$;
REVOKE ALL ON FUNCTION public.request_task_credit_withdrawal(integer, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_task_credit_withdrawal(integer, text, text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_process_task_credit_withdrawal(
  p_request_id uuid,
  p_approve boolean,
  p_reject_reason text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin_id uuid := auth.uid();
  v_req record;
  v_lagos_now timestamp;
  v_lagos_today date;
  v_dow integer;
  v_scheduled_friday date;
  v_reason text := trim(COALESCE(p_reject_reason, ''));
  v_refund_credits integer;
  v_fallback_rate numeric;
BEGIN
  IF v_admin_id IS NULL OR NOT public.has_role(v_admin_id, 'admin'::public.app_role) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Unauthorized. Admin privileges required.');
  END IF;

  SELECT * INTO v_req
  FROM public.withdrawal_requests
  WHERE id = p_request_id
  FOR UPDATE;

  IF v_req.id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Withdrawal request not found.');
  END IF;

  IF COALESCE(v_req.withdrawal_source, 'syndicate') <> 'task_credits' THEN
    RETURN jsonb_build_object('success', false, 'error', 'This request belongs to Syndicate Payouts, not Daily Task Withdrawals.');
  END IF;

  IF v_req.status IN ('completed', 'paid', 'success', 'rejected', 'failed', 'cancelled') THEN
    RETURN jsonb_build_object('success', false, 'error', 'Withdrawal has already reached terminal status: ' || v_req.status);
  END IF;

  IF p_approve THEN
    v_lagos_now := now() AT TIME ZONE 'Africa/Lagos';
    v_lagos_today := v_lagos_now::date;
    v_dow := EXTRACT(DOW FROM v_lagos_now)::integer;

    IF v_dow NOT IN (5, 6) THEN
      v_scheduled_friday := COALESCE(
        v_req.scheduled_payout_date,
        v_lagos_today + CASE WHEN v_dow <= 5 THEN (5 - v_dow) ELSE 6 END
      );
      RETURN jsonb_build_object(
        'success', false,
        'error', 'Manual payouts for Daily Task Credit Withdrawals are strictly enabled on Fridays and Saturdays (Africa/Lagos). Scheduled for Friday ' || to_char(v_scheduled_friday, 'Mon DD, YYYY') || '.'
      );
    END IF;

    UPDATE public.withdrawal_requests
    SET
      status = 'completed',
      payout_mode = 'manual',
      processed_at = now(),
      processed_by = v_admin_id,
      updated_at = now()
    WHERE id = p_request_id;

    BEGIN
      INSERT INTO public.audit_logs (actor_id, action, target_type, target_id, details)
      VALUES (
        v_admin_id,
        'TASK_CREDIT_WITHDRAWAL_PAID_MANUAL',
        'withdrawal_request',
        p_request_id,
        jsonb_build_object(
          'amount', v_req.amount,
          'credits_held', v_req.credits_held,
          'user_id', v_req.user_id,
          'bank_name', v_req.bank_name,
          'account_number', v_req.account_number
        )
      );
    EXCEPTION WHEN OTHERS THEN NULL;
    END;

    INSERT INTO public.notifications (user_id, title, message, type)
    VALUES (
      v_req.user_id,
      '✅ Task Credit Withdrawal Paid!',
      'Your Daily Task withdrawal of ₦' || to_char(v_req.amount, 'FM999,999,990.00') || ' (' || COALESCE(v_req.credits_held, 0) || ' GGG credits) has been manually paid to ' || COALESCE(v_req.bank_name, 'your bank') || '.',
      'success'
    );

    RETURN jsonb_build_object(
      'success', true,
      'status', 'completed',
      'request_id', p_request_id,
      'amount', v_req.amount
    );
  ELSE
    IF v_reason = '' THEN
      RETURN jsonb_build_object('success', false, 'error', 'Please provide a rejection reason so the member knows what to fix.');
    END IF;

    v_fallback_rate := COALESCE(NULLIF(v_req.exchange_rate, 0), 0.48);
    v_refund_credits := GREATEST(
      COALESCE(NULLIF(v_req.credits_held, 0), ceil(COALESCE(v_req.amount, 0) / v_fallback_rate)::integer, 0),
      0
    );

    UPDATE public.profiles
    SET credits = COALESCE(credits, 0) + v_refund_credits
    WHERE user_id = v_req.user_id;

    UPDATE public.withdrawal_requests
    SET
      status = 'rejected',
      rejection_reason = v_reason,
      admin_notes = v_reason,
      processed_at = now(),
      processed_by = v_admin_id,
      updated_at = now()
    WHERE id = p_request_id;

    BEGIN
      INSERT INTO public.audit_logs (actor_id, action, target_type, target_id, details)
      VALUES (
        v_admin_id,
        'TASK_CREDIT_WITHDRAWAL_REJECTED',
        'withdrawal_request',
        p_request_id,
        jsonb_build_object(
          'amount', v_req.amount,
          'refunded_credits', v_refund_credits,
          'user_id', v_req.user_id,
          'reason', v_reason
        )
      );
    EXCEPTION WHEN OTHERS THEN NULL;
    END;

    INSERT INTO public.notifications (user_id, title, message, type)
    VALUES (
      v_req.user_id,
      '❌ Task Withdrawal Rejected & Refunded',
      'Your task credit withdrawal of ₦' || to_char(v_req.amount, 'FM999,999,990.00') || ' was rejected (' || v_reason || '). ' || v_refund_credits || ' GGG credits have been refunded to your wallet.',
      'warning'
    );

    RETURN jsonb_build_object(
      'success', true,
      'status', 'rejected',
      'request_id', p_request_id,
      'refunded_credits', v_refund_credits
    );
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.admin_process_task_credit_withdrawal(uuid, boolean, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_process_task_credit_withdrawal(uuid, boolean, text) TO authenticated;
