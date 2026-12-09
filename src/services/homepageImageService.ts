import {
  supabase,
  SUPABASE_PUBLISHABLE_KEY,
  SUPABASE_URL,
} from '@/integrations/supabase/client';
import { safeStorage } from '@/utils/safeStorage';
import {
  ArchivedHomepageAsset,
  canDeleteHomepageSectionCustomImage,
  HOMEPAGE_IMAGE_SECTION_MAP,
  HomepageImageSectionKey,
  HomepageImagesStoredConfig,
  isSafeHomepageImageUrl,
  parseHomepageImagesConfig,
  validateHomepageImageFile,
} from '@/lib/homepageImages';

export const HOMEPAGE_IMAGES_SETTINGS_KEY = 'homepage_images_config';
export const HOMEPAGE_STORAGE_BUCKET = 'slide-images';
export const HOMEPAGE_STORAGE_PREFIX = 'homepage';
export const HOMEPAGE_IMAGES_CACHE_KEY = 'ggd_homepage_images_cache_v1';
export const HOMEPAGE_IMAGES_UPDATED_EVENT = 'ggd-homepage-images-updated';

export interface VerifiedAdminContext {
  userId: string;
  email: string | null;
  accessToken: string;
}

export function getCachedHomepageImagesConfig(): HomepageImagesStoredConfig {
  try {
    const raw = safeStorage.getItem(HOMEPAGE_IMAGES_CACHE_KEY);
    return parseHomepageImagesConfig(raw);
  } catch {
    return { version: 1, sections: {}, unusedAssets: [] };
  }
}

export function cacheHomepageImagesConfig(config: HomepageImagesStoredConfig): void {
  try {
    safeStorage.setItem(HOMEPAGE_IMAGES_CACHE_KEY, JSON.stringify(config));
  } catch {
    // Non-fatal storage quota fallback
  }
}

export function notifyHomepageImagesUpdated(config: HomepageImagesStoredConfig): void {
  cacheHomepageImagesConfig(config);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent(HOMEPAGE_IMAGES_UPDATED_EVENT, { detail: config })
    );
  }
}

export async function verifyHomepageAdminAuthorization(): Promise<VerifiedAdminContext> {
  const {
    data: { session },
    error: sessionErr,
  } = await supabase.auth.getSession();

  if (sessionErr || !session?.user || !session.access_token) {
    throw new Error('Administrator authentication is required to manage homepage images.');
  }

  const { data: roles, error: roleErr } = await supabase
    .from('user_roles')
    .select('role')
    .eq('user_id', session.user.id);

  if (roleErr) {
    throw new Error('Could not verify administrator permissions: ' + roleErr.message);
  }

  const isAdmin = Boolean(roles?.some((r) => r.role === 'admin'));
  if (!isAdmin) {
    throw new Error('Access denied. Only authorized administrators can manage homepage images.');
  }

  return {
    userId: session.user.id,
    email: session.user.email || null,
    accessToken: session.access_token,
  };
}

export async function fetchHomepageImagesConfig(): Promise<HomepageImagesStoredConfig> {
  const { data, error } = await supabase
    .from('app_settings')
    .select('value')
    .eq('key', HOMEPAGE_IMAGES_SETTINGS_KEY)
    .maybeSingle();

  if (error) {
    console.warn('Error fetching homepage_images_config:', error);
    return getCachedHomepageImagesConfig();
  }

  const parsed = parseHomepageImagesConfig(data?.value || null);
  cacheHomepageImagesConfig(parsed);
  return parsed;
}

async function persistHomepageImagesConfig(
  config: HomepageImagesStoredConfig
): Promise<HomepageImagesStoredConfig> {
  const serialized = JSON.stringify({
    version: 1,
    sections: config.sections || {},
    unusedAssets: (config.unusedAssets || []).slice(0, 30),
  });

  const { error } = await supabase.from('app_settings').upsert(
    {
      key: HOMEPAGE_IMAGES_SETTINGS_KEY,
      value: serialized,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'key' }
  );

  if (error) {
    throw new Error('Failed to save homepage image configuration: ' + error.message);
  }

  notifyHomepageImagesUpdated(config);
  return config;
}

