import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import {
  AlertTriangle,
  Archive,
  Check,
  Copy,
  Eye,
  ExternalLink,
  Image as ImageIcon,
  Loader2,
  Monitor,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Smartphone,
  Trash2,
  Upload,
} from 'lucide-react';
import { toast } from 'sonner';
import ggdLogo from '@/assets/ggd-logo.png';
import {
  ArchivedHomepageAsset,
  buildHomepageImageEntries,
  canDeleteHomepageSectionCustomImage,
  HomepageImageEntry,
  HomepageImagesStoredConfig,
  validateHomepageImageFile,
} from '@/lib/homepageImages';
import {
  deleteHomepageSectionCustomImage,
  deleteUnusedHomepageAsset,
  fetchHomepageImagesConfig,
  HOMEPAGE_STORAGE_BUCKET,
  restoreArchivedHomepageAsset,
  saveHomepageSectionImage,
  toggleHomepageSectionPublished,
  updateHomepageSectionMetadata,
} from '@/services/homepageImageService';

type FilterTab = 'core' | 'all' | 'unused';
type ViewportMode = 'desktop' | 'mobile';

const STATUS_LABELS: Record<HomepageImageEntry['status'], string> = {
  published_custom: 'Published (Custom)',
  unpublished_draft: 'Draft (Unpublished)',
  default_fallback: 'Built-in Default',
};

