import { useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import {
  HomepageImageSectionKey,
  HomepageImagesStoredConfig,
  parseHomepageImagesConfig,
  ResolvedSectionImage,
  resolveHomepageSectionImage,
} from '@/lib/homepageImages';
import {
  fetchHomepageImagesConfig,
  getCachedHomepageImagesConfig,
  HOMEPAGE_IMAGES_SETTINGS_KEY,
  HOMEPAGE_IMAGES_UPDATED_EVENT,
} from '@/services/homepageImageService';

export function useHomepageImages() {
  const [config, setConfig] = useState<HomepageImagesStoredConfig>(() =>
    getCachedHomepageImagesConfig()
  );
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let mounted = true;

    fetchHomepageImagesConfig()
      .then((fresh) => {
        if (mounted) {
          setConfig(fresh);
          setLoaded(true);
        }
      })
      .catch(() => {
        if (mounted) setLoaded(true);
      });

    const handleLocalUpdate = (event: Event) => {
      const detail = (event as CustomEvent<HomepageImagesStoredConfig>).detail;
      if (detail && mounted) {
        setConfig(detail);
      } else if (mounted) {
        fetchHomepageImagesConfig().then((fresh) => {
          if (mounted) setConfig(fresh);
        });
      }
    };

    window.addEventListener(HOMEPAGE_IMAGES_UPDATED_EVENT, handleLocalUpdate);

    const channel = supabase
      .channel('homepage-images-realtime')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'app_settings',
          filter: `key=eq.${HOMEPAGE_IMAGES_SETTINGS_KEY}`,
        },
        (payload: any) => {
          if (!mounted) return;
          const nextRaw = payload?.new?.value;
          if (typeof nextRaw === 'string') {
            setConfig(parseHomepageImagesConfig(nextRaw));
          } else {
            fetchHomepageImagesConfig().then((fresh) => {
              if (mounted) setConfig(fresh);
            });
          }
        }
      )
      .subscribe();

    return () => {
      mounted = false;
      window.removeEventListener(HOMEPAGE_IMAGES_UPDATED_EVENT, handleLocalUpdate);
      try {
        supabase.removeChannel(channel);
      } catch {
        // Ignore cleanup errors
      }
    };
  }, []);

  const getImage = (sectionKey: HomepageImageSectionKey): ResolvedSectionImage =>
    resolveHomepageSectionImage(config, sectionKey);

  return {
    config,
    loaded,
    getImage,
  };
}
