import businessImg from '@/assets/landing-business.jpg';
import heroImg from '@/assets/images/landing_hero_wa_1793015067993.jpg';
import howItWorks1Img from '@/assets/images/how_it_works_1_1793015068731.jpg';
import howItWorks2Img from '@/assets/images/how_it_works_2_1793015068756.jpg';
import howItWorks3Img from '@/assets/images/how_it_works_3_1793015068688.jpg';
import howItWorks4Img from '@/assets/images/how_it_works_4_1793015086090.jpg';
import stateTargetingImg from '@/assets/images/landing_state_map_1793015085850.jpg';
import promoterTeamImg from '@/assets/images/landing_promoter_team_1793015086506.jpg';
import ctaBannerImg from '@/assets/images/landing_cta_photo_1793015086490.jpg';
import growthFlyerImg from '@/assets/images/flyer_guide_growth_1789298441003.jpg';
import tasksFlyerImg from '@/assets/images/flyer_guide_tasks_1789298456727.jpg';
import bannerAdsFlyerImg from '@/assets/images/flyer_guide_bannerads_1789298482554.jpg';
import syndicateFlyerImg from '@/assets/images/flyer_guide_syndicate_1789298469399.jpg';
import viralGrowthImg from '@/assets/images/viral_growth_banner_1786110948420.jpg';

export type CoreHomepageImageSectionKey =
  | 'hero'
  | 'for_businesses'
  | 'for_people'
  | 'how_it_works'
  | 'state_targeting'
  | 'promoter_network'
  | 'final_cta';

export type ExtraHomepageImageSectionKey =
  | 'how_it_works_2'
  | 'how_it_works_3'
  | 'how_it_works_4'
  | 'feature_community'
  | 'feature_banner_ads'
  | 'feature_wallet'
  | 'feature_marketplace';

export type HomepageImageSectionKey =
  | CoreHomepageImageSectionKey
  | ExtraHomepageImageSectionKey;

export interface HomepageSectionDefinition {
  sectionKey: HomepageImageSectionKey;
  order: number;
  group: 'core' | 'cards';
  sectionLabel: string;
  defaultName: string;
  description: string;
  locationHint: string;
  aspectRatio: string;
  recommendedDimensions: string;
  isCritical: boolean;
  hasBuiltInFallback: boolean;
  defaultImageUrl: string;
  defaultAltText: string;
}

export interface StoredHomepageSectionOverride {
  name: string;
  imageUrl: string;
  storagePath: string | null;
  altText?: string;
  isPublished: boolean;
  updatedAt: string;
  updatedBy?: string | null;
}

export interface ArchivedHomepageAsset {
  id: string;
  sectionKey: HomepageImageSectionKey;
  name: string;
  imageUrl: string;
  storagePath: string;
  archivedAt: string;
  archivedBy?: string | null;
}

export interface HomepageImagesStoredConfig {
  version: 1;
  sections: Partial<Record<HomepageImageSectionKey, StoredHomepageSectionOverride>>;
  unusedAssets?: ArchivedHomepageAsset[];
}

export interface HomepageImageEntry extends HomepageSectionDefinition {
  name: string;
  customImageUrl: string | null;
  storagePath: string | null;
  altText: string;
  activeImageUrl: string;
  isCustomConfigured: boolean;
  isPublished: boolean;
  status: 'published_custom' | 'unpublished_draft' | 'default_fallback';
  updatedAt: string | null;
  updatedBy: string | null;
}

export const ALLOWED_HOMEPAGE_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
]);

export const ALLOWED_HOMEPAGE_IMAGE_EXTENSIONS = new Set([
  'jpg',
  'jpeg',
  'png',
  'webp',
]);

export const MAX_HOMEPAGE_IMAGE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

