-- ============================================================================
-- Daily Task Earnings & GGG Credits Withdrawal System + Syndicate Decoupling
-- ============================================================================
-- Non-destructive, idempotent migration preserving all existing Syndicate,
-- Co-Owner, profile credit, and historical withdrawal_requests records.

-- 1. Extend public.profiles with verified bank account fields for Task Credit Withdrawals
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS bank_name text,
  ADD COLUMN IF NOT EXISTS bank_code text,
  ADD COLUMN IF NOT EXISTS account_number text,
  ADD COLUMN IF NOT EXISTS account_name text,
  ADD COLUMN IF NOT EXISTS bank_verified_at timestamptz;

-- 2. Extend public.withdrawal_requests while preserving existing Syndicate rows
ALTER TABLE public.withdrawal_requests
  ADD COLUMN IF NOT EXISTS withdrawal_source text NOT NULL DEFAULT 'syndicate',
  ADD COLUMN IF NOT EXISTS scheduled_payout_date date,
  ADD COLUMN IF NOT EXISTS rejection_reason text,
  ADD COLUMN IF NOT EXISTS processed_by uuid,
  ADD COLUMN IF NOT EXISTS exchange_rate numeric(12,4),
  ADD COLUMN IF NOT EXISTS credits_held integer,
  ADD COLUMN IF NOT EXISTS payout_mode text DEFAULT 'manual',
  ADD COLUMN IF NOT EXISTS updated_at timestamptz DEFAULT now(),
  ADD COLUMN IF NOT EXISTS failure_reason text,
  ADD COLUMN IF NOT EXISTS paystack_recipient_code text,
  ADD COLUMN IF NOT EXISTS paystack_transfer_code text,
  ADD COLUMN IF NOT EXISTS paystack_reference text;

-- Index for fast queue separation and filtering
CREATE INDEX IF NOT EXISTS idx_withdrawal_requests_source_status_created
  ON public.withdrawal_requests (withdrawal_source, status, created_at DESC);

-- Prevent duplicate active Daily Task Credit withdrawal requests per user
CREATE UNIQUE INDEX IF NOT EXISTS idx_withdrawal_requests_one_active_task_credit
  ON public.withdrawal_requests (user_id)
  WHERE withdrawal_source = 'task_credits'
    AND status IN ('pending', 'pending_admin', 'pending_automatic', 'processing');

-- 3. Restore & harden Syndicate withdrawal RPCs so they stay strictly scoped
--    to Syndicate / Co-Owner payouts and never touch task_credits rows.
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
    'new_credits', v_user_credits - v_credits_needed
  );
END;
$$;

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

  IF COALESCE(v_req.withdrawal_source, 'syndicate') = 'task_credits' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Daily task credit withdrawals must be processed from the Task Withdrawals queue.');
  END IF;

  IF v_req.status IN ('completed', 'paid', 'success', 'rejected', 'failed', 'cancelled') THEN
    RETURN jsonb_build_object('success', false, 'error', 'Withdrawal has already reached terminal status: ' || v_req.status);
  END IF;

  IF p_approve THEN
    UPDATE public.withdrawal_requests
    SET
      status = 'completed',
      processed_at = now(),
      processed_by = v_admin_id,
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
    SET
      status = 'rejected',
      rejection_reason = COALESCE(NULLIF(trim(COALESCE(p_rejection_reason, '')), ''), 'Rejected by Administrator'),
      admin_notes = COALESCE(NULLIF(trim(COALESCE(p_rejection_reason, '')), ''), 'Rejected by Administrator'),
      processed_by = v_admin_id,
      updated_at = now()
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

-- 4. Independent Daily Task Earnings & GGG Credits Withdrawal RPC (24/7 user submission)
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

  -- Check duplicate active task_credits request before locking profile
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

  -- Lock user profile row and verify bonus-excluded withdrawable credits
  SELECT credits, COALESCE(login_bonus_credits, 0)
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

  -- Authoritative conversion rate from app_settings (default 0.48)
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

  -- Next upcoming Friday in Africa/Lagos timezone (today if today is Friday)
  v_lagos_now := now() AT TIME ZONE 'Africa/Lagos';
  v_lagos_today := v_lagos_now::date;
  v_dow := EXTRACT(DOW FROM v_lagos_now)::integer;
  v_scheduled_friday := v_lagos_today + CASE WHEN v_dow <= 5 THEN (5 - v_dow) ELSE 6 END;

  -- Atomic credit hold deduction
  UPDATE public.profiles
  SET credits = credits - p_amount_credits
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
    'new_credits', v_user_credits - p_amount_credits
  );
EXCEPTION WHEN unique_violation THEN
  RETURN jsonb_build_object(
    'success', false,
    'error', 'You already have an active Daily Task withdrawal request pending review.'
  );
END;
$$;

-- 5. Independent Admin Processing RPC for Daily Task Credit Withdrawals
--    * Review & Rejection works 24/7 with mandatory reason and automatic credit refund.
--    * Manual Payout Approval works strictly on Fridays & Saturdays (Africa/Lagos).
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
    v_dow := EXTRACT(DOW FROM v_lagos_now)::integer; -- 0=Sun, 5=Fri, 6=Sat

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
    v_refund_credits := COALESCE(NULLIF(v_req.credits_held, 0), ceil(v_req.amount / v_fallback_rate)::integer);

    UPDATE public.profiles
    SET credits = credits + v_refund_credits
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

REVOKE ALL ON FUNCTION public.request_task_credit_withdrawal(integer, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_task_credit_withdrawal(integer, text, text, text) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_process_task_credit_withdrawal(uuid, boolean, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_process_task_credit_withdrawal(uuid, boolean, text) TO authenticated;
