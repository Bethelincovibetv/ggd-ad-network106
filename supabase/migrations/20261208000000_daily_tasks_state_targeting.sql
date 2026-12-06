-- =============================================================================
-- GGD AD NETWORK — STATE-BASED TARGETING FOR EXISTING DAILY TASKS
-- =============================================================================
-- 1. Adds target_state_scope ('all' | 'specific' | 'multiple') and
--    target_states (text[]) to public.tasks with safe defaults & constraints.
-- 2. Reuses existing public.profiles.state for automatic user eligibility.
-- 3. Normalizes & validates targeting on INSERT/UPDATE regardless of creator state.
-- 4. Enforces state targeting in RLS SELECT on public.tasks, task_completions
--    INSERT checks, submit_task_proof(), and complete_credit_task().
-- 5. Keeps Syndicate Tasks and business campaign pools completely separate.
-- =============================================================================

ALTER TABLE public.tasks
  ADD COLUMN IF NOT EXISTS target_state_scope text NOT NULL DEFAULT 'all',
  ADD COLUMN IF NOT EXISTS target_states text[] NOT NULL DEFAULT '{}'::text[];

UPDATE public.tasks
SET
  target_state_scope = COALESCE(NULLIF(target_state_scope, ''), 'all'),
  target_states = COALESCE(target_states, '{}'::text[])
WHERE target_state_scope IS NULL OR target_states IS NULL;

-- Clean any inconsistent legacy values cleanly before applying constraints
UPDATE public.tasks
SET
  target_state_scope = 'all',
  target_states = '{}'::text[]
WHERE target_state_scope NOT IN ('all', 'specific', 'multiple')
   OR (target_state_scope = 'all' AND cardinality(target_states) > 0)
   OR (target_state_scope IN ('specific', 'multiple') AND cardinality(target_states) = 0);

ALTER TABLE public.tasks
  DROP CONSTRAINT IF EXISTS tasks_target_state_scope_check;

ALTER TABLE public.tasks
  ADD CONSTRAINT tasks_target_state_scope_check
  CHECK (target_state_scope IN ('all', 'specific', 'multiple'));

ALTER TABLE public.tasks
  DROP CONSTRAINT IF EXISTS tasks_target_states_consistency_check;

ALTER TABLE public.tasks
  ADD CONSTRAINT tasks_target_states_consistency_check
  CHECK (
    (target_state_scope = 'all' AND cardinality(target_states) = 0)
    OR (target_state_scope = 'specific' AND cardinality(target_states) = 1)
    OR (target_state_scope = 'multiple' AND cardinality(target_states) >= 1)
  );

CREATE INDEX IF NOT EXISTS idx_tasks_target_state_scope
  ON public.tasks (target_state_scope);

CREATE INDEX IF NOT EXISTS idx_tasks_target_states_gin
  ON public.tasks USING GIN (target_states);

-- Canonical Nigerian state normalization (36 states + FCT Abuja)
CREATE OR REPLACE FUNCTION public.normalize_nigerian_state(p_raw text)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_raw text := trim(COALESCE(p_raw, ''));
  v_clean text;
  v_stripped text;
  v_without_nigeria text;
  v_states text[] := ARRAY[
    'Abia', 'Adamawa', 'Akwa Ibom', 'Anambra', 'Bauchi', 'Bayelsa', 'Benue', 'Borno',
    'Cross River', 'Delta', 'Ebonyi', 'Edo', 'Ekiti', 'Enugu', 'Gombe',
    'Imo', 'Jigawa', 'Kaduna', 'Kano', 'Katsina', 'Kebbi', 'Kogi', 'Kwara',
    'Lagos', 'Nasarawa', 'Niger', 'Ogun', 'Ondo', 'Osun', 'Oyo', 'Plateau',
    'Rivers', 'Sokoto', 'Taraba', 'Yobe', 'Zamfara'
  ];
  v_state text;
