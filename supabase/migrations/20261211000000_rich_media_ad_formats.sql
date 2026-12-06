-- Expand public.ads.animation_type and public.ad_events.event_type constraints
-- cleanly for all controlled HTML5 rich media creative templates without touching existing data.

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'ads_animation_type_check'
      AND conrelid = 'public.ads'::regclass
  ) THEN
    ALTER TABLE public.ads DROP CONSTRAINT ads_animation_type_check;
  END IF;

  ALTER TABLE public.ads
    ADD CONSTRAINT ads_animation_type_check
    CHECK (animation_type IN (
      'none',
      'pulse_glow',
      'cube_3d',
      'scratch_reveal',
      'glitter_ad',
      'swipe_deck',
      'drag_drop',
      'shake_reveal',
      'swipe_reveal',
      'spin_wheel',
      'tap_pop',
      'parallax_3d',
      'carousel_3d',
      'mini_game',
      'expandable_banner'
    ));
END $$;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'valid_event_type'
      AND conrelid = 'public.ad_events'::regclass
  ) THEN
    ALTER TABLE public.ad_events DROP CONSTRAINT valid_event_type;
  END IF;

  ALTER TABLE public.ad_events
    ADD CONSTRAINT valid_event_type
    CHECK (event_type IN (
      'click',
      'cta_click',
      'impression',
      'view',
      'scratch_reveal',
      'cube_interaction',
      'glitter_spark',
      'swipe',
      'reveal',
      'wheel_spin',
      'expand',
      'collapse',
      'game_start',
      'game_complete',
      'drag_drop',
      'tap_pop',
      'carousel_spin',
      'parallax_move'
    ));
END $$;
