-- ============================================================================
-- Community Posts Admin Pinning Support
-- ============================================================================

ALTER TABLE public.community_posts
  ADD COLUMN IF NOT EXISTS is_pinned boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS pinned_at timestamptz,
  ADD COLUMN IF NOT EXISTS pinned_by uuid REFERENCES auth.users(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_community_posts_pinned
  ON public.community_posts (is_pinned DESC, pinned_at DESC NULLS LAST, created_at DESC);

-- Ensure admins can update any community post (including pinning/unpinning)
DROP POLICY IF EXISTS "Admin can manage all posts" ON public.community_posts;
CREATE POLICY "Admin can manage all posts" ON public.community_posts
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

-- Dedicated security-definer RPC so admins can pin/unpin any community post
CREATE OR REPLACE FUNCTION public.admin_set_community_post_pinned(
  p_post_id uuid,
  p_pinned boolean DEFAULT true
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_pinned boolean := COALESCE(p_pinned, true);
  v_pinned_at timestamptz := CASE WHEN v_pinned THEN now() ELSE NULL END;
  v_updated_id uuid;
BEGIN
  IF v_uid IS NULL OR NOT public.has_role(v_uid, 'admin') THEN
    RAISE EXCEPTION 'Only administrators can pin or unpin community posts';
  END IF;

  UPDATE public.community_posts
  SET
    is_pinned = v_pinned,
    pinned_at = v_pinned_at,
    pinned_by = CASE WHEN v_pinned THEN v_uid ELSE NULL END
  WHERE id = p_post_id
  RETURNING id INTO v_updated_id;

  IF v_updated_id IS NULL THEN
    RAISE EXCEPTION 'Community post not found';
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'id', v_updated_id,
    'is_pinned', v_pinned,
    'pinned_at', v_pinned_at,
    'pinned_by', CASE WHEN v_pinned THEN v_uid ELSE NULL END
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_set_community_post_pinned(uuid, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_set_community_post_pinned(uuid, boolean) TO authenticated;
