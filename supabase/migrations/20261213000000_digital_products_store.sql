-- =============================================================================
-- GGD MARKETPLACE: ADMIN DIGITAL PRODUCTS STORE, PRIVATE STORAGE & ORDERS
-- =============================================================================
-- Reuses existing:
--   - public.user_roles & public.has_role(uuid, app_role) for Admin enforcement
--   - public.task_wallets for Naira wallet deductions
--   - public.processed_payments for payment replay / audit trail
-- Adds:
--   - public.digital_products (draft | published | unpublished | archived)
--   - public.digital_products_catalog (public-safe view without file_ref/file_history)
--   - public.digital_product_orders (entitlement snapshot + idempotency)
--   - Private storage bucket: digital-products-files (public = false)
--   - Atomic RPC: public.purchase_digital_product_with_wallet(...)
-- =============================================================================

-- 1. Digital Products Table
CREATE TABLE IF NOT EXISTS public.digital_products (
  id text PRIMARY KEY,
  title text NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 220),
  short_description text NOT NULL DEFAULT '',
  long_description text NOT NULL DEFAULT '',
  whats_included jsonb NOT NULL DEFAULT '[]'::jsonb,
  category text NOT NULL DEFAULT 'Business Playbooks',
  tags text[] NOT NULL DEFAULT ARRAY[]::text[],
  price_naira numeric(14,2) NOT NULL CHECK (price_naira >= 0),
  cover_image_url text NOT NULL DEFAULT '',
  storage_type text NOT NULL DEFAULT 'uploaded_pdf'
    CHECK (storage_type IN ('uploaded_pdf', 'google_drive', 'private_url')),
  file_ref text NOT NULL DEFAULT '',
  file_name text NOT NULL DEFAULT '',
  file_size_bytes bigint NOT NULL DEFAULT 0 CHECK (file_size_bytes >= 0),
  file_version integer NOT NULL DEFAULT 1 CHECK (file_version >= 1),
  file_history jsonb NOT NULL DEFAULT '[]'::jsonb,
  access_instructions text NOT NULL DEFAULT '',
  payment_methods text NOT NULL DEFAULT 'both'
    CHECK (payment_methods IN ('wallet_only', 'paystack_only', 'both')),
  status text NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'published', 'unpublished', 'archived')),
  is_featured boolean NOT NULL DEFAULT false,
  sort_order integer NOT NULL DEFAULT 0,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS digital_products_status_sort_idx
  ON public.digital_products (status, is_featured DESC, sort_order ASC, created_at DESC);

ALTER TABLE public.digital_products ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.digital_products FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.digital_products TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.digital_products TO authenticated;

DROP POLICY IF EXISTS "Admins manage digital products" ON public.digital_products;
CREATE POLICY "Admins manage digital products"
  ON public.digital_products
  FOR ALL
  TO authenticated
  USING (public.has_role((select auth.uid()), 'admin'::public.app_role))
  WITH CHECK (public.has_role((select auth.uid()), 'admin'::public.app_role));

-- Public-safe catalog view (NEVER exposes file_ref or file_history)
CREATE OR REPLACE VIEW public.digital_products_catalog AS
SELECT
  id,
  title,
  short_description,
  long_description,
  whats_included,
  category,
  tags,
  price_naira,
  cover_image_url,
  storage_type,
  file_name,
  file_size_bytes,
  file_version,
  access_instructions,
  payment_methods,
  status,
  is_featured,
  sort_order,
  created_at,
  updated_at,
  (length(trim(file_ref)) > 0) AS has_file
FROM public.digital_products
WHERE status = 'published';

GRANT SELECT ON public.digital_products_catalog TO anon, authenticated, service_role;

-- 2. Digital Product Orders & Buyer Entitlement Table
CREATE TABLE IF NOT EXISTS public.digital_product_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_ref text NOT NULL UNIQUE,
  idempotency_key text UNIQUE,
  product_id text NOT NULL REFERENCES public.digital_products(id) ON DELETE RESTRICT,
  user_id uuid NOT NULL,
  user_email text NOT NULL DEFAULT '',
  product_title text NOT NULL,
  cover_image_url text NOT NULL DEFAULT '',
  amount_naira numeric(14,2) NOT NULL CHECK (amount_naira >= 0),
  payment_method text NOT NULL CHECK (payment_method IN ('wallet', 'paystack')),
  payment_reference text UNIQUE,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'completed', 'failed', 'refunded')),
  entitled_file_version integer NOT NULL DEFAULT 1,
  entitled_storage_type text NOT NULL DEFAULT 'uploaded_pdf'
    CHECK (entitled_storage_type IN ('uploaded_pdf', 'google_drive', 'private_url')),
  entitled_file_ref text NOT NULL DEFAULT '',
  entitled_file_name text NOT NULL DEFAULT '',
  access_instructions text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz
);