BEGIN
  IF v_raw = '' THEN
    RETURN '';
  END IF;

  v_clean := trim(regexp_replace(lower(v_raw), '[^a-z0-9\s]', ' ', 'g'));
  v_clean := trim(regexp_replace(v_clean, '\s+', ' ', 'g'));

  IF v_clean = '' OR v_clean IN ('nigeria', 'federal republic of nigeria', 'ng') THEN
    RETURN '';
  END IF;

  IF v_clean LIKE '%federal capital territory%'
     OR v_clean = 'fct'
     OR v_clean LIKE '%fct abuja%'
     OR v_clean LIKE '%abuja%' THEN
    RETURN 'FCT Abuja';
  END IF;

  IF v_clean LIKE '%akwa%' AND v_clean LIKE '%ibom%' THEN
    RETURN 'Akwa Ibom';
  END IF;

  IF v_clean LIKE '%cross%' AND v_clean LIKE '%river%' THEN
    RETURN 'Cross River';
  END IF;

  v_without_nigeria := trim(regexp_replace(v_clean, '\mnigeria\M', '', 'g'));
  v_without_nigeria := trim(regexp_replace(v_without_nigeria, '\s+', ' ', 'g'));
  IF v_without_nigeria = '' THEN
    RETURN '';
  END IF;

  v_stripped := trim(regexp_replace(v_without_nigeria, '\m(state|local government area|local government|lga|municipal area council)\M', '', 'gi'));
  v_stripped := trim(regexp_replace(v_stripped, '\s+', ' ', 'g'));

  -- Exact match first
  FOREACH v_state IN ARRAY v_states LOOP
    IF lower(v_state) = v_without_nigeria OR lower(v_state) = v_stripped THEN
      RETURN v_state;
    END IF;
  END LOOP;

  -- Word-boundary match second (prevents "Nigeria" -> "Niger")
  FOREACH v_state IN ARRAY v_states LOOP
    IF v_stripped ~ ('\m' || lower(v_state) || '\M')
       OR v_without_nigeria ~ ('\m' || lower(v_state) || '\M') THEN
      RETURN v_state;
    END IF;
  END LOOP;

  -- Capital city fallback
  IF v_without_nigeria ~ '\mikeja\M' THEN RETURN 'Lagos'; END IF;
  IF v_without_nigeria ~ '\mport harcourt\M' THEN RETURN 'Rivers'; END IF;
  IF v_without_nigeria ~ '\mibadan\M' THEN RETURN 'Oyo'; END IF;
  IF v_without_nigeria ~ '\mowerri\M' THEN RETURN 'Imo'; END IF;
  IF v_without_nigeria ~ '\mumuahia\M' THEN RETURN 'Abia'; END IF;
  IF v_without_nigeria ~ '\mbenin city\M' THEN RETURN 'Edo'; END IF;
  IF v_without_nigeria ~ '\mawka\M' THEN RETURN 'Anambra'; END IF;
  IF v_without_nigeria ~ '\mabeokuta\M' THEN RETURN 'Ogun'; END IF;
  IF v_without_nigeria ~ '\mcalabar\M' THEN RETURN 'Cross River'; END IF;
  IF v_without_nigeria ~ '\muyo\M' THEN RETURN 'Akwa Ibom'; END IF;
  IF v_without_nigeria ~ '\masaba\M' THEN RETURN 'Delta'; END IF;
  IF v_without_nigeria ~ '\mjos\M' THEN RETURN 'Plateau'; END IF;
  IF v_without_nigeria ~ '\milorin\M' THEN RETURN 'Kwara'; END IF;

  RETURN '';
END;
$$;

-- Trigger function normalizing target_state_scope & target_states cleanly
CREATE OR REPLACE FUNCTION public.normalize_task_target_states()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_scope text := COALESCE(NULLIF(trim(NEW.target_state_scope), ''), 'all');
  v_elem text;
  v_norm text;
  v_dedup text[] := '{}'::text[];
BEGIN
  IF v_scope NOT IN ('all', 'specific', 'multiple') THEN
    RAISE EXCEPTION 'Invalid target_state_scope: %. Must be all, specific, or multiple.', v_scope;
  END IF;

  IF v_scope = 'all' THEN
    NEW.target_state_scope := 'all';
    NEW.target_states := '{}'::text[];
    RETURN NEW;
  END IF;

  IF NEW.target_states IS NOT NULL THEN
    FOREACH v_elem IN ARRAY NEW.target_states LOOP
      v_norm := public.normalize_nigerian_state(v_elem);
      IF v_norm <> '' AND NOT (v_norm = ANY(v_dedup)) THEN
        v_dedup := array_append(v_dedup, v_norm);
      END IF;
    END LOOP;
  END IF;

  IF v_scope = 'specific' AND cardinality(v_dedup) <> 1 THEN
    RAISE EXCEPTION 'Please select a specific Nigerian state for this task.';
  END IF;

  IF v_scope = 'multiple' AND cardinality(v_dedup) < 1 THEN
    RAISE EXCEPTION 'Please select at least one Nigerian state for this task.';
  END IF;

  NEW.target_state_scope := v_scope;
  NEW.target_states := v_dedup;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.normalize_task_target_states() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS tasks_normalize_target_states_trigger ON public.tasks;