export const HOMEPAGE_IMAGE_SECTIONS: HomepageSectionDefinition[] = [
  {
    sectionKey: 'hero',
    order: 1,
    group: 'core',
    sectionLabel: 'Homepage Hero Image',
    defaultName: 'Primary Hero Commercial Showcase',
    description:
      'Main featured visual displayed in the above-the-fold Hero section on desktop and mobile.',
    locationHint: 'Hero Section (#home)',
    aspectRatio: '4 / 3',
    recommendedDimensions: '1200 × 900 px',
    isCritical: true,
    hasBuiltInFallback: true,
    defaultImageUrl: heroImg,
    defaultAltText: 'Nigerian small-business owner managing WhatsApp campaign',
  },
  {
    sectionKey: 'for_businesses',
    order: 2,
    group: 'core',
    sectionLabel: 'For Businesses Section',
    defaultName: 'Business Growth Feature Visual',
    description:
      'Featured card visual in the "Your Business Deserves to Be Seen" section for advertisers.',
    locationHint: 'For Businesses Section (#business)',
    aspectRatio: '4 / 3',
    recommendedDimensions: '1024 × 768 px',
    isCritical: true,
    hasBuiltInFallback: true,
    defaultImageUrl: businessImg,
    defaultAltText: 'Grow your business on GGD',
  },
  {
    sectionKey: 'for_people',
    order: 3,
    group: 'core',
    sectionLabel: 'For People Section',
    defaultName: 'Everyday Influence & Credit Tasks Visual',
    description:
      'Visual representing everyday participants earning via Credit Tasks and social influence in the For People section.',
    locationHint: 'For People / Promote & Earn (#promote-earn & #why-us)',
    aspectRatio: '16 / 9',
    recommendedDimensions: '1280 × 720 px',
    isCritical: false,
    hasBuiltInFallback: true,
    defaultImageUrl: tasksFlyerImg,
    defaultAltText: 'Everyday participants completing daily tasks and earning rewards on GGD',
  },
  {
    sectionKey: 'how_it_works',
    order: 4,
    group: 'core',
    sectionLabel: 'How It Works Section',
    defaultName: 'How It Works Process Showcase',
    description:
      'Main visual in the How It Works section (Step 1 card and standard-mode showcase banner).',
    locationHint: 'How It Works Section (#how-it-works)',
    aspectRatio: '16 / 9',
    recommendedDimensions: '1280 × 720 px',
    isCritical: true,
    hasBuiltInFallback: true,
    defaultImageUrl: howItWorks1Img,
    defaultAltText: 'Nigerian business owner selecting campaign on laptop and phone',
  },
  {
    sectionKey: 'state_targeting',
    order: 5,
    group: 'core',
    sectionLabel: 'State Targeting Section',
    defaultName: 'Regional State Targeting Visual',
    description:
      'Featured visual in the Target Customers by Nigerian State section alongside regional distribution details.',
    locationHint: 'State Targeting Section (#targeting)',
    aspectRatio: '16 / 9',
    recommendedDimensions: '1200 × 675 px',
    isCritical: true,
    hasBuiltInFallback: true,
    defaultImageUrl: stateTargetingImg,
    defaultAltText: 'Nigerian business owner planning regional campaign by state',
  },
  {
    sectionKey: 'promoter_network',
    order: 6,
    group: 'core',
    sectionLabel: 'Promoter Network Section',
    defaultName: 'Managed Promoter Network Visual',
    description:
      'Showcase image for the Vetted & Managed Promoter Network section and Syndicate card.',
    locationHint: 'Promoter Network Section (#targeting & #why-us)',
    aspectRatio: '16 / 9',
    recommendedDimensions: '1200 × 675 px',
    isCritical: true,
    hasBuiltInFallback: true,
    defaultImageUrl: promoterTeamImg,
    defaultAltText: 'Vetted team of Nigerian marketing promoters collaborating',
  },
  {
    sectionKey: 'final_cta',
    order: 7,
    group: 'core',
    sectionLabel: 'Final Call-to-Action Section',
    defaultName: 'Closing Call-to-Action Banner',
    description:
      'Full-width background visual behind the closing "Ready to Grow Your Business?" conversion banner.',
    locationHint: 'Final CTA Banner (#contact)',
    aspectRatio: '21 / 9',
    recommendedDimensions: '1600 × 680 px',
    isCritical: true,
    hasBuiltInFallback: true,
    defaultImageUrl: ctaBannerImg,
    defaultAltText: 'Successful Nigerian business owner with smartphone',
  },
  {
    sectionKey: 'how_it_works_2',
    order: 8,
    group: 'cards',
    sectionLabel: 'How It Works — Step 2',
    defaultName: 'Promoter Sharing Step Photo',
    description: 'Visual for Step 2 ("Our Team Promotes Your Business").',
    locationHint: 'How It Works Step 02',
    aspectRatio: '16 / 9',
    recommendedDimensions: '960 × 540 px',
    isCritical: false,
    hasBuiltInFallback: true,
    defaultImageUrl: howItWorks2Img,
    defaultAltText: 'Nigerian promoter posting business flyer to WhatsApp status',
  },
  {
    sectionKey: 'how_it_works_3',
    order: 9,
    group: 'cards',
    sectionLabel: 'How It Works — Step 3',
    defaultName: 'Proof Verification Step Photo',
    description: 'Visual for Step 3 ("We Verify Delivery").',
    locationHint: 'How It Works Step 03',
    aspectRatio: '16 / 9',
    recommendedDimensions: '960 × 540 px',
    isCritical: false,
    hasBuiltInFallback: true,
    defaultImageUrl: howItWorks3Img,
    defaultAltText: 'Digital campaign reviewer verifying screenshot evidence',
  },
  {
    sectionKey: 'how_it_works_4',
    order: 10,
    group: 'cards',
    sectionLabel: 'How It Works — Step 4',
    defaultName: 'Campaign Report Step Photo',
    description: 'Visual for Step 4 ("Review Your Report").',
    locationHint: 'How It Works Step 04',
    aspectRatio: '16 / 9',
    recommendedDimensions: '960 × 540 px',
    isCritical: false,
    hasBuiltInFallback: true,
    defaultImageUrl: howItWorks4Img,
    defaultAltText: 'Nigerian store owner reviewing campaign analytics report',
  },
  {
    sectionKey: 'feature_community',
    order: 11,
    group: 'cards',
    sectionLabel: 'Feature Card — Community Feed',
    defaultName: 'Community & Social Feed Card',
    description: 'Card visual inside the "What GGD Helps You Do" showcase.',
    locationHint: 'What GGD Helps You Do (#why-us)',
    aspectRatio: '16 / 9',
    recommendedDimensions: '960 × 540 px',
    isCritical: false,
    hasBuiltInFallback: true,
    defaultImageUrl: growthFlyerImg,
    defaultAltText: 'Community & Social Feed',
  },
  {
    sectionKey: 'feature_banner_ads',
    order: 12,
    group: 'cards',
    sectionLabel: 'Feature Card — Banner Ads',
    defaultName: 'Banner Ads & Visibility Card',
    description: 'Card visual for Banner Ads in "What GGD Helps You Do".',
    locationHint: 'What GGD Helps You Do (#why-us)',
    aspectRatio: '16 / 9',
    recommendedDimensions: '960 × 540 px',
    isCritical: false,
    hasBuiltInFallback: true,
    defaultImageUrl: bannerAdsFlyerImg,
    defaultAltText: 'Banner Ads & Visibility',
  },
  {
    sectionKey: 'feature_wallet',
    order: 13,
    group: 'cards',
    sectionLabel: 'Feature Card — Wallet & Rewards',
    defaultName: 'Wallet & Cash Rewards Card',
    description: 'Card visual for Wallet & Cash Rewards in "What GGD Helps You Do".',
    locationHint: 'What GGD Helps You Do (#why-us)',
    aspectRatio: '16 / 9',
    recommendedDimensions: '960 × 540 px',
    isCritical: false,
    hasBuiltInFallback: true,
    defaultImageUrl: syndicateFlyerImg,
    defaultAltText: 'Wallet & Cash Rewards',
  },
  {
    sectionKey: 'feature_marketplace',
    order: 14,
    group: 'cards',
    sectionLabel: 'Feature Card — Marketing Apps',
    defaultName: 'Marketing Apps Marketplace Card',
    description: 'Card visual for Marketing Apps Marketplace in "What GGD Helps You Do".',
    locationHint: 'What GGD Helps You Do (#why-us)',
    aspectRatio: '16 / 9',
    recommendedDimensions: '960 × 540 px',
    isCritical: false,
    hasBuiltInFallback: true,
    defaultImageUrl: viralGrowthImg,
    defaultAltText: 'Marketing Apps Marketplace',
  },
];