CREATE INDEX IF NOT EXISTS digital_product_orders_user_idx
  ON public.digital_product_orders (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS digital_product_orders_product_status_idx
  ON public.digital_product_orders (product_id, status, created_at DESC);

ALTER TABLE public.digital_product_orders ENABLE ROW LEVEL SECURITY;

-- Column-level restriction: authenticated buyers NEVER read raw entitled_file_ref directly via PostgREST
REVOKE ALL ON public.digital_product_orders FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.digital_product_orders TO service_role;
GRANT SELECT (
  id,
  order_ref,
  idempotency_key,
  product_id,
  user_id,
  user_email,
  product_title,
  cover_image_url,
  amount_naira,
  payment_method,
  payment_reference,
  status,
  entitled_file_version,
  entitled_storage_type,
  entitled_file_name,
  access_instructions,
  created_at,
  completed_at
) ON public.digital_product_orders TO authenticated;

DROP POLICY IF EXISTS "Buyers read own digital orders and admins read all" ON public.digital_product_orders;
CREATE POLICY "Buyers read own digital orders and admins read all"
  ON public.digital_product_orders
  FOR SELECT
  TO authenticated
  USING (
    user_id = (select auth.uid())
    OR public.has_role((select auth.uid()), 'admin'::public.app_role)
  );

-- 3. Private Storage Bucket for Uploaded Digital Product PDFs (never public)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'digital-products-files',
  'digital-products-files',
  false,
  52428800,
  ARRAY['application/pdf']
)
ON CONFLICT (id) DO UPDATE
SET public = false,
    file_size_limit = 52428800,
    allowed_mime_types = ARRAY['application/pdf'];

DROP POLICY IF EXISTS "Admins manage private digital product PDFs" ON storage.objects;
CREATE POLICY "Admins manage private digital product PDFs"
  ON storage.objects
  FOR ALL
  TO authenticated
  USING (
    bucket_id = 'digital-products-files'
    AND public.has_role((select auth.uid()), 'admin'::public.app_role)
  )
  WITH CHECK (
    bucket_id = 'digital-products-files'
    AND public.has_role((select auth.uid()), 'admin'::public.app_role)
  );

