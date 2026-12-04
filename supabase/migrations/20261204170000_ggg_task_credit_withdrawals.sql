-- GGG task-credit manual withdrawals and weekly payout schedule.
ALTER TABLE public.withdrawal_requests
  ADD COLUMN IF NOT EXISTS withdrawal_source text NOT NULL DEFAULT 'syndicate',
  ADD COLUMN IF NOT EXISTS scheduled_payout_date date;

CREATE INDEX IF NOT EXISTS withdrawal_requests_source_schedule_idx
  ON public.withdrawal_requests (withdrawal_source, scheduled_payout_date, status);

CREATE OR REPLACE FUNCTION public.request_task_credit_withdrawal()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_balance integer;
  v_login_bonus integer;
  v_eligible integer;
  v_rate numeric := 100;
  v_rate_setting text;
  v_bank_name text;
  v_account_number text;
  v_account_name text;
  v_request_id uuid;
  v_payout_date date;
  v_today date := (now() AT TIME ZONE 'Africa/Lagos')::date;
  v_dow integer := extract(dow FROM (now() AT TIME ZONE 'Africa/Lagos'))::integer;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Please sign in to request a withdrawal.');
  END IF;

  SELECT bank_name, account_number, account_name
    INTO v_bank_name, v_account_number, v_account_name
  FROM public.syndicate_profiles WHERE user_id = v_uid LIMIT 1;

  IF COALESCE(v_bank_name, '') = '' OR COALESCE(v_account_number, '') = '' OR COALESCE(v_account_name, '') = '' THEN
    SELECT bank_name, account_number, account_name
      INTO v_bank_name, v_account_number, v_account_name
    FROM public.promoter_profiles WHERE user_id = v_uid LIMIT 1;
  END IF;

  IF COALESCE(v_bank_name, '') = '' OR COALESCE(v_account_number, '') = '' OR COALESCE(v_account_name, '') = '' THEN
    RETURN jsonb_build_object('success', false, 'error', 'No complete bank account is linked to your profile. Please link your bank account before requesting a payout.');
  END IF;

  SELECT credits, COALESCE(login_bonus_credits, 0)
    INTO v_balance, v_login_bonus
  FROM public.profiles WHERE user_id = v_uid FOR UPDATE;
  v_eligible := GREATEST(COALESCE(v_balance, 0) - COALESCE(v_login_bonus, 0), 0);
  IF v_eligible <= 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'You do not have any eligible GGG Credits available for withdrawal.');
  END IF;

  SELECT value INTO v_rate_setting FROM public.app_settings WHERE key = 'credit_exchange_rate';
  IF v_rate_setting IS NOT NULL AND v_rate_setting ~ '^\d+(\.\d+)?$' THEN
    v_rate := v_rate_setting::numeric;
  END IF;
  IF v_rate <= 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'The GGG Credits exchange rate is not configured correctly. Please contact support.');
  END IF;

  IF EXISTS (SELECT 1 FROM public.withdrawal_requests
    WHERE user_id = v_uid AND COALESCE(withdrawal_source, 'syndicate') = 'task_credits'
      AND status IN ('pending', 'pending_admin', 'pending_automatic', 'processing', 'approved')) THEN
    RETURN jsonb_build_object('success', false, 'error', 'You already have a task-credit withdrawal awaiting processing.');
  END IF;

  -- Requests stay open every day; payouts are scheduled for Friday or Saturday.
  IF v_dow <= 5 THEN v_payout_date := v_today + (5 - v_dow); ELSE v_payout_date := v_today; END IF;

  INSERT INTO public.withdrawal_requests (user_id, amount, bank_name, account_number, account_name, status, payout_mode, credits_held, withdrawal_source, scheduled_payout_date)
  VALUES (v_uid, round(v_eligible * v_rate, 2), v_bank_name, v_account_number, v_account_name, 'pending_admin', 'manual', v_eligible, 'task_credits', v_payout_date)
  RETURNING id INTO v_request_id;

  UPDATE public.profiles SET credits = credits - v_eligible WHERE user_id = v_uid;
  INSERT INTO public.notifications (user_id, title, message, type)
  VALUES (v_uid, 'GGG Credits withdrawal submitted',
    'Your withdrawal request has been submitted. Manual payouts are processed on Fridays and Saturdays. Your scheduled payout date is ' || to_char(v_payout_date, 'DD Mon YYYY') || '.', 'info');

  RETURN jsonb_build_object('success', true, 'request_id', v_request_id, 'credits_held', v_eligible,
    'amount', round(v_eligible * v_rate, 2), 'scheduled_payout_date', v_payout_date, 'new_credits', COALESCE(v_balance, 0) - v_eligible);
END;
$$;

REVOKE ALL ON FUNCTION public.request_task_credit_withdrawal() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.request_task_credit_withdrawal() TO authenticated;


-- Enforce the Friday/Saturday payout rule for task-credit withdrawals at the table level.
-- This also protects against direct calls to the legacy admin_process_withdrawal RPC
-- and any future payout path that attempts to mark a task-credit request as paid.
CREATE OR REPLACE FUNCTION public.enforce_task_credit_payout_days()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_dow integer := extract(dow FROM (now() AT TIME ZONE 'Africa/Lagos'))::integer;
BEGIN
  IF NEW.withdrawal_source = 'task_credits'
     AND NEW.status IN ('completed', 'paid', 'success')
     AND OLD.status NOT IN ('completed', 'paid', 'success')
     AND v_dow NOT IN (5, 6) THEN
    RAISE EXCEPTION 'GGG task-credit payouts can only be marked paid on Fridays and Saturdays (Nigeria time).';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS enforce_task_credit_payout_days_trigger ON public.withdrawal_requests;
CREATE TRIGGER enforce_task_credit_payout_days_trigger
BEFORE UPDATE OF status ON public.withdrawal_requests
FOR EACH ROW
EXECUTE FUNCTION public.enforce_task_credit_payout_days();

-- Admin settlement wrapper: task-credit payouts may only be marked paid on Friday/Saturday
-- in Nigeria time. Rejections/refunds remain available on any day.
CREATE OR REPLACE FUNCTION public.admin_process_task_credit_withdrawal(
  p_request_id uuid,
  p_approve boolean,
  p_rejection_reason text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_req record;
  v_dow integer := extract(dow FROM (now() AT TIME ZONE 'Africa/Lagos'))::integer;
BEGIN
  IF v_uid IS NULL OR NOT public.has_role(v_uid, 'admin'::app_role) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Admin role required.');
  END IF;

  SELECT * INTO v_req
  FROM public.withdrawal_requests
  WHERE id = p_request_id
    AND withdrawal_source = 'task_credits'
  FOR UPDATE;

  IF v_req.id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Task-credit withdrawal request not found.');
  END IF;

  IF p_approve AND v_dow NOT IN (5, 6) THEN
    RETURN jsonb_build_object('success', false, 'error', 'GGG task-credit payouts can only be marked paid on Fridays and Saturdays (Nigeria time).');
  END IF;

  RETURN public.admin_process_withdrawal(
    p_request_id,
    p_approve,
    COALESCE(p_rejection_reason, 'Rejected by Administrator')
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_process_task_credit_withdrawal(uuid,boolean,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_process_task_credit_withdrawal(uuid,boolean,text) TO authenticated;