function encodeStoragePath(path: string): string {
  return path
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
}

async function uploadFileWithXhrProgress(
  storagePath: string,
  file: File,
  accessToken: string,
  onProgress?: (pct: number) => void
): Promise<void> {
  if (typeof XMLHttpRequest === 'undefined') {
    const { error } = await supabase.storage
      .from(HOMEPAGE_STORAGE_BUCKET)
      .upload(storagePath, file, {
        upsert: false,
        contentType: file.type,
        cacheControl: '3600',
      });
    if (error) throw new Error(error.message || 'Storage upload failed');
    onProgress?.(100);
    return;
  }

  const endpoint = `${SUPABASE_URL.replace(/\/+$/, '')}/storage/v1/object/${HOMEPAGE_STORAGE_BUCKET}/${encodeStoragePath(storagePath)}`;

  await new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', endpoint, true);
    xhr.setRequestHeader('Authorization', `Bearer ${accessToken}`);
    xhr.setRequestHeader('apikey', SUPABASE_PUBLISHABLE_KEY);
    xhr.setRequestHeader('x-upsert', 'false');
    xhr.setRequestHeader('cache-control', 'max-age=3600');
    if (file.type) {
      xhr.setRequestHeader('Content-Type', file.type);
    }

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        const pct = Math.min(99, Math.max(5, Math.round((event.loaded / event.total) * 100)));
        onProgress?.(pct);
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress?.(100);
        resolve();
      } else {
        let msg = `Storage upload failed (${xhr.status})`;
        try {
          const parsed = JSON.parse(xhr.responseText || '{}');
          if (parsed?.message || parsed?.error) {
            msg = parsed.message || parsed.error;
          }
        } catch {
          // ignore parse failure
        }
        reject(new Error(msg));
      }
    };

    xhr.onerror = () => reject(new Error('Network error while uploading image to storage.'));
    xhr.onabort = () => reject(new Error('Image upload was cancelled.'));
    xhr.send(file);
  });
}

export async function uploadHomepageImageToStorage(
  sectionKey: HomepageImageSectionKey,
  file: File,
  onProgress?: (percent: number) => void
): Promise<{ publicUrl: string; storagePath: string; admin: VerifiedAdminContext }> {
  const validation = validateHomepageImageFile(file);
  if (!validation.valid) {
    throw new Error(validation.error || 'Invalid image file.');
  }

  const admin = await verifyHomepageAdminAuthorization();
  const ext = validation.extension || 'jpg';
  const rand = Math.random().toString(36).slice(2, 8);
  const storagePath = `${HOMEPAGE_STORAGE_PREFIX}/${sectionKey}/${Date.now()}_${rand}.${ext}`;

  onProgress?.(5);
  await uploadFileWithXhrProgress(storagePath, file, admin.accessToken, onProgress);

  const {
    data: { publicUrl },
  } = supabase.storage.from(HOMEPAGE_STORAGE_BUCKET).getPublicUrl(storagePath);

  if (!publicUrl || !isSafeHomepageImageUrl(publicUrl)) {
    throw new Error('Could not obtain a valid public URL for the uploaded image.');
  }

  return { publicUrl, storagePath, admin };
}

function isStoragePathStillReferenced(
  config: HomepageImagesStoredConfig,
  storagePath: string
): boolean {
  const inSections = Object.values(config.sections || {}).some(
    (s) => s?.storagePath === storagePath
  );
  const inUnused = (config.unusedAssets || []).some(
    (a) => a.storagePath === storagePath
  );
  return inSections || inUnused;
}

async function safelyRemoveObsoleteStorageFile(
  config: HomepageImagesStoredConfig,
  storagePath?: string | null
): Promise<void> {
  if (!storagePath || !storagePath.startsWith(`${HOMEPAGE_STORAGE_PREFIX}/`)) {
    return;
  }
  if (isStoragePathStillReferenced(config, storagePath)) {
    return;
  }
  try {
    await supabase.storage.from(HOMEPAGE_STORAGE_BUCKET).remove([storagePath]);
  } catch (err) {
    console.warn('Non-fatal obsolete homepage storage cleanup note:', err);
  }
}

