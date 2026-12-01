ALTER TABLE public.ads
  ADD COLUMN IF NOT EXISTS animation_type TEXT NOT NULL DEFAULT 'none',
  ADD COLUMN IF NOT EXISTS creative_meta JSONB NOT NULL DEFAULT '{}'::jsonb;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'ads_animation_type_check'
      AND conrelid = 'public.ads'::regclass
  ) THEN
    ALTER TABLE public.ads
      ADD CONSTRAINT ads_animation_type_check
      CHECK (animation_type IN ('none', 'pulse_glow', 'cube_3d', 'scratch_reveal'));
  END IF;
END $$;