export const HOMEPAGE_IMAGE_SECTION_MAP: Record<
  HomepageImageSectionKey,
  HomepageSectionDefinition
> = HOMEPAGE_IMAGE_SECTIONS.reduce((acc, item) => {
  acc[item.sectionKey] = item;
  return acc;
}, {} as Record<HomepageImageSectionKey, HomepageSectionDefinition>);

export function isSafeHomepageImageUrl(url?: string | null): boolean {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/')) return !trimmed.startsWith('//');
  if (trimmed.startsWith('https://') || trimmed.startsWith('http://')) return true;
  if (/^data:image\/(jpeg|jpg|png|webp);base64,/i.test(trimmed)) return true;
  return false;
}

export function validateHomepageImageFile(file: {
  name?: string;
  type?: string;
  size?: number;
}): { valid: boolean; error?: string; extension?: string } {
  if (!file) {
    return { valid: false, error: 'Please select an image file.' };
  }

  const size = Number(file.size ?? 0);
  if (size <= 0) {
    return { valid: false, error: 'Selected image file is empty.' };
  }

  if (size > MAX_HOMEPAGE_IMAGE_SIZE_BYTES) {
    const sizeMb = (size / (1024 * 1024)).toFixed(2);
    return {
      valid: false,
      error: `Image is too large (${sizeMb} MB). Maximum allowed size is 5 MB.`,
    };
  }

  const ext = (file.name || '').split('.').pop()?.trim().toLowerCase() || '';
  const mime = (file.type || '').trim().toLowerCase();

  const hasValidMime = mime ? ALLOWED_HOMEPAGE_IMAGE_MIME_TYPES.has(mime) : false;
  const hasValidExt = ALLOWED_HOMEPAGE_IMAGE_EXTENSIONS.has(ext);

  if (!hasValidExt || (mime && !hasValidMime)) {
    return {
      valid: false,
      error: 'Only JPG, JPEG, PNG, and WebP images are supported.',
    };
  }

  return { valid: true, extension: ext };
}