-- 4. Atomic Wallet Purchase RPC (with lock, idempotency, and duplicate guard)
CREATE OR REPLACE FUNCTION public.purchase_digital_product_with_wallet(
  _product_id text,
  _idempotency_key text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_user_email text := '';
  v_prod public.digital_products%ROWTYPE;
  v_wallet public.task_wallets%ROWTYPE;
  v_existing public.digital_product_orders%ROWTYPE;
  v_order_ref text;
  v_new_balance numeric(14,2);
  v_new_spent numeric(14,2);
  v_clean_idem text := NULLIF(trim(COALESCE(_idempotency_key, '')), '');
  v_now timestamptz := now();
BEGIN
  IF v_user_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'code', 'UNAUTHORIZED', 'error', 'Sign in required.');
  END IF;

  SELECT COALESCE(email, '') INTO v_user_email
  FROM auth.users
  WHERE id = v_user_id;

  -- Replay check for explicit idempotency key
  IF v_clean_idem IS NOT NULL THEN
    SELECT * INTO v_existing
    FROM public.digital_product_orders
    WHERE idempotency_key = v_clean_idem
      AND user_id = v_user_id
    LIMIT 1;

    IF FOUND THEN
      RETURN jsonb_build_object(
        'success', true,
        'replayed', true,
        'order_ref', v_existing.order_ref,
        'order_id', v_existing.id,
        'status', v_existing.status,
        'amount_naira', v_existing.amount_naira
      );
    END IF;
  END IF;

  -- Load & validate authoritative product
  SELECT * INTO v_prod
  FROM public.digital_products
  WHERE id = _product_id
  LIMIT 1;

  IF NOT FOUND OR v_prod.status <> 'published' THEN
    RETURN jsonb_build_object('success', false, 'code', 'NOT_AVAILABLE', 'error', 'Digital product is not published or available.');
  END IF;

  IF v_prod.payment_methods = 'paystack_only' THEN
    RETURN jsonb_build_object('success', false, 'code', 'METHOD_DISABLED', 'error', 'Wallet checkout is disabled for this product.');
  END IF;

  -- Prevent accidental double-charge if user already holds a completed purchase
  SELECT * INTO v_existing
  FROM public.digital_product_orders
  WHERE user_id = v_user_id
    AND product_id = _product_id
    AND status = 'completed'
  ORDER BY completed_at DESC NULLS LAST
  LIMIT 1;

  IF FOUND THEN
    RETURN jsonb_build_object(
      'success', true,
      'already_owned', true,
      'order_ref', v_existing.order_ref,
      'order_id', v_existing.id,
      'status', v_existing.status,
      'amount_naira', v_existing.amount_naira
    );
  END IF;

  -- Lock user's Naira task wallet
  SELECT * INTO v_wallet
  FROM public.task_wallets
  WHERE user_id = v_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'success', false,
      'code', 'INSUFFICIENT_BALANCE',
      'error', 'Insufficient wallet balance. Please fund your wallet in Redeem / Wallet Hub.',
      'required_balance', v_prod.price_naira,
      'current_balance', 0,
      'shortfall', v_prod.price_naira
    );
  END IF;

  IF COALESCE(v_wallet.balance, 0) < v_prod.price_naira THEN
    RETURN jsonb_build_object(
      'success', false,
      'code', 'INSUFFICIENT_BALANCE',
      'error', format('Insufficient wallet balance. You have ₦%s but need ₦%s.', v_wallet.balance, v_prod.price_naira),
      'required_balance', v_prod.price_naira,
      'current_balance', v_wallet.balance,
      'shortfall', v_prod.price_naira - v_wallet.balance
    );
  END IF;

  v_new_balance := v_wallet.balance - v_prod.price_naira;
  v_new_spent := COALESCE(v_wallet.total_spent, 0) + v_prod.price_naira;

  UPDATE public.task_wallets
  SET balance = v_new_balance,
      total_spent = v_new_spent,
      updated_at = v_now
  WHERE user_id = v_user_id;

  v_order_ref := 'ord_dgt_' || to_char(v_now, 'YYYYMMDDHH24MISSMS') || '_' || substr(md5(random()::text), 1, 6);

  INSERT INTO public.digital_product_orders (
    order_ref,
    idempotency_key,
    product_id,
    user_id,
    user_email,
    product_title,
    cover_image_url,
    amount_naira,
    payment_method,
    payment_reference,
    status,
    entitled_file_version,
    entitled_storage_type,
    entitled_file_ref,
    entitled_file_name,
    access_instructions,
    created_at,
    completed_at
  )
  VALUES (
    v_order_ref,
    v_clean_idem,
    v_prod.id,
    v_user_id,
    v_user_email,
    v_prod.title,
    v_prod.cover_image_url,
    v_prod.price_naira,
    'wallet',
    'WALLET-' || v_order_ref,
    'completed',
    v_prod.file_version,
    v_prod.storage_type,
    v_prod.file_ref,
    v_prod.file_name,
    v_prod.access_instructions,
    v_now,
    v_now
  )
  RETURNING * INTO v_existing;

  INSERT INTO public.processed_payments (reference, user_id, payment_type, amount, verified_at)
  VALUES ('WALLET-' || v_order_ref, v_user_id, 'digital_product_wallet', v_prod.price_naira, v_now)
  ON CONFLICT (reference) DO NOTHING;

  RETURN jsonb_build_object(
    'success', true,
    'replayed', false,
    'already_owned', false,
    'order_id', v_existing.id,
    'order_ref', v_existing.order_ref,
    'new_balance', v_new_balance,
    'amount_naira', v_prod.price_naira,
    'status', 'completed'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.purchase_digital_product_with_wallet(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.purchase_digital_product_with_wallet(text, text) TO authenticated, service_role;