function formatUpdatedTimestamp(iso: string | null): string {
  if (!iso) return 'Built-in baseline';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Recently updated';
  return date.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getSectionPreviewCopy(entry: HomepageImageEntry): {
  kicker: string;
  heading: string;
  body: string;
  cta: string;
} {
  switch (entry.sectionKey) {
    case 'hero':
      return {
        kicker: "Nigeria's Local Advertising Network",
        heading: 'Everyone Has Influence. Every Business Deserves Visibility.',
        body: 'Connect with local customers, communities, and verified promotional networks across Nigeria.',
        cta: 'Advertise Your Business',
      };
    case 'for_businesses':
      return {
        kicker: 'For Growing Businesses',
        heading: 'Your Business Deserves to Be Seen',
        body: 'Create a verified presence, showcase products, and launch targeted GGD campaigns.',
        cta: 'Start Your Business Presence',
      };
    case 'for_people':
      return {
        kicker: 'Two Distinct Channels',
        heading: 'Your Influence Has Value',
        body: 'Take part in available community tasks or verified paid promotional campaigns and earn rewards.',
        cta: 'Explore Credit Tasks',
      };
    case 'how_it_works':
    case 'how_it_works_2':
    case 'how_it_works_3':
    case 'how_it_works_4':
      return {
        kicker: 'Transparent Process',
        heading: 'How It Works',
        body: 'Choose your campaign, deploy verified promoters, verify screenshot proof, and track results.',
        cta: 'Launch Campaign',
      };
    case 'state_targeting':
      return {
        kicker: 'Regional Reach across Nigeria',
        heading: 'Target Customers by Nigerian State',
        body: 'Focus campaigns on active buyers in Lagos, Abuja, Rivers, Oyo, Kano, and nationwide.',
        cta: 'Select Target States',
      };
    case 'promoter_network':
      return {
        kicker: 'Managed Promoter Network',
        heading: 'Vetted & Managed Promoter Team',
        body: 'Verified promoters share your flyers and approved text with authentic local contacts.',
        cta: 'Become a Promoter',
      };
    case 'final_cta':
      return {
        kicker: 'Get Started Today',
        heading: 'Ready to Grow Your Business?',
        body: '10 contacts. 100 contacts. Every connection counts across Nigeria.',
        cta: 'Start Free',
      };
    default:
      return {
        kicker: 'Platform Showcase',
        heading: entry.sectionLabel,
        body: entry.description,
        cta: 'Learn More',
      };
  }
}

const SectionMockPreview: React.FC<{
  entry: HomepageImageEntry;
  imageUrl: string;
  viewport: ViewportMode;
}> = ({ entry, imageUrl, viewport }) => {
  const copy = getSectionPreviewCopy(entry);
  const isFinalCta = entry.sectionKey === 'final_cta';
  const isMobile = viewport === 'mobile';

  return (
    <div
      className={`mx-auto rounded-2xl border border-[#2d2d2d] bg-[#141414] overflow-hidden shadow-xl transition-all duration-300 ${
        isMobile ? 'max-w-[360px]' : 'w-full'
      }`}
    >
      {/* Top Preview Chrome */}
      <div className="flex items-center justify-between px-4 py-2.5 bg-[#e67e22] text-white">
        <div className="flex items-center gap-2">
          <img src={ggdLogo} alt="GGD" className="h-5 w-5 rounded object-contain bg-black/20 p-0.5" />
          <span className="text-xs font-bold tracking-tight">GGD AD NETWORK</span>
        </div>
        <span className="text-[11px] font-medium text-orange-100">
          {isMobile ? 'Mobile View' : 'Desktop View'}
        </span>
      </div>

      {isFinalCta ? (
        <div className="relative overflow-hidden p-6 sm:p-8 text-center">
          <img
            src={imageUrl}
            alt={entry.altText}
            className="absolute inset-0 h-full w-full object-cover object-center"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-black/90 via-black/80 to-black/70" />
          <div className="relative z-10 max-w-lg mx-auto space-y-3 py-4">
            <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#f39c12]">
              {copy.kicker}
            </p>
            <h4 className={`font-black text-white leading-tight ${isMobile ? 'text-xl' : 'text-2xl'}`}>
              {copy.heading}
            </h4>
            <p className="text-xs text-gray-200 leading-relaxed">{copy.body}</p>
            <div className="pt-1">
              <span className="inline-flex items-center px-5 py-2.5 rounded-xl bg-[#e67e22] text-white text-xs font-bold">
                {copy.cta}
              </span>
            </div>
          </div>
        </div>
      ) : (
        <div
          className={`p-5 sm:p-6 grid gap-5 items-center ${
            isMobile ? 'grid-cols-1' : 'md:grid-cols-12'
          }`}
        >
          <div className={`${isMobile ? '' : 'md:col-span-6'} space-y-2.5 text-left`}>
            <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#e67e22]">
              {copy.kicker}
            </p>
            <h4 className={`font-black text-white leading-snug ${isMobile ? 'text-lg' : 'text-xl'}`}>
              {copy.heading}
            </h4>
            <p className="text-xs text-gray-300 leading-relaxed">{copy.body}</p>
            <div className="pt-1">
              <span className="inline-flex items-center px-4 py-2 rounded-lg bg-[#e67e22] text-white text-xs font-bold">
                {copy.cta}
              </span>
            </div>
          </div>
          <div className={`${isMobile ? '' : 'md:col-span-6'}`}>
            <div className="rounded-xl overflow-hidden border border-[#343434] bg-[#1a1a1a]">
              <img
                src={imageUrl}
                alt={entry.altText}
                className={`w-full object-cover object-center ${
                  isMobile ? 'h-44' : 'h-52'
                }`}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export const AdminHomepageImageManager: React.FC = () => {
  const [config, setConfig] = useState<HomepageImagesStoredConfig>({
    version: 1,
    sections: {},
    unusedAssets: [],
  });
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [filterTab, setFilterTab] = useState<FilterTab>('core');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [togglingKey, setTogglingKey] = useState<string | null>(null);

  // Upload / Replace modal state
  const [activeEditEntry, setActiveEditEntry] = useState<HomepageImageEntry | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewObjectUrl, setPreviewObjectUrl] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editAltText, setEditAltText] = useState('');
  const [publishImmediately, setPublishImmediately] = useState(true);
  const [archivePrevious, setArchivePrevious] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number>(0);
  const [savingReplacement, setSavingReplacement] = useState(false);
  const [confirmReplaceOpen, setConfirmReplaceOpen] = useState(false);
  const [modalViewport, setModalViewport] = useState<ViewportMode>('desktop');
  const [fileError, setFileError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Preview modal state
  const [previewEntry, setPreviewEntry] = useState<HomepageImageEntry | null>(null);
  const [previewViewport, setPreviewViewport] = useState<ViewportMode>('desktop');

  // Delete confirmation dialog state
  const [deleteTargetEntry, setDeleteTargetEntry] = useState<HomepageImageEntry | null>(null);
  const [deleteTargetArchived, setDeleteTargetArchived] = useState<ArchivedHomepageAsset | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadConfig = useCallback(async (showSpinner = false) => {
    if (showSpinner) setRefreshing(true);
    try {
      const next = await fetchHomepageImagesConfig();
      setConfig(next);
    } catch (err: any) {
      toast.error(err?.message || 'Could not load homepage images configuration.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadConfig(false);
  }, [loadConfig]);

  useEffect(() => {
    return () => {
      if (previewObjectUrl) {
        URL.revokeObjectURL(previewObjectUrl);
      }
    };
  }, [previewObjectUrl]);

  const entries = useMemo(() => buildHomepageImageEntries(config), [config]);
  const coreEntries = useMemo(() => entries.filter((e) => e.group === 'core'), [entries]);
  const visibleEntries = useMemo(
    () => (filterTab === 'core' ? coreEntries : entries),
    [filterTab, coreEntries, entries]
  );
  const unusedAssets = config.unusedAssets || [];

  const publishedCustomCount = useMemo(
    () => coreEntries.filter((e) => e.status === 'published_custom').length,
    [coreEntries]
  );
  const draftCount = useMemo(
    () => entries.filter((e) => e.status === 'unpublished_draft').length,
    [entries]
  );

  const openUploadOrReplaceModal = (entry: HomepageImageEntry) => {
    if (previewObjectUrl) {
      URL.revokeObjectURL(previewObjectUrl);
      setPreviewObjectUrl(null);
    }
    setActiveEditEntry(entry);
    setSelectedFile(null);
    setFileError(null);
    setEditName(entry.name);
    setEditAltText(entry.altText);
    setPublishImmediately(true);
    setArchivePrevious(false);
    setUploadProgress(0);
    setConfirmReplaceOpen(false);
    setModalViewport('desktop');
  };

  const closeUploadOrReplaceModal = (force = false) => {
    if (savingReplacement && !force) return;
    if (previewObjectUrl) {
      URL.revokeObjectURL(previewObjectUrl);
      setPreviewObjectUrl(null);
    }
    setActiveEditEntry(null);
    setSelectedFile(null);
    setFileError(null);
    setConfirmReplaceOpen(false);
  };

  const handleFileSelected = (file: File | undefined | null) => {
    if (!file) return;
    const validation = validateHomepageImageFile(file);
    if (!validation.valid) {
      setFileError(validation.error || 'Unsupported file');
      toast.error(validation.error || 'Invalid image file.');
      return;
    }

    if (previewObjectUrl) {
      URL.revokeObjectURL(previewObjectUrl);
    }
    const nextUrl = URL.createObjectURL(file);
    setFileError(null);
    setSelectedFile(file);
    setPreviewObjectUrl(nextUrl);
  };

  const executeSaveModal = async () => {
    if (!activeEditEntry) return;

    // Metadata-only update if no new file selected and section already has a custom image
    if (!selectedFile) {
      if (!activeEditEntry.isCustomConfigured) {
        setFileError('Select a JPG, JPEG, PNG, or WebP image file to upload.');
        toast.error('Please select an image file first.');
        return;
      }
      setSavingReplacement(true);
      try {
        const updated = await updateHomepageSectionMetadata(activeEditEntry.sectionKey, {
          name: editName,
          altText: editAltText,
        });
        setConfig(updated);
        toast.success(`Updated details for ${activeEditEntry.sectionLabel}.`);
        setConfirmReplaceOpen(false);
        setActiveEditEntry(null);
      } catch (err: any) {
        toast.error(err?.message || 'Failed to save image details.');
      } finally {
        setSavingReplacement(false);
      }
      return;
    }

    setSavingReplacement(true);
    setUploadProgress(5);
    try {
      const updated = await saveHomepageSectionImage({
        sectionKey: activeEditEntry.sectionKey,
        file: selectedFile,
        name: editName,
        altText: editAltText,
        isPublished: publishImmediately,
        archivePrevious,
        onProgress: (pct) => setUploadProgress(pct),
      });
      setConfig(updated);
      toast.success(
        publishImmediately
          ? `${activeEditEntry.sectionLabel} updated and published to the homepage!`
          : `${activeEditEntry.sectionLabel} uploaded as Draft (existing fallback remains live).`
      );
      setConfirmReplaceOpen(false);
      closeUploadOrReplaceModal(true);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to upload replacement image.');
    } finally {
      setSavingReplacement(false);
    }
  };

  const handleTogglePublished = async (entry: HomepageImageEntry, nextState: boolean) => {
    if (!entry.isCustomConfigured) {
      toast.info('Upload a custom image first before toggling draft/published status.');
      return;
    }
    setTogglingKey(entry.sectionKey);
    try {
      const updated = await toggleHomepageSectionPublished(entry.sectionKey, nextState);
      setConfig(updated);
      toast.success(
        nextState
          ? `${entry.sectionLabel} is now Published on the live homepage.`
          : `${entry.sectionLabel} unpublished — built-in fallback image is active on the homepage.`
      );
    } catch (err: any) {
      toast.error(err?.message || 'Could not update publication status.');
    } finally {
      setTogglingKey(null);
    }
  };

  const handleConfirmDeleteSection = async () => {
    if (!deleteTargetEntry) return;
    setDeleting(true);
    try {
      const updated = await deleteHomepageSectionCustomImage(deleteTargetEntry.sectionKey);
      setConfig(updated);
      toast.success(
        `Removed custom image for ${deleteTargetEntry.sectionLabel} and restored default asset.`
      );
      setDeleteTargetEntry(null);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to delete custom image.');
    } finally {
      setDeleting(false);
    }
  };

  const handleConfirmDeleteArchived = async () => {
    if (!deleteTargetArchived) return;
    setDeleting(true);
    try {
      const updated = await deleteUnusedHomepageAsset(deleteTargetArchived.id);
      setConfig(updated);
      toast.success(`Deleted "${deleteTargetArchived.name}" from storage.`);
      setDeleteTargetArchived(null);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to delete unused asset.');
    } finally {
      setDeleting(false);
    }
  };

  const handleRestoreArchived = async (asset: ArchivedHomepageAsset) => {
    try {
      const updated = await restoreArchivedHomepageAsset(asset, true);
      setConfig(updated);
      toast.success(`Restored "${asset.name}" and published to homepage.`);
    } catch (err: any) {
      toast.error(err?.message || 'Could not restore archived image.');
    }
  };

  const handleCopyUrl = (key: string, url: string) => {
    navigator.clipboard
      ?.writeText(url)
      .then(() => {
        setCopiedKey(key);
        toast.success('Image URL copied');
        setTimeout(() => setCopiedKey(null), 2000);
      })
      .catch(() => {
        toast.error('Unable to copy URL');
      });
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-16">
        <Loader2 className="h-7 w-7 animate-spin text-[#e67e22]" />
      </div>
    );
  }

  return (
    <div className="space-y-6 text-foreground">
      {/* Header & Summary Panel */}
      <div className="rounded-2xl border border-[#2d2d2d] bg-[#161616] text-white p-5 sm:p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <img
              src={ggdLogo}
              alt="GGD Ad Network"
              className="h-11 w-11 rounded-xl border border-[#e67e22]/40 bg-black p-1 object-contain shrink-0"
            />
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs text-[#f39c12] font-semibold">
                <ShieldCheck className="h-4 w-4" />
                <span>Admin-Only Asset Control</span>
                <span aria-hidden="true">·</span>
                <span>Bucket: {HOMEPAGE_STORAGE_BUCKET}</span>
              </div>
              <h2 className="text-xl sm:text-2xl font-black tracking-tight text-white">
                Homepage Image Manager
              </h2>
              <p className="text-xs sm:text-sm text-gray-300 max-w-2xl leading-relaxed">
                Upload, preview, replace, publish, or restore images for each homepage section independently. Built-in fallbacks remain protected whenever a slot has no published custom image.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => window.open('/', '_blank', 'noopener,noreferrer')}
              className="h-10 px-4 rounded-xl border-[#3a3a3a] bg-[#202020] hover:bg-[#2a2a2a] text-white text-xs font-semibold cursor-pointer"
            >
              <ExternalLink className="h-3.5 w-3.5 mr-1.5 text-[#f39c12]" />
              Open Live Homepage
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={refreshing}
              onClick={() => loadConfig(true)}
              className="h-10 px-4 rounded-xl bg-[#e67e22] hover:bg-[#d35400] text-white text-xs font-bold cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 mr-1.5 ${refreshing ? 'animate-spin' : ''}`} />
              Refresh
            </Button>
          </div>
        </div>

        {/* Clean Tabular Summary Bar (Unboxed Typography) */}
        <div className="pt-4 border-t border-[#262626] flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-gray-300 tabular-nums">
            <div>
              <span className="text-gray-400">Core Sections:</span>{' '}
              <span className="font-bold text-white">{coreEntries.length}</span>
            </div>
            <div>
              <span className="text-gray-400">Custom Published:</span>{' '}
              <span className="font-bold text-[#f39c12]">{publishedCustomCount}</span>
            </div>
            <div>
              <span className="text-gray-400">Unpublished Drafts:</span>{' '}
              <span className="font-bold text-white">{draftCount}</span>
            </div>
            <div>
              <span className="text-gray-400">Archived Unused:</span>{' '}
              <span className="font-bold text-white">{unusedAssets.length}</span>
            </div>
          </div>

          {/* Segmented Section Filter */}
          <div className="inline-flex items-center p-1 rounded-xl bg-[#101010] border border-[#2d2d2d]">
            <button
              type="button"
              onClick={() => setFilterTab('core')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                filterTab === 'core'
                  ? 'bg-[#e67e22] text-white'
                  : 'text-gray-400 hover:text-white'
              }`}
            >
              Core Sections ({coreEntries.length})
            </button>
            <button
              type="button"
              onClick={() => setFilterTab('all')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                filterTab === 'all'
                  ? 'bg-[#e67e22] text-white'
                  : 'text-gray-400 hover:text-white'
              }`}
            >
              All Slots ({entries.length})
            </button>
            <button
              type="button"
              onClick={() => setFilterTab('unused')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                filterTab === 'unused'
                  ? 'bg-[#e67e22] text-white'
                  : 'text-gray-400 hover:text-white'
              }`}
            >
              Unused Archive ({unusedAssets.length})
            </button>
          </div>
        </div>
      </div>

      {/* Unused / Archived Media View */}
      {filterTab === 'unused' ? (
        <div className="rounded-2xl border border-border bg-card p-5 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-foreground flex items-center gap-2">
                <Archive className="h-4 w-4 text-[#e67e22]" />
                Archived & Unused Storage Assets
              </h3>
              <p className="text-xs text-muted-foreground mt-0.5">
                Previously replaced images preserved for quick rollback or permanent storage cleanup.
              </p>
            </div>
          </div>

          {unusedAssets.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border p-10 text-center space-y-2">
              <ImageIcon className="h-8 w-8 mx-auto text-muted-foreground/60" />
              <p className="text-sm font-semibold text-foreground">No unused archived images</p>
              <p className="text-xs text-muted-foreground">
                When you replace an image with &ldquo;Archive previous image&rdquo; checked, it appears here until restored or deleted.
              </p>
            </div>
          ) : (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {unusedAssets.map((asset) => (
                <div
                  key={asset.id}
                  className="rounded-xl border border-border bg-[#161616] text-white overflow-hidden flex flex-col"
                >
                  <div className="aspect-video w-full bg-[#0f0f0f] overflow-hidden">
                    <img
                      src={asset.imageUrl}
                      alt={asset.name}
                      className="h-full w-full object-cover"
                      loading="lazy"
                    />
                  </div>
                  <div className="p-4 space-y-3 flex-1 flex flex-col justify-between">
                    <div className="space-y-1">
                      <p className="text-sm font-bold text-white truncate">{asset.name}</p>
                      <div className="text-[11px] text-gray-400 flex items-center gap-1.5 flex-wrap">
                        <span>{asset.sectionKey}</span>
                        <span aria-hidden="true">·</span>
                        <span>{formatUpdatedTimestamp(asset.archivedAt)}</span>
                      </div>
                      <p className="text-[11px] font-mono text-gray-500 truncate">
                        {asset.storagePath}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 pt-2 border-t border-[#262626]">
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => handleRestoreArchived(asset)}
                        className="flex-1 h-9 bg-[#e67e22] hover:bg-[#d35400] text-white text-xs font-bold cursor-pointer"
                      >
                        <RotateCcw className="h-3.5 w-3.5 mr-1.5" />
                        Restore
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => setDeleteTargetArchived(asset)}
                        className="h-9 px-3 border-red-500/40 bg-red-500/10 hover:bg-red-500/20 text-red-400 text-xs font-semibold cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        /* Homepage Sections Manageable Gallery */
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {visibleEntries.map((entry) => {
            const previewUrl = entry.customImageUrl || entry.defaultImageUrl;
            const storageRefText = entry.storagePath
              ? `${HOMEPAGE_STORAGE_BUCKET}/${entry.storagePath}`
              : 'Built-in fallback asset';
            const delCheck = canDeleteHomepageSectionCustomImage(entry);

            return (
              <div
                key={entry.sectionKey}
                data-testid={`homepage-image-card-${entry.sectionKey}`}
                className="rounded-2xl border border-[#2d2d2d] bg-[#161616] text-white overflow-hidden flex flex-col justify-between shadow-lg"
              >
                {/* Image Preview Frame */}
                <div>
                  <div className="relative aspect-[16/10] w-full bg-[#0e0e0e] overflow-hidden border-b border-[#262626]">
                    <img
                      src={previewUrl}
                      alt={entry.altText}
                      className="h-full w-full object-cover object-center"
                      loading="lazy"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent pointer-events-none" />
                    <div className="absolute bottom-3 left-3.5 right-3.5 flex items-center justify-between gap-2 text-xs">
                      <span className="font-bold text-white truncate">
                        {String(entry.order).padStart(2, '0')}. {entry.sectionLabel}
                      </span>
                      <span className="text-[11px] font-mono text-gray-300 shrink-0 tabular-nums">
                        {entry.recommendedDimensions}
                      </span>
                    </div>
                  </div>

                  {/* Metadata Details (Unboxed Typography) */}
                  <div className="p-4 sm:p-5 space-y-3">
                    <div className="space-y-1">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="text-base font-bold text-white leading-snug">
                          {entry.name}
                        </h3>
                      </div>
                      <p className="text-xs text-gray-400 leading-relaxed">
                        {entry.description}
                      </p>
                    </div>

                    <div className="space-y-1.5 pt-2 border-t border-[#242424] text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-gray-400">Section</span>
                        <span className="font-medium text-gray-200 text-right truncate">
                          {entry.locationHint}
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <span className="text-gray-400">Status</span>
                        <span
                          className={`font-semibold ${
                            entry.status === 'published_custom'
                              ? 'text-[#f39c12]'
                              : entry.status === 'unpublished_draft'
                              ? 'text-amber-300'
                              : 'text-gray-300'
                          }`}
                        >
                          {STATUS_LABELS[entry.status]}
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <span className="text-gray-400">Last Updated</span>
                        <span className="text-gray-200 tabular-nums text-right">
                          {formatUpdatedTimestamp(entry.updatedAt)}
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <span className="text-gray-400 shrink-0">Storage Ref</span>
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span
                            title={entry.customImageUrl || storageRefText}
                            className="font-mono text-[11px] text-gray-300 truncate max-w-[180px]"
                          >
                            {storageRefText}
                          </span>
                          <button
                            type="button"
                            aria-label={`Copy URL for ${entry.sectionLabel}`}
                            onClick={() => handleCopyUrl(entry.sectionKey, entry.activeImageUrl)}
                            className="p-1 rounded hover:bg-[#282828] text-gray-400 hover:text-white transition-colors cursor-pointer shrink-0"
                          >
                            {copiedKey === entry.sectionKey ? (
                              <Check className="h-3.5 w-3.5 text-[#f39c12]" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" />
                            )}
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Independent Section Actions */}
                <div className="px-4 sm:px-5 pb-4 sm:pb-5 pt-3 border-t border-[#242424] space-y-3">
                  {entry.isCustomConfigured && (
                    <div className="flex items-center justify-between gap-2 py-1">
                      <span className="text-xs font-medium text-gray-300">
                        Publish on Homepage
                      </span>
                      <Switch
                        checked={entry.isPublished}
                        disabled={togglingKey === entry.sectionKey}
                        aria-label={`Publish ${entry.sectionLabel}`}
                        onCheckedChange={(checked) => handleTogglePublished(entry, checked)}
                      />
                    </div>
                  )}

                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => openUploadOrReplaceModal(entry)}
                      className="flex-1 h-10 bg-[#e67e22] hover:bg-[#d35400] text-white text-xs font-bold rounded-xl cursor-pointer"
                    >
                      <Upload className="h-3.5 w-3.5 mr-1.5" />
                      {entry.isCustomConfigured ? 'Replace' : 'Upload Image'}
                    </Button>

                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setPreviewEntry(entry);
                        setPreviewViewport('desktop');
                      }}
                      className="h-10 px-3.5 border-[#343434] bg-[#202020] hover:bg-[#2c2c2c] text-white text-xs font-semibold rounded-xl cursor-pointer"
                    >
                      <Eye className="h-3.5 w-3.5 mr-1.5 text-[#f39c12]" />
                      Preview
                    </Button>

                    <Button
                      type="button"
                      size="icon"
                      variant="outline"
                      disabled={!delCheck.allowed}
                      title={
                        delCheck.allowed
                          ? `Delete custom image and restore fallback for ${entry.sectionLabel}`
                          : delCheck.message
                      }
                      aria-label={`Delete image for ${entry.sectionLabel}`}
                      onClick={() => setDeleteTargetEntry(entry)}
                      className={`h-10 w-10 rounded-xl shrink-0 cursor-pointer ${
                        delCheck.allowed
                          ? 'border-red-500/40 bg-red-500/10 hover:bg-red-500/20 text-red-400'
                          : 'border-[#2b2b2b] bg-[#1b1b1b] text-gray-600 cursor-not-allowed'
                      }`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Upload / Replace Modal with Side-by-Side Comparison & Viewport Preview */}
      <Dialog
        open={Boolean(activeEditEntry)}
        onOpenChange={(open) => {
          if (!open) closeUploadOrReplaceModal();
        }}
      >
        <DialogContent className="max-w-3xl max-h-[92vh] overflow-y-auto bg-[#161616] border-[#2f2f2f] text-white">
          {activeEditEntry && (
            <>
              <DialogHeader>
                <DialogTitle className="text-lg font-black text-white flex items-center gap-2">
                  <Upload className="h-5 w-5 text-[#e67e22]" />
                  <span>
                    {activeEditEntry.isCustomConfigured ? 'Replace' : 'Upload'} —{' '}
                    {activeEditEntry.sectionLabel}
                  </span>
                </DialogTitle>
                <DialogDescription className="text-xs text-gray-400">
                  Existing homepage visuals remain live until the replacement file uploads and saves cleanly. Supports JPG, JPEG, PNG, and WebP up to 5 MB.
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-5 py-2">
                {/* File Dropzone */}
                <div>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={(e) => {
                      handleFileSelected(e.target.files?.[0]);
                      e.target.value = '';
                    }}
                  />
                  <div
                    onDragOver={(e) => {
                      e.preventDefault();
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      handleFileSelected(e.dataTransfer.files?.[0]);
                    }}
                    className="rounded-xl border border-dashed border-[#444] bg-[#111] p-5 text-center space-y-2.5"
                  >
                    <Upload className="h-6 w-6 mx-auto text-[#f39c12]" />
                    <div className="space-y-1">
                      <p className="text-sm font-semibold text-white">
                        {selectedFile
                          ? `Selected: ${selectedFile.name} (${(selectedFile.size / 1024).toFixed(0)} KB)`
                          : 'Choose an image or drag and drop here'}
                      </p>
                      <p className="text-xs text-gray-400">
                        Recommended size: {activeEditEntry.recommendedDimensions} · JPG, JPEG, PNG, or WebP (max 5 MB)
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={savingReplacement}
                      onClick={() => fileInputRef.current?.click()}
                      className="h-9 px-4 rounded-xl border-[#3c3c3c] bg-[#1e1e1e] hover:bg-[#2a2a2a] text-white text-xs font-semibold cursor-pointer"
                    >
                      Select Image File
                    </Button>
                    {fileError && (
                      <p className="text-xs font-medium text-red-400">{fileError}</p>
                    )}
                  </div>
                </div>

                {/* Current vs Replacement Preview */}
                <div className="grid sm:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <p className="text-xs font-semibold text-gray-400">
                      Current Live Image (Preserved Until Save)
                    </p>
                    <div className="aspect-[16/10] rounded-xl overflow-hidden border border-[#2d2d2d] bg-[#0e0e0e]">
                      <img
                        src={activeEditEntry.activeImageUrl}
                        alt={activeEditEntry.altText}
                        className="h-full w-full object-cover"
                      />
                    </div>
                  </div>
                  <div className="space-y-2">
                    <p className="text-xs font-semibold text-[#f39c12]">
                      {previewObjectUrl ? 'New Replacement Preview' : 'Replacement Slot'}
                    </p>
                    <div className="aspect-[16/10] rounded-xl overflow-hidden border border-[#e67e22]/40 bg-[#0e0e0e] flex items-center justify-center">
                      {previewObjectUrl ? (
                        <img
                          src={previewObjectUrl}
                          alt="New replacement preview"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="text-center px-4 space-y-1">
                          <ImageIcon className="h-6 w-6 mx-auto text-gray-600" />
                          <p className="text-xs text-gray-500">
                            Select a file above to preview here before saving
                          </p>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Live Homepage Section Preview (Desktop / Mobile) */}
                {previewObjectUrl && (
                  <div className="space-y-3 pt-2 border-t border-[#262626]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-gray-300">
                        Section Preview Before Publishing
                      </span>
                      <div className="inline-flex items-center p-1 rounded-lg bg-[#101010] border border-[#2d2d2d]">
                        <button
                          type="button"
                          onClick={() => setModalViewport('desktop')}
                          className={`px-2.5 py-1 rounded text-xs font-medium flex items-center gap-1 cursor-pointer ${
                            modalViewport === 'desktop'
                              ? 'bg-[#e67e22] text-white'
                              : 'text-gray-400 hover:text-white'
                          }`}
                        >
                          <Monitor className="h-3.5 w-3.5" />
                          Desktop
                        </button>
                        <button
                          type="button"
                          onClick={() => setModalViewport('mobile')}
                          className={`px-2.5 py-1 rounded text-xs font-medium flex items-center gap-1 cursor-pointer ${
                            modalViewport === 'mobile'
                              ? 'bg-[#e67e22] text-white'
                              : 'text-gray-400 hover:text-white'
                          }`}
                        >
                          <Smartphone className="h-3.5 w-3.5" />
                          Mobile
                        </button>
                      </div>
                    </div>

                    <SectionMockPreview
                      entry={activeEditEntry}
                      imageUrl={previewObjectUrl}
                      viewport={modalViewport}
                    />
                  </div>
                )}

                {/* Metadata Inputs */}
                <div className="grid sm:grid-cols-2 gap-4 pt-1">
                  <div className="space-y-1.5">
                    <Label htmlFor="homepage-image-name" className="text-xs text-gray-300">
                      Image Name
                    </Label>
                    <Input
                      id="homepage-image-name"
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      placeholder={activeEditEntry.defaultName}
                      className="h-10 bg-[#101010] border-[#333] text-white text-sm rounded-xl"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="homepage-image-alt" className="text-xs text-gray-300">
                      Accessible Alt Description
                    </Label>
                    <Input
                      id="homepage-image-alt"
                      value={editAltText}
                      onChange={(e) => setEditAltText(e.target.value)}
                      placeholder={activeEditEntry.defaultAltText}
                      className="h-10 bg-[#101010] border-[#333] text-white text-sm rounded-xl"
                    />
                  </div>
                </div>

                {/* Publication & Archive Options */}
                <div className="space-y-3 pt-1">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="text-xs font-semibold text-white">Publish Immediately</p>
                      <p className="text-[11px] text-gray-400">
                        Turn off to save as an unpublished draft while keeping the current homepage image active.
                      </p>
                    </div>
                    <Switch
                      checked={publishImmediately}
                      onCheckedChange={setPublishImmediately}
                    />
                  </div>

                  {activeEditEntry.isCustomConfigured && activeEditEntry.storagePath && selectedFile && (
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <p className="text-xs font-semibold text-white">
                          Archive Replaced File in Unused Library
                        </p>
                        <p className="text-[11px] text-gray-400">
                          Keep the previous file available for rollback instead of removing it from storage.
                        </p>
                      </div>
                      <Switch
                        checked={archivePrevious}
                        onCheckedChange={setArchivePrevious}
                      />
                    </div>
                  )}
                </div>

                {/* Upload Progress Indicator */}
                {savingReplacement && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs text-gray-300 tabular-nums">
                      <span>Uploading to {HOMEPAGE_STORAGE_BUCKET} storage...</span>
                      <span className="font-bold text-[#f39c12]">{uploadProgress}%</span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-[#242424] overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-[#e67e22] to-[#f39c12] transition-all duration-200"
                        style={{ width: `${uploadProgress}%` }}
                      />
                    </div>
                  </div>
                )}
              </div>

              <DialogFooter className="gap-2 sm:gap-2">
                <Button
                  type="button"
                  variant="outline"
                  disabled={savingReplacement}
                  onClick={closeUploadOrReplaceModal}
                  className="h-10 px-4 rounded-xl border-[#363636] bg-[#202020] text-white hover:bg-[#2b2b2b] text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  disabled={
                    savingReplacement ||
                    (!selectedFile && !activeEditEntry.isCustomConfigured)
                  }
                  onClick={() => {
                    if (selectedFile && activeEditEntry.isCustomConfigured) {
                      setConfirmReplaceOpen(true);
                    } else {
                      executeSaveModal();
                    }
                  }}
                  className="h-10 px-5 rounded-xl bg-[#e67e22] hover:bg-[#d35400] text-white text-xs font-bold cursor-pointer"
                >
                  {savingReplacement ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                      Saving...
                    </>
                  ) : selectedFile ? (
                    activeEditEntry.isCustomConfigured
                      ? 'Continue to Replace'
                      : 'Upload & Save'
                  ) : (
                    'Save Details'
                  )}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Explicit Confirmation Before Replacing Active Homepage Image */}
      <AlertDialog open={confirmReplaceOpen} onOpenChange={setConfirmReplaceOpen}>
        <AlertDialogContent className="bg-[#161616] border-[#2f2f2f] text-white">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-base font-black text-white">
              Confirm Homepage Image Replacement
            </AlertDialogTitle>
            <AlertDialogDescription className="text-xs text-gray-300 leading-relaxed">
              This will upload your new image to storage and update{' '}
              <strong className="text-white">{activeEditEntry?.sectionLabel}</strong>
              {publishImmediately
                ? ' on the live homepage immediately.'
                : ' as an unpublished draft.'}{' '}
              The previous image remains safe until the upload and save finish cleanly.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel
              disabled={savingReplacement}
              className="border-[#363636] bg-[#202020] text-white hover:bg-[#2b2b2b] text-xs"
            >
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={savingReplacement}
              onClick={(e) => {
                e.preventDefault();
                executeSaveModal();
              }}
              className="bg-[#e67e22] hover:bg-[#d35400] text-white text-xs font-bold"
            >
              {savingReplacement ? 'Replacing...' : 'Confirm Replacement'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Full Section Desktop / Mobile Preview Modal */}
      <Dialog
        open={Boolean(previewEntry)}
        onOpenChange={(open) => {
          if (!open) setPreviewEntry(null);
        }}
      >
        <DialogContent className="max-w-4xl max-h-[92vh] overflow-y-auto bg-[#161616] border-[#2f2f2f] text-white">
          {previewEntry && (
            <>
              <DialogHeader>
                <DialogTitle className="text-lg font-black text-white flex items-center justify-between gap-3">
                  <span>{previewEntry.sectionLabel} — Section Preview</span>
                </DialogTitle>
                <DialogDescription className="text-xs text-gray-400">
                  Switch between desktop and mobile frames to inspect cropping, readability, and proportions.
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="text-xs text-gray-300">
                    <span>{STATUS_LABELS[previewEntry.status]}</span>
                    <span className="mx-2 text-gray-500">·</span>
                    <span>{previewEntry.locationHint}</span>
                  </div>

                  <div className="inline-flex items-center p-1 rounded-xl bg-[#101010] border border-[#2d2d2d]">
                    <button
                      type="button"
                      onClick={() => setPreviewViewport('desktop')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                        previewViewport === 'desktop'
                          ? 'bg-[#e67e22] text-white'
                          : 'text-gray-400 hover:text-white'
                      }`}
                    >
                      <Monitor className="h-3.5 w-3.5" />
                      Desktop
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewViewport('mobile')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                        previewViewport === 'mobile'
                          ? 'bg-[#e67e22] text-white'
                          : 'text-gray-400 hover:text-white'
                      }`}
                    >
                      <Smartphone className="h-3.5 w-3.5" />
                      Mobile
                    </button>
                  </div>
                </div>

                <SectionMockPreview
                  entry={previewEntry}
                  imageUrl={previewEntry.customImageUrl || previewEntry.defaultImageUrl}
                  viewport={previewViewport}
                />
              </div>

              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setPreviewEntry(null)}
                  className="h-9 px-4 rounded-xl border-[#363636] bg-[#202020] text-white hover:bg-[#2b2b2b] text-xs font-semibold cursor-pointer"
                >
                  Close
                </Button>
                <Button
                  type="button"
                  onClick={() => {
                    const target = previewEntry;
                    setPreviewEntry(null);
                    openUploadOrReplaceModal(target);
                  }}
                  className="h-9 px-4 rounded-xl bg-[#e67e22] hover:bg-[#d35400] text-white text-xs font-bold cursor-pointer"
                >
                  <Upload className="h-3.5 w-3.5 mr-1.5" />
                  Replace Image
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Dialog (Section Custom Image -> Safe Fallback Restore) */}
      <AlertDialog
        open={Boolean(deleteTargetEntry)}
        onOpenChange={(open) => {
          if (!open && !deleting) setDeleteTargetEntry(null);
        }}
      >
        <AlertDialogContent className="bg-[#161616] border-[#2f2f2f] text-white">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-base font-black text-white flex items-center gap-2">
              <AlertTriangle className="h-5 w-5 text-red-400" />
              Delete Custom Image &amp; Restore Default?
            </AlertDialogTitle>
            <AlertDialogDescription className="text-xs text-gray-300 leading-relaxed">
              {deleteTargetEntry
                ? canDeleteHomepageSectionCustomImage(deleteTargetEntry).message
                : ''}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel
              disabled={deleting}
              className="border-[#363636] bg-[#202020] text-white hover:bg-[#2b2b2b] text-xs"
            >
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={deleting}
              onClick={(e) => {
                e.preventDefault();
                handleConfirmDeleteSection();
              }}
              className="bg-red-600 hover:bg-red-700 text-white text-xs font-bold"
            >
              {deleting ? 'Deleting...' : 'Delete & Restore Default'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Delete Confirmation Dialog (Unused Archived Asset) */}
      <AlertDialog
        open={Boolean(deleteTargetArchived)}
        onOpenChange={(open) => {
          if (!open && !deleting) setDeleteTargetArchived(null);
        }}
      >
        <AlertDialogContent className="bg-[#161616] border-[#2f2f2f] text-white">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-base font-black text-white">
              Permanently Delete Archived Image?
            </AlertDialogTitle>
            <AlertDialogDescription className="text-xs text-gray-300 leading-relaxed">
              This will permanently remove &ldquo;{deleteTargetArchived?.name}&rdquo; from{' '}
              <span className="font-mono">{HOMEPAGE_STORAGE_BUCKET}</span> storage. This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel
              disabled={deleting}
              className="border-[#363636] bg-[#202020] text-white hover:bg-[#2b2b2b] text-xs"
            >
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={deleting}
              onClick={(e) => {
                e.preventDefault();
                handleConfirmDeleteArchived();
              }}
              className="bg-red-600 hover:bg-red-700 text-white text-xs font-bold"
            >
              {deleting ? 'Deleting...' : 'Delete Permanently'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

export default AdminHomepageImageManager;