export function parseHomepageImagesConfig(raw?: string | null): HomepageImagesStoredConfig {
  if (!raw || typeof raw !== 'string') {
    return { version: 1, sections: {}, unusedAssets: [] };
  }
  try {
    const parsed = JSON.parse(raw);
    const sections: Partial<Record<HomepageImageSectionKey, StoredHomepageSectionOverride>> = {};
    if (parsed && typeof parsed === 'object' && parsed.sections && typeof parsed.sections === 'object') {
      for (const def of HOMEPAGE_IMAGE_SECTIONS) {
        const entry = parsed.sections[def.sectionKey];
        if (entry && typeof entry === 'object' && isSafeHomepageImageUrl(entry.imageUrl)) {
          sections[def.sectionKey] = {
            name: typeof entry.name === 'string' && entry.name.trim() ? entry.name.trim() : def.defaultName,
            imageUrl: entry.imageUrl.trim(),
            storagePath: typeof entry.storagePath === 'string' && entry.storagePath.trim() ? entry.storagePath.trim() : null,
            altText: typeof entry.altText === 'string' && entry.altText.trim() ? entry.altText.trim() : def.defaultAltText,
            isPublished: entry.isPublished !== false,
            updatedAt: typeof entry.updatedAt === 'string' ? entry.updatedAt : new Date().toISOString(),
            updatedBy: typeof entry.updatedBy === 'string' ? entry.updatedBy : null,
          };
        }
      }
    }

    const unusedAssets: ArchivedHomepageAsset[] = Array.isArray(parsed?.unusedAssets)
      ? parsed.unusedAssets.filter(
          (item: any) =>
            item &&
            typeof item.id === 'string' &&
            typeof item.storagePath === 'string' &&
            isSafeHomepageImageUrl(item.imageUrl)
        )
      : [];

    return { version: 1, sections, unusedAssets };
  } catch {
    return { version: 1, sections: {}, unusedAssets: [] };
  }
}