CREATE TRIGGER tasks_normalize_target_states_trigger
  BEFORE INSERT OR UPDATE OF target_state_scope, target_states ON public.tasks
  FOR EACH ROW
  EXECUTE FUNCTION public.normalize_task_target_states();

-- Checks whether a user's existing public.profiles.state matches the task targeting.
-- Targeting depends ONLY on p_target_scope / p_target_states and the viewer's profile state,
-- NEVER on the creator's own registered state.
CREATE OR REPLACE FUNCTION public.user_matches_task_state(
  p_target_scope text,
  p_target_states text[],
  p_user_id uuid
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_state text;
  v_elem text;
BEGIN
  IF COALESCE(p_target_scope, 'all') = 'all'
     OR p_target_states IS NULL
     OR cardinality(p_target_states) = 0 THEN
    RETURN true;
  END IF;

  IF p_user_id IS NULL THEN
    RETURN false;
  END IF;

  SELECT public.normalize_nigerian_state(state)
  INTO v_user_state
  FROM public.profiles
  WHERE user_id = p_user_id
  LIMIT 1;

  IF COALESCE(v_user_state, '') = '' THEN
    RETURN false;
  END IF;

  FOREACH v_elem IN ARRAY p_target_states LOOP
    IF public.normalize_nigerian_state(v_elem) = v_user_state THEN
      RETURN true;
    END IF;
  END LOOP;

  RETURN false;
END;
$$;

REVOKE ALL ON FUNCTION public.user_matches_task_state(text, text[], uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.user_matches_task_state(text, text[], uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.is_user_eligible_for_task_state(
  p_task_id uuid,
  p_user_id uuid
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_task record;
BEGIN
  IF p_task_id IS NULL OR p_user_id IS NULL THEN
    RETURN false;
  END IF;

  SELECT id, creator_id, target_state_scope, target_states
  INTO v_task
  FROM public.tasks
  WHERE id = p_task_id;

  IF v_task.id IS NULL THEN
    RETURN false;
  END IF;

  RETURN public.user_matches_task_state(v_task.target_state_scope, v_task.target_states, p_user_id);
END;
$$;

REVOKE ALL ON FUNCTION public.is_user_eligible_for_task_state(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_user_eligible_for_task_state(uuid, uuid) TO authenticated;

-- Tighten SELECT & UPDATE RLS policies on public.tasks so restricted tasks cannot be fetched
-- or mutated by ineligible users via direct API calls.
DROP POLICY IF EXISTS "Anyone can view tasks" ON public.tasks;
DROP POLICY IF EXISTS "Users can view eligible tasks" ON public.tasks;

CREATE POLICY "Users can view eligible tasks"
  ON public.tasks
  FOR SELECT
  TO authenticated
  USING (
    creator_id = auth.uid()
    OR public.has_role(auth.uid(), 'admin'::public.app_role)
    OR EXISTS (
      SELECT 1 FROM public.task_completions tc
      WHERE tc.task_id = tasks.id AND tc.user_id = auth.uid()
    )
    OR EXISTS (
      SELECT 1 FROM public.task_proof_submissions ps
      WHERE ps.task_id = tasks.id AND ps.user_id = auth.uid()
    )
    OR (
      COALESCE(is_active, true) = true
      AND public.user_matches_task_state(target_state_scope, target_states, auth.uid())
    )
  );

DROP POLICY IF EXISTS "Authenticated can update task completions" ON public.tasks;
DROP POLICY IF EXISTS "Creators and admins can update own tasks" ON public.tasks;

CREATE POLICY "Creators and admins can update own tasks"
  ON public.tasks
  FOR UPDATE
  TO authenticated
  USING (
    creator_id = auth.uid()
    OR public.has_role(auth.uid(), 'admin'::public.app_role)
  )
  WITH CHECK (
    creator_id = auth.uid()
    OR public.has_role(auth.uid(), 'admin'::public.app_role)
  );

-- Enforce state eligibility on task_completions INSERTs as defense-in-depth
DROP POLICY IF EXISTS "Users can manage own completions" ON public.task_completions;
DROP POLICY IF EXISTS "Users can view own completions" ON public.task_completions;
DROP POLICY IF EXISTS "Users can insert own eligible completions" ON public.task_completions;

CREATE POLICY "Users can view own completions"
  ON public.task_completions
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

CREATE POLICY "Users can insert own eligible completions"
  ON public.task_completions
  FOR INSERT
  TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND public.is_user_eligible_for_task_state(task_id, user_id)
  );

CREATE OR REPLACE FUNCTION public.enforce_task_completion_state_eligibility()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_task record;
BEGIN
  SELECT id, creator_id, target_state_scope, target_states
  INTO v_task
  FROM public.tasks
  WHERE id = NEW.task_id;

  IF v_task.id IS NULL THEN
    RAISE EXCEPTION 'Task not found.';
  END IF;

  IF v_task.creator_id IS NOT NULL AND v_task.creator_id = NEW.user_id THEN
    RAISE EXCEPTION 'Cannot complete your own task.';
  END IF;

  IF NOT public.user_matches_task_state(v_task.target_state_scope, v_task.target_states, NEW.user_id) THEN
    RAISE EXCEPTION 'This task is restricted to users in: %.', array_to_string(v_task.target_states, ', ');
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.enforce_task_completion_state_eligibility() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS task_completions_state_eligibility_trigger ON public.task_completions;
CREATE TRIGGER task_completions_state_eligibility_trigger
  BEFORE INSERT ON public.task_completions
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_task_completion_state_eligibility();

-- Enforce state eligibility in submit_task_proof() while preserving 0005 notification links
CREATE OR REPLACE FUNCTION public.submit_task_proof(p_task_id uuid, p_proof_url text, p_proof_text text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid uuid := auth.uid(); v_task record; v_count integer; v_id uuid;
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'Please sign in'); END IF;
  IF COALESCE(trim(p_proof_url),'') = '' THEN RETURN jsonb_build_object('success', false, 'error', 'A screenshot proof is required'); END IF;
  SELECT * INTO v_task FROM public.tasks WHERE id = p_task_id;
  IF v_task.id IS NULL OR NOT COALESCE(v_task.is_active, true) THEN RETURN jsonb_build_object('success', false, 'error', 'Task is not available'); END IF;
  IF v_task.creator_id = v_uid THEN RETURN jsonb_build_object('success', false, 'error', 'You cannot complete your own task'); END IF;
  IF NOT public.user_matches_task_state(v_task.target_state_scope, v_task.target_states, v_uid) THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'This task is restricted to users in: ' || COALESCE(NULLIF(array_to_string(v_task.target_states, ', '), ''), 'targeted states') || '. Update your Nigerian state in Profile Settings if eligible.'
    );
  END IF;
  IF EXISTS (SELECT 1 FROM public.task_completions WHERE task_id = p_task_id AND user_id = v_uid) THEN
    RETURN jsonb_build_object('success', false, 'error', 'You already completed this task'); END IF;
  SELECT count(*) INTO v_count FROM public.task_proof_submissions WHERE task_id = p_task_id AND status IN ('pending','approved');
  IF v_task.max_completions IS NOT NULL AND v_count >= v_task.max_completions THEN
    RETURN jsonb_build_object('success', false, 'error', 'All spots for this task are taken'); END IF;
  INSERT INTO public.task_proof_submissions (task_id, user_id, proof_url, proof_text)
  VALUES (p_task_id, v_uid, trim(p_proof_url), NULLIF(trim(COALESCE(p_proof_text,'')), '')) RETURNING id INTO v_id;
  IF v_task.creator_id IS NOT NULL THEN
    INSERT INTO public.notifications (user_id, title, message, type, nav_target, link_url)
    VALUES (
      v_task.creator_id,
      '📸 New Task Proof to Review',
      'Someone submitted proof for "' || v_task.title || '". Review within 48 hours or it will be approved automatically.',
      'task_proof_submission',
      'task-manage:' || p_task_id::text,
      '/?tab=tasks&manageTask=' || p_task_id::text
    );
  END IF;
  RETURN jsonb_build_object('success', true, 'submission_id', v_id);
EXCEPTION WHEN unique_violation THEN
  RETURN jsonb_build_object('success', false, 'error', 'You already submitted proof for this task');
END; $$;
GRANT EXECUTE ON FUNCTION public.submit_task_proof(uuid, text, text) TO authenticated;

-- Enforce state eligibility in complete_credit_task() while preserving 20261206000000 NULL-hardening & campaign logic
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
  IF NOT public.user_matches_task_state(v_task.target_state_scope, v_task.target_states, v_user_id) THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'This task is restricted to users in: ' || COALESCE(NULLIF(array_to_string(v_task.target_states, ', '), ''), 'targeted states') || '. Update your Nigerian state in Profile Settings if eligible.'
    );
  END IF;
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