export interface SaveHomepageImageInput {
  sectionKey: HomepageImageSectionKey;
  file?: File;
  imageUrl?: string;
  storagePath?: string | null;
  name: string;
  altText: string;
  isPublished: boolean;
  archivePrevious?: boolean;
  onProgress?: (percent: number) => void;
}

export async function saveHomepageSectionImage(
  input: SaveHomepageImageInput
): Promise<HomepageImagesStoredConfig> {
  const admin = await verifyHomepageAdminAuthorization();
  const def = HOMEPAGE_IMAGE_SECTION_MAP[input.sectionKey];
  if (!def) {
    throw new Error('Unknown homepage section.');
  }

  // Step 1: Upload new image FIRST (preserving old image intact until upload + DB write succeed)
  let nextUrl = input.imageUrl?.trim() || '';
  let nextStoragePath = input.storagePath ?? null;

  if (input.file) {
    const uploaded = await uploadHomepageImageToStorage(
      input.sectionKey,
      input.file,
      input.onProgress
    );
    nextUrl = uploaded.publicUrl;
    nextStoragePath = uploaded.storagePath;
  }

  if (!isSafeHomepageImageUrl(nextUrl)) {
    throw new Error('Please upload or provide a valid JPG, PNG, or WebP image.');
  }

  // Step 2: Re-read latest config so updates to this section never overwrite other sections
  const latestConfig = await fetchHomepageImagesConfig();
  const previousOverride = latestConfig.sections?.[input.sectionKey];
  const now = new Date().toISOString();

  const nextUnused = [...(latestConfig.unusedAssets || [])];
  if (
    input.archivePrevious &&
    previousOverride?.imageUrl &&
    previousOverride.storagePath &&
    previousOverride.storagePath !== nextStoragePath
  ) {
    nextUnused.unshift({
      id: `archived_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      sectionKey: input.sectionKey,
      name: previousOverride.name || def.defaultName,
      imageUrl: previousOverride.imageUrl,
      storagePath: previousOverride.storagePath,
      archivedAt: now,
      archivedBy: admin.email,
    });
  }

  const nextConfig: HomepageImagesStoredConfig = {
    version: 1,
    sections: {
      ...(latestConfig.sections || {}),
      [input.sectionKey]: {
        name: input.name.trim() || def.defaultName,
        imageUrl: nextUrl,
        storagePath: nextStoragePath,
        altText: input.altText.trim() || def.defaultAltText,
        isPublished: Boolean(input.isPublished),
        updatedAt: now,
        updatedBy: admin.email || admin.userId,
      },
    },
    unusedAssets: nextUnused.slice(0, 30),
  };

  // Step 3: Save new record cleanly to database BEFORE touching old storage file
  await persistHomepageImagesConfig(nextConfig);

  // Step 4: Clean up replaced storage file only if not archived and no longer referenced
  if (
    !input.archivePrevious &&
    previousOverride?.storagePath &&
    previousOverride.storagePath !== nextStoragePath
  ) {
    await safelyRemoveObsoleteStorageFile(nextConfig, previousOverride.storagePath);
  }

  return nextConfig;
}

export async function toggleHomepageSectionPublished(
  sectionKey: HomepageImageSectionKey,
  isPublished: boolean
): Promise<HomepageImagesStoredConfig> {
  const admin = await verifyHomepageAdminAuthorization();
  const latest = await fetchHomepageImagesConfig();
  const existing = latest.sections?.[sectionKey];

  if (!existing) {
    throw new Error('Upload a custom image for this section before changing publication status.');
  }

  const nextConfig: HomepageImagesStoredConfig = {
    ...latest,
    sections: {
      ...(latest.sections || {}),
      [sectionKey]: {
        ...existing,
        isPublished,
        updatedAt: new Date().toISOString(),
        updatedBy: admin.email || admin.userId,
      },
    },
  };

  return persistHomepageImagesConfig(nextConfig);
}

export async function updateHomepageSectionMetadata(
  sectionKey: HomepageImageSectionKey,
  updates: { name: string; altText: string }
): Promise<HomepageImagesStoredConfig> {
  const admin = await verifyHomepageAdminAuthorization();
  const def = HOMEPAGE_IMAGE_SECTION_MAP[sectionKey];
  const latest = await fetchHomepageImagesConfig();
  const existing = latest.sections?.[sectionKey];

  if (!existing) {
    throw new Error('Upload a custom image first before editing section metadata.');
  }

  const nextConfig: HomepageImagesStoredConfig = {
    ...latest,
    sections: {
      ...(latest.sections || {}),
      [sectionKey]: {
        ...existing,
        name: updates.name.trim() || def.defaultName,
        altText: updates.altText.trim() || def.defaultAltText,
        updatedAt: new Date().toISOString(),
        updatedBy: admin.email || admin.userId,
      },
    },
  };

  return persistHomepageImagesConfig(nextConfig);
}

export async function deleteHomepageSectionCustomImage(
  sectionKey: HomepageImageSectionKey
): Promise<HomepageImagesStoredConfig> {
  await verifyHomepageAdminAuthorization();
  const def = HOMEPAGE_IMAGE_SECTION_MAP[sectionKey];
  const latest = await fetchHomepageImagesConfig();
  const existing = latest.sections?.[sectionKey];

  const guard = canDeleteHomepageSectionCustomImage({
    isCustomConfigured: Boolean(existing),
    isCritical: def.isCritical,
    hasBuiltInFallback: def.hasBuiltInFallback,
    sectionLabel: def.sectionLabel,
  });

  if (!guard.allowed) {
    throw new Error(guard.message);
  }

  const nextSections = { ...(latest.sections || {}) };
  delete nextSections[sectionKey];

  const nextConfig: HomepageImagesStoredConfig = {
    ...latest,
    sections: nextSections,
  };

  await persistHomepageImagesConfig(nextConfig);
  await safelyRemoveObsoleteStorageFile(nextConfig, existing?.storagePath);
  return nextConfig;
}

export async function restoreArchivedHomepageAsset(
  asset: ArchivedHomepageAsset,
  publishImmediately = true
): Promise<HomepageImagesStoredConfig> {
  const admin = await verifyHomepageAdminAuthorization();
  const latest = await fetchHomepageImagesConfig();
  const previousOverride = latest.sections?.[asset.sectionKey];
  const now = new Date().toISOString();

  const remainingUnused = (latest.unusedAssets || []).filter((a) => a.id !== asset.id);
  if (
    previousOverride?.storagePath &&
    previousOverride.storagePath !== asset.storagePath
  ) {
    remainingUnused.unshift({
      id: `archived_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      sectionKey: asset.sectionKey,
      name: previousOverride.name,
      imageUrl: previousOverride.imageUrl,
      storagePath: previousOverride.storagePath,
      archivedAt: now,
      archivedBy: admin.email,
    });
  }

  const nextConfig: HomepageImagesStoredConfig = {
    version: 1,
    sections: {
      ...(latest.sections || {}),
      [asset.sectionKey]: {
        name: asset.name,
        imageUrl: asset.imageUrl,
        storagePath: asset.storagePath,
        altText: HOMEPAGE_IMAGE_SECTION_MAP[asset.sectionKey]?.defaultAltText || asset.name,
        isPublished: publishImmediately,
        updatedAt: now,
        updatedBy: admin.email || admin.userId,
      },
    },
    unusedAssets: remainingUnused.slice(0, 30),
  };

  return persistHomepageImagesConfig(nextConfig);
}

export async function deleteUnusedHomepageAsset(
  assetId: string
): Promise<HomepageImagesStoredConfig> {
  await verifyHomepageAdminAuthorization();
  const latest = await fetchHomepageImagesConfig();
  const target = (latest.unusedAssets || []).find((a) => a.id === assetId);

  const nextConfig: HomepageImagesStoredConfig = {
    ...latest,
    unusedAssets: (latest.unusedAssets || []).filter((a) => a.id !== assetId),
  };

  await persistHomepageImagesConfig(nextConfig);
  await safelyRemoveObsoleteStorageFile(nextConfig, target?.storagePath);
  return nextConfig;
}