export function buildHomepageImageEntries(
  config: HomepageImagesStoredConfig
): HomepageImageEntry[] {
  return HOMEPAGE_IMAGE_SECTIONS.map((def) => {
    const override = config.sections?.[def.sectionKey];
    const hasCustom = Boolean(override && isSafeHomepageImageUrl(override.imageUrl));
    const isPublished = hasCustom ? Boolean(override!.isPublished) : true;
    const status: HomepageImageEntry['status'] = hasCustom
      ? isPublished
        ? 'published_custom'
        : 'unpublished_draft'
      : 'default_fallback';

    return {
      ...def,
      name: override?.name || def.defaultName,
      customImageUrl: hasCustom ? override!.imageUrl : null,
      storagePath: override?.storagePath || null,
      altText: override?.altText || def.defaultAltText,
      activeImageUrl: hasCustom && isPublished ? override!.imageUrl : def.defaultImageUrl,
      isCustomConfigured: hasCustom,
      isPublished,
      status,
      updatedAt: override?.updatedAt || null,
      updatedBy: override?.updatedBy || null,
    };
  });
}

export interface ResolvedSectionImage {
  src: string;
  fallbackSrc: string;
  alt: string;
  isCustomPublished: boolean;
}

export function resolveHomepageSectionImage(
  config: HomepageImagesStoredConfig,
  sectionKey: HomepageImageSectionKey
): ResolvedSectionImage {
  const def = HOMEPAGE_IMAGE_SECTION_MAP[sectionKey];
  const override = config.sections?.[sectionKey];
  const isCustomPublished = Boolean(
    override && override.isPublished && isSafeHomepageImageUrl(override.imageUrl)
  );

  return {
    src: isCustomPublished ? override!.imageUrl : def.defaultImageUrl,
    fallbackSrc: def.defaultImageUrl,
    alt: (isCustomPublished ? override?.altText : undefined) || def.defaultAltText,
    isCustomPublished,
  };
}

export function canDeleteHomepageSectionCustomImage(
  entry: Pick<HomepageImageEntry, 'isCustomConfigured' | 'isCritical' | 'hasBuiltInFallback' | 'sectionLabel'>
): { allowed: boolean; effect: 'revert_to_fallback' | 'blocked'; message: string } {
  if (!entry.isCustomConfigured) {
    return {
      allowed: false,
      effect: 'blocked',
      message: `${entry.sectionLabel} is already using its built-in default application image, which is protected from deletion.`,
    };
  }

  if (entry.isCritical && !entry.hasBuiltInFallback) {
    return {
      allowed: false,
      effect: 'blocked',
      message: `${entry.sectionLabel} is a critical homepage section with no fallback image. Upload a replacement before deleting.`,
    };
  }

  return {
    allowed: true,
    effect: 'revert_to_fallback',
    message: entry.isCritical
      ? `Deleting this custom image will remove the uploaded file and restore the built-in default image for ${entry.sectionLabel}.`
      : `Deleting this custom image will remove the uploaded file and revert ${entry.sectionLabel} to its default asset.`,
  };
}
