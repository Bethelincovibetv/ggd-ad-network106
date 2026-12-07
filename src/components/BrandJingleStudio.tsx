import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Building2,
  Check,
  Cloud,
  Copy,
  Download,
  Loader2,
  Mic,
  Music,
  Play,
  Radio,
  RefreshCw,
  Sliders,
  Sparkles,
  SwitchCamera,
  Trash2,
  Upload,
  Volume2,
  Wand2,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { supabase } from '@/integrations/supabase/client';
import { getSupabaseAuthHeaders } from '@/lib/supabaseAuthHeaders';
import {
  setBatchFeatureTogglesLocally,
  useFeatureToggles,
} from '@/hooks/useFeatureToggles';
import {
  FEATURE_LEGACY_ALIASES,
  FEATURE_NAV_KEYS,
  FEATURE_REGISTRY_MAP,
  MENU_TOGGLE_MAP,
} from '@/lib/featureRegistry';
import {
  BusinessInfoForJingle,
  extractBusinessContextForJingle,
  JingleStyleId,
  NIGERIAN_DIALECT_OPTIONS,
  NIGERIAN_JINGLE_STYLES,
  NigerianDialectId,
  PRESENTER_VOICES,
  renderNigerianJingleMix,
} from '@/lib/nigerianBeatSynth';
import {
  deleteBrandJingleFromFirebase,
  fetchBrandJinglesFromFirebase,
  fetchFirebaseBackgroundMusic,
  FirebaseBackgroundMusicTrack,
  saveBackgroundMusicToFirebase,
  saveBrandJingleToFirebase,
} from '@/services/firebaseMediaService';
import { ensureFirebaseAuth, getFirebaseEnvironmentInfo } from '@/lib/firebase';

interface BrandJingleStudioProps {
  isAdminView?: boolean;
  onNavigate?: (tab: string) => void;
}

interface SavedJingleHistoryItem {
  id: string;
  title: string;
  businessName: string;
  hookLine: string;
  spokenScript: string;
  whatsappCaption: string;
  styleId: JingleStyleId;
  dialect: NigerianDialectId;
  bpm: number;
  durationSec: number;
  createdAt: string;
  vocalBase64?: string;
  mixUrl?: string;
  vocalUrl?: string;
  instrumentalUrl?: string;
  mixStoragePath?: string;
  vocalStoragePath?: string;
  instrumentalStoragePath?: string;
  firebaseSynced?: boolean;
}

interface DirectoryBrandOption {
  id: string;
  user_id?: string;
  business_name: string;
  description?: string | null;
  category_id?: string | null;
  state?: string | null;
  address?: string | null;
  phone_number?: string | null;
  whatsapp_link?: string | null;
  website_link?: string | null;
}

const HISTORY_STORAGE_KEY = 'ggd_nigerian_jingle_history_v1';

const DEFAULT_BRAND_FORM: BusinessInfoForJingle = {
  businessName: '',
  category: '',
  cityOrState: 'Lagos, Nigeria',
  productsSummary: '',
  promoOffer: '',
  tagline: '',
  phoneOrWhatsapp: '',
  website: '',
};

export const BrandJingleStudio: React.FC<BrandJingleStudioProps> = ({
  isAdminView = false,
  onNavigate,
}) => {
  const { isEnabled } = useFeatureToggles();
  const publicEnabled = isEnabled('brand_jingle_studio');

  const [loadingProfile, setLoadingProfile] = useState(true);
  const [userId, setUserId] = useState<string | null>(null);
  const [isAdminUser, setIsAdminUser] = useState(isAdminView);
  const [togglingAccess, setTogglingAccess] = useState(false);

  const [brandInfo, setBrandInfo] = useState<BusinessInfoForJingle>(DEFAULT_BRAND_FORM);
  const [userListings, setUserListings] = useState<
    Array<{ id: string; title: string; price?: number; listing_type?: string }>
  >([]);
  const [categories, setCategories] = useState<Array<{ id: string; name: string }>>([]);
  const [adminBrands, setAdminBrands] = useState<DirectoryBrandOption[]>([]);
  const [selectedAdminBrandId, setSelectedAdminBrandId] = useState<string>('own');

  // Creative studio settings
  const [styleId, setStyleId] = useState<JingleStyleId>('afrobeats');
  const [dialect, setDialect] = useState<NigerianDialectId>('pidgin_hype');
  const [durationMode, setDurationMode] = useState<'15s' | '30s'>('30s');
  const [speakerMode, setSpeakerMode] = useState<'single' | 'dual'>('single');
  const [voiceName, setVoiceName] = useState<string>('Kore');
  const [coHostVoiceName, setCoHostVoiceName] = useState<string>('Puck');
  const [bpm, setBpm] = useState<number>(106);
  const [beatGain, setBeatGain] = useState<number>(0.58);
  const [vocalGain, setVocalGain] = useState<number>(1.05);

  // Script & produced audio state
  const [jingleTitle, setJingleTitle] = useState('');
  const [hookLine, setHookLine] = useState('');
  const [spokenScript, setSpokenScript] = useState('');
  const [whatsappCaption, setWhatsappCaption] = useState('');

  const [generatingScript, setGeneratingScript] = useState(false);
  const [producingAudio, setProducingAudio] = useState(false);
  const [remixingBeat, setRemixingBeat] = useState(false);
  const [studioError, setStudioError] = useState<string | null>(null);

  const [vocalBase64, setVocalBase64] = useState<string | null>(null);
  const [mixUrl, setMixUrl] = useState<string | null>(null);
  const [vocalUrl, setVocalUrl] = useState<string | null>(null);
  const [instrumentalUrl, setInstrumentalUrl] = useState<string | null>(null);
  const [mixDurationSec, setMixDurationSec] = useState<number>(0);
  const [activeAudioTrack, setActiveAudioTrack] = useState<'mix' | 'vocal' | 'instrumental'>('mix');
  const [copiedCaption, setCopiedCaption] = useState(false);
  const [history, setHistory] = useState<SavedJingleHistoryItem[]>([]);
  const [syncingFirebase, setSyncingFirebase] = useState(false);
  const [savingBeatToBgMusic, setSavingBeatToBgMusic] = useState(false);
  const [uploadingBgMusic, setUploadingBgMusic] = useState(false);
  const [firebaseBgTracks, setFirebaseBgTracks] = useState<FirebaseBackgroundMusicTrack[]>([]);

  const audioUrlsRef = useRef<{ mix?: string; vocal?: string; instrumental?: string }>({});
  const latestBlobsRef = useRef<{ mixBlob?: Blob; instrumentalBlob?: Blob; vocalBase64?: string | null }>({});
  const bgMusicFileInputRef = useRef<HTMLInputElement>(null);
  const firebaseEnv = getFirebaseEnvironmentInfo();

  const revokeAudioUrls = useCallback(() => {
    Object.values(audioUrlsRef.current).forEach((url) => {
      if (url && url.startsWith('blob:')) URL.revokeObjectURL(url);
    });
    audioUrlsRef.current = {};
  }, []);

  useEffect(() => {
    return () => revokeAudioUrls();
  }, [revokeAudioUrls]);

  const persistHistory = useCallback(
    (items: SavedJingleHistoryItem[], uid: string | null) => {
      setHistory(items);
      try {
        // Store script/metadata cleanly; avoid overflowing localStorage with huge WAVs beyond latest 2
        const compact = items.slice(0, 12).map((item, idx) =>
          idx < 2 ? item : { ...item, vocalBase64: undefined }
        );
        localStorage.setItem(`${HISTORY_STORAGE_KEY}_${uid || 'guest'}`, JSON.stringify(compact));
      } catch {
        try {
          const scriptsOnly = items.slice(0, 12).map((item) => ({ ...item, vocalBase64: undefined }));
          localStorage.setItem(`${HISTORY_STORAGE_KEY}_${uid || 'guest'}`, JSON.stringify(scriptsOnly));
        } catch {}
      }
    },
    []
  );

  // Load saved history per user (localStorage + Firestore brand_jingles + background_music)
  const loadHistory = useCallback(async (uid: string | null) => {
    let localItems: SavedJingleHistoryItem[] = [];
    try {
      const raw = localStorage.getItem(`${HISTORY_STORAGE_KEY}_${uid || 'guest'}`);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) localItems = parsed;
      }
    } catch {
      // Ignore storage read errors
    }

    if (localItems.length > 0) {
      setHistory(localItems);
    }

    try {
      await ensureFirebaseAuth();
      const [cloudJingles, bgTracks] = await Promise.all([
        fetchBrandJinglesFromFirebase(15),
        fetchFirebaseBackgroundMusic({ includePresets: false }),
      ]);
      setFirebaseBgTracks(bgTracks);

      if (cloudJingles.length > 0) {
        const mergedMap = new Map<string, SavedJingleHistoryItem>();
        for (const cj of cloudJingles) {
          mergedMap.set(cj.id, {
            id: cj.id,
            title: cj.title,
            businessName: cj.businessName,
            hookLine: cj.hookLine,
            spokenScript: cj.spokenScript,
            whatsappCaption: cj.whatsappCaption,
            styleId: (cj.styleId as JingleStyleId) || 'afrobeats',
            dialect: (cj.dialect as NigerianDialectId) || 'pidgin_hype',
            bpm: cj.bpm || 106,
            durationSec: cj.durationSec || 28,
            createdAt: cj.createdAt,
            mixUrl: cj.mixUrl,
            vocalUrl: cj.vocalUrl,
            instrumentalUrl: cj.instrumentalUrl,
            mixStoragePath: cj.mixStoragePath,
            vocalStoragePath: cj.vocalStoragePath,
            instrumentalStoragePath: cj.instrumentalStoragePath,
            firebaseSynced: true,
          });
        }
        for (const loc of localItems) {
          const existing = mergedMap.get(loc.id);
          if (existing) {
            mergedMap.set(loc.id, { ...loc, ...existing, firebaseSynced: true });
          } else {
            mergedMap.set(loc.id, loc);
          }
        }
        const merged = Array.from(mergedMap.values())
          .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
          .slice(0, 12);
        persistHistory(merged, uid);
      }
    } catch {
      // Non-fatal if Firestore offline
    }
  }, [persistHistory]);

  // Sync user's saved business info automatically
  const loadUserBusinessInfo = useCallback(async (showToast = false) => {
    setLoadingProfile(true);
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) {
        setLoadingProfile(false);
        return;
      }
      setUserId(user.id);
      void loadHistory(user.id);

      const [catsRes, profRes, bpRes, listingsRes, rolesRes] = await Promise.all([
        supabase.from('business_categories').select('id, name').order('name'),
        supabase.from('profiles').select('*').eq('user_id', user.id).maybeSingle(),
        (supabase.from('business_profiles') as any).select('*').eq('user_id', user.id).maybeSingle(),
        (supabase.from('business_listings') as any)
          .select('id, title, price, listing_type, is_active')
          .eq('user_id', user.id)
          .order('created_at', { ascending: false })
          .limit(10),
        supabase.from('user_roles').select('role').eq('user_id', user.id),
      ]);

      const catsList = (catsRes.data || []) as Array<{ id: string; name: string }>;
      setCategories(catsList);

      const listings = (listingsRes.data || []) as Array<{
        id: string;
        title: string;
        price?: number;
        listing_type?: string;
        is_active?: boolean;
      }>;
      setUserListings(listings);

      const hasAdminRole =
        isAdminView ||
        (rolesRes.data || []).some((r: any) => r.role === 'admin') ||
        ['goodgiftdigital@gmail.com', 'accessa787@gmail.com', 'bethelincovibetv@gmail.com'].includes(
          String(user.email || '').toLowerCase()
        );
      setIsAdminUser(hasAdminRole);

      if (hasAdminRole) {
        const { data: dirBrands } = await (supabase.from('business_profiles') as any)
          .select('id, user_id, business_name, description, category_id, state, address, phone_number, whatsapp_link, website_link')
          .order('business_name')
          .limit(60);
        if (Array.isArray(dirBrands)) {
          setAdminBrands(dirBrands.filter((b: any) => b?.business_name));
        }
      }

      const extracted = extractBusinessContextForJingle({
        businessProfile: bpRes.data,
        userProfile: profRes.data,
        categories: catsList,
        listings,
      });

      setBrandInfo((prev) => ({
        ...prev,
        ...extracted,
        businessName: extracted.businessName || prev.businessName,
        productsSummary: extracted.productsSummary || prev.productsSummary,
      }));

      if (showToast) {
        toast.success('Synced business details from your profile.');
      }
    } catch (err: any) {
      if (showToast) {
        toast.error(err?.message || 'Could not refresh business profile.');
      }
    } finally {
      setLoadingProfile(false);
    }
  }, [isAdminView, loadHistory]);

  useEffect(() => {
    void loadUserBusinessInfo(false);
  }, [loadUserBusinessInfo]);

  // Admin: switch public visibility of Brand Jingle Studio directly
  const handleAdminTogglePublicVisibility = async (nextEnabled: boolean) => {
    setTogglingAccess(true);
    try {
      const keys = [
        'brand_jingle_studio',
        ...(FEATURE_LEGACY_ALIASES.brand_jingle_studio || []),
        ...(FEATURE_NAV_KEYS.brand_jingle_studio || []),
      ];
      const uniqueKeys = Array.from(new Set(keys));
      const rows = uniqueKeys.map((k) => {
        const reg = FEATURE_REGISTRY_MAP[k] || MENU_TOGGLE_MAP[k];
        return {
          feature_key: k,
          feature_name: reg?.label || 'Nigerian Brand Jingle Studio',
          is_enabled: nextEnabled,
          description: reg?.description || 'Nigerian Brand Jingle Studio tool page access',
        };
      });

      const { error } = await supabase
        .from('feature_toggles')
        .upsert(rows, { onConflict: 'feature_key' });
      if (error) throw error;

      const batch: Record<string, boolean> = {};
      uniqueKeys.forEach((k) => {
        batch[k] = nextEnabled;
      });
      setBatchFeatureTogglesLocally(batch);

      const headers = await getSupabaseAuthHeaders();
      await fetch('/api/admin/invalidate-feature-cache', { method: 'POST', headers }).catch(() => {});

      toast.success(
        nextEnabled
          ? 'Brand Jingle Studio is now switched ON for all users.'
          : 'Brand Jingle Studio is now hidden from regular users (Admin only).'
      );
    } catch (err: any) {
      toast.error(err?.message || 'Could not update feature toggle.');
    } finally {
      setTogglingAccess(false);
    }
  };

  // Admin: load any directory brand into the form
  const handleSelectAdminBrand = async (brandId: string) => {
    setSelectedAdminBrandId(brandId);
    if (brandId === 'own') {
      await loadUserBusinessInfo(true);
      return;
    }
    const found = adminBrands.find((b) => b.id === brandId);
    if (!found) return;

    let brandListings: any[] = [];
    if (found.user_id) {
      const { data } = await (supabase.from('business_listings') as any)
        .select('id, title, price, listing_type, is_active')
        .eq('user_id', found.user_id)
        .limit(8);
      if (Array.isArray(data)) brandListings = data;
    }

    const extracted = extractBusinessContextForJingle({
      businessProfile: found,
      categories,
      listings: brandListings,
    });
    setBrandInfo(extracted);
    setUserListings(brandListings);
    toast.success(`Loaded brand details for ${found.business_name}`);
  };

  const handleStyleSelect = (nextStyleId: JingleStyleId) => {
    setStyleId(nextStyleId);
    const meta = NIGERIAN_JINGLE_STYLES.find((s) => s.id === nextStyleId);
    if (meta) setBpm(meta.defaultBpm);
  };

  const appendProductToSummary = (title: string, price?: number) => {
    const label = price && Number(price) > 0 ? `${title} (₦${Number(price).toLocaleString('en-NG')})` : title;
    setBrandInfo((prev) => {
      if (prev.productsSummary.includes(title)) return prev;
      return {
        ...prev,
        productsSummary: prev.productsSummary ? `${prev.productsSummary}, ${label}` : label,
      };
    });
  };

  // Render audio buffers into playable Blob URLs
  const buildAndSetAudioUrls = useCallback(
    async (
      vBase64: string | null,
      targetStyle: JingleStyleId,
      targetBpm: number,
      targetBeatGain: number,
      targetVocalGain: number
    ) => {
      const { mixBlob, instrumentalBlob, durationSec } = await renderNigerianJingleMix({
        vocalBase64: vBase64,
        styleId: targetStyle,
        bpm: targetBpm,
        beatGain: targetBeatGain,
        vocalGain: targetVocalGain,
        durationFallbackSec: durationMode === '15s' ? 15 : 28,
      });

      latestBlobsRef.current = {
        mixBlob,
        instrumentalBlob,
        vocalBase64: vBase64,
      };

      revokeAudioUrls();
      const nextMixUrl = URL.createObjectURL(mixBlob);
      const nextInstrUrl = URL.createObjectURL(instrumentalBlob);
      let nextVocalUrl: string | null = null;
      if (vBase64) {
        const binary = atob(vBase64);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
        nextVocalUrl = URL.createObjectURL(new Blob([bytes], { type: 'audio/wav' }));
      }

      audioUrlsRef.current = {
        mix: nextMixUrl,
        instrumental: nextInstrUrl,
        vocal: nextVocalUrl || undefined,
      };

      setMixUrl(nextMixUrl);
      setInstrumentalUrl(nextInstrUrl);
      setVocalUrl(nextVocalUrl);
      setMixDurationSec(durationSec);
      return { durationSec, mixBlob, instrumentalBlob };
    },
    [durationMode, revokeAudioUrls]
  );

  // Step 1: Write Nigerian jingle lyrics/script via server Gemini 4 Hydrogen
  const handleGenerateScript = async (): Promise<string | null> => {
    if (!brandInfo.businessName.trim()) {
      toast.error('Please enter your business or brand name first.');
      return null;
    }

    setStudioError(null);
    setGeneratingScript(true);
    try {
      const headers = await getSupabaseAuthHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch('/api/jingle/script', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          ...brandInfo,
          style: styleId,
          dialect,
          durationMode,
          speakerMode,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'Could not generate Nigerian jingle script.');
      }

      setJingleTitle(data.title || `${brandInfo.businessName} Brand Jingle`);
      setHookLine(data.hookLine || '');
      setSpokenScript(data.spokenScript || '');
      setWhatsappCaption(data.whatsappCaption || '');
      toast.success('Nigerian jingle script is ready!');
      return data.spokenScript || '';
    } catch (err: any) {
      const msg = err?.message || 'Failed to generate script.';
      setStudioError(msg);
      toast.error(msg);
      return null;
    } finally {
      setGeneratingScript(false);
    }
  };

  // Step 2: Produce full audio jingle (Gemini 3.8 TTS vocal + Nigerian Beat Synth mix)
  const handleProduceJingleAudio = async (overrideScript?: string) => {
    setStudioError(null);
    let scriptToPerform = (overrideScript ?? spokenScript).trim();

    if (!scriptToPerform) {
      const generated = await handleGenerateScript();
      if (!generated) return;
      scriptToPerform = generated.trim();
    }

    setProducingAudio(true);
    try {
      const headers = await getSupabaseAuthHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch('/api/jingle/voice', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          script: scriptToPerform,
          speakerMode,
          voiceName,
          coHostVoiceName,
          dialect,
          style: styleId,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok || !data.audioBase64) {
        throw new Error(data.error || 'Voice synthesis failed.');
      }

      setVocalBase64(data.audioBase64);
      const { durationSec: renderedSec, mixBlob, instrumentalBlob } = await buildAndSetAudioUrls(
        data.audioBase64,
        styleId,
        bpm,
        beatGain,
        vocalGain
      );
      setActiveAudioTrack('mix');

      const jingleId = `jingle_${Date.now()}`;
      const resolvedTitle = jingleTitle || `${brandInfo.businessName || 'Brand'} ${durationMode} Jingle`;
      const baseEntry: SavedJingleHistoryItem = {
        id: jingleId,
        title: resolvedTitle,
        businessName: brandInfo.businessName || 'GGD Brand',
        hookLine,
        spokenScript: scriptToPerform,
        whatsappCaption,
        styleId,
        dialect,
        bpm,
        durationSec: renderedSec,
        createdAt: new Date().toISOString(),
        vocalBase64: data.audioBase64,
      };

      let nextHistory = [baseEntry, ...history].slice(0, 12);
      persistHistory(nextHistory, userId);

      // Sync mixed WAVs & stems to Firebase Storage + Firestore brand_jingles
      setSyncingFirebase(true);
      try {
        const cloudRecord = await saveBrandJingleToFirebase({
          id: jingleId,
          title: resolvedTitle,
          businessName: baseEntry.businessName,
          hookLine: baseEntry.hookLine,
          spokenScript: scriptToPerform,
          whatsappCaption: baseEntry.whatsappCaption,
          styleId,
          dialect,
          bpm,
          durationSec: renderedSec,
          mixBlob,
          instrumentalBlob,
          vocalBase64: data.audioBase64,
          supabaseUserId: userId || undefined,
        });
        nextHistory = [
          {
            ...baseEntry,
            mixUrl: cloudRecord.mixUrl,
            vocalUrl: cloudRecord.vocalUrl,
            instrumentalUrl: cloudRecord.instrumentalUrl,
            mixStoragePath: cloudRecord.mixStoragePath,
            vocalStoragePath: cloudRecord.vocalStoragePath,
            instrumentalStoragePath: cloudRecord.instrumentalStoragePath,
            firebaseSynced: true,
          },
          ...history,
        ].slice(0, 12);
        persistHistory(nextHistory, userId);
        toast.success('Brand jingle mixed and saved to Firebase Storage!');
      } catch {
        toast.success('Your Nigerian brand jingle is mixed and ready to play!');
      } finally {
        setSyncingFirebase(false);
      }
    } catch (err: any) {
      const msg = err?.message || 'Audio jingle production failed.';
      setStudioError(msg);
      toast.error(msg);
    } finally {
      setProducingAudio(false);
    }
  };

  // Preview or remix instrumental beat cleanly at current BPM/gain
  const handleRemixOrPreviewBeat = async () => {
    setStudioError(null);
    setRemixingBeat(true);
    try {
      await buildAndSetAudioUrls(vocalBase64, styleId, bpm, beatGain, vocalGain);
      setActiveAudioTrack(vocalBase64 ? 'mix' : 'instrumental');
      toast.success(vocalBase64 ? 'Re-mixed jingle with updated beat & levels.' : 'Instrumental groove ready.');
    } catch (err: any) {
      toast.error(err?.message || 'Unable to mix audio.');
    } finally {
      setRemixingBeat(false);
    }
  };

  const handleSaveBeatAsBackgroundMusic = async () => {
    setSavingBeatToBgMusic(true);
    try {
      let instrBlob = latestBlobsRef.current.instrumentalBlob;
      let durSec = mixDurationSec || 28;
      if (!instrBlob) {
        const built = await buildAndSetAudioUrls(null, styleId, bpm, beatGain, vocalGain);
        instrBlob = built.instrumentalBlob;
        durSec = built.durationSec;
        setActiveAudioTrack('instrumental');
      }
      const styleMeta = NIGERIAN_JINGLE_STYLES.find((s) => s.id === styleId);
      const trackTitle = jingleTitle
        ? `${jingleTitle} (${styleMeta?.label || styleId} Instrumental)`
        : `${brandInfo.businessName || 'GGD'} ${styleMeta?.label || styleId} Beat`;

      const savedTrack = await saveBackgroundMusicToFirebase({
        title: trackTitle,
        mood: styleId === 'highlife' || styleId === 'afropop' ? 'upbeat' : 'motivational',
        genre: styleMeta?.label || styleId,
        bpm,
        durationSec: durSec,
        description: `Custom Nigerian ${styleMeta?.label || styleId} instrumental backing track (${bpm} BPM) saved from Brand Jingle Studio.`,
        artist: brandInfo.businessName || 'GGD Brand Jingle Studio',
        audioBlob: instrBlob,
        isPublic: isAdminUser,
        source: 'firebase_storage',
        supabaseUserId: userId || undefined,
      });

      setFirebaseBgTracks((prev) => [savedTrack, ...prev.filter((t) => t.id !== savedTrack.id)]);
      toast.success(`Saved "${savedTrack.title}" to Firebase Background Music for Vixora AI!`);
    } catch (err: any) {
      toast.error(err?.message || 'Could not save beat to Firebase Background Music.');
    } finally {
      setSavingBeatToBgMusic(false);
    }
  };

  const handleUploadCustomBackgroundMusic = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingBgMusic(true);
    try {
      const cleanName = file.name.replace(/\.[^.]+$/, '');
      const savedTrack = await saveBackgroundMusicToFirebase({
        title: cleanName,
        mood: styleId === 'highlife' || styleId === 'afropop' ? 'upbeat' : 'motivational',
        genre: styleId,
        bpm,
        durationSec: 30,
        description: `Uploaded custom background music track (${file.name}).`,
        artist: brandInfo.businessName || 'Creator Upload',
        audioBlob: file,
        isPublic: isAdminUser,
        source: 'upload',
        supabaseUserId: userId || undefined,
      });
      setFirebaseBgTracks((prev) => [savedTrack, ...prev.filter((t) => t.id !== savedTrack.id)]);
      toast.success(`Uploaded "${savedTrack.title}" to Firebase Storage!`);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to upload background music.');
    } finally {
      setUploadingBgMusic(false);
    }
  };

  const handleDeleteHistoryItem = async (item: SavedJingleHistoryItem) => {
    const remaining = history.filter((h) => h.id !== item.id);
    persistHistory(remaining, userId);
    if (item.firebaseSynced || item.mixStoragePath || item.mixUrl) {
      try {
        await deleteBrandJingleFromFirebase(item);
      } catch {
        // Non-fatal
      }
    }
    toast.success(`Removed "${item.title}"`);
  };

  const handleLoadHistoryItem = async (item: SavedJingleHistoryItem) => {
    setJingleTitle(item.title);
    setHookLine(item.hookLine);
    setSpokenScript(item.spokenScript);
    setWhatsappCaption(item.whatsappCaption);
    setStyleId(item.styleId);
    setDialect(item.dialect);
    setBpm(item.bpm);

    if (item.vocalBase64) {
      setVocalBase64(item.vocalBase64);
      await buildAndSetAudioUrls(item.vocalBase64, item.styleId, item.bpm, beatGain, vocalGain);
      setActiveAudioTrack('mix');
      toast.success(`Loaded "${item.title}" audio mix.`);
    } else if (item.mixUrl || item.instrumentalUrl || item.vocalUrl) {
      revokeAudioUrls();
      setVocalBase64(null);
      setMixUrl(item.mixUrl || null);
      setVocalUrl(item.vocalUrl || null);
      setInstrumentalUrl(item.instrumentalUrl || null);
      setMixDurationSec(item.durationSec || 28);
      setActiveAudioTrack(item.mixUrl ? 'mix' : item.instrumentalUrl ? 'instrumental' : 'vocal');
      toast.success(`Loaded "${item.title}" from Firebase Storage.`);
    } else {
      setVocalBase64(null);
      toast.info(`Loaded script for "${item.title}". Click Produce Audio Jingle to re-render audio.`);
    }
  };

  const activePlayerSrc =
    activeAudioTrack === 'vocal'
      ? vocalUrl
      : activeAudioTrack === 'instrumental'
      ? instrumentalUrl
      : mixUrl;

  const downloadFilename = `${(brandInfo.businessName || 'brand')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')}-${styleId}-${activeAudioTrack}.wav`;

  const selectedStyleMeta = NIGERIAN_JINGLE_STYLES.find((s) => s.id === styleId) || NIGERIAN_JINGLE_STYLES[0];

  return (
    <div className="space-y-6 w-full max-w-6xl mx-auto">
      {/* Studio Workspace Header */}
      <div className="rounded-2xl border border-border bg-card p-5 sm:p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <span>Brand Tools</span>
              <span aria-hidden="true">/</span>
              <span>Nigerian Jingle Studio</span>
              <span aria-hidden="true">·</span>
              <span className="font-medium text-emerald-700 dark:text-emerald-400">
                {publicEnabled ? 'Active for All Users' : 'Admin Preview Mode'}
              </span>
              {firebaseEnv.isConfigured && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1 font-medium text-sky-700 dark:text-sky-400">
                    <Cloud className="h-3 w-3" />
                    {syncingFirebase ? 'Syncing to Firebase…' : 'Firebase Storage Ready'}
                  </span>
                </>
              )}
            </div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">
              Nigerian Brand Jingle Studio
            </h1>
            <p className="text-sm text-muted-foreground max-w-2xl">
              Turn your saved business profile, products, and Nigerian promo angle into a radio-ready Afrobeats, Amapiano, Highlife, or Fuji audio jingle for WhatsApp Status, Reels, and ads.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => loadUserBusinessInfo(true)}
              disabled={loadingProfile}
              className="h-9 px-3.5 text-xs font-semibold rounded-xl whitespace-nowrap shrink-0"
            >
              {loadingProfile ? (
                <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5 mr-1.5" />
              )}
              Sync Business Info
            </Button>

            {onNavigate && !isAdminView && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => onNavigate('my-business')}
                className="h-9 px-3.5 text-xs font-semibold rounded-xl whitespace-nowrap shrink-0"
              >
                <Building2 className="h-3.5 w-3.5 mr-1.5" />
                Edit Business Profile
              </Button>
            )}
          </div>
        </div>

        {/* Admin Visibility & Directory Brand Picker Bar */}
        {isAdminUser && (
          <div className="mt-5 pt-4 border-t border-border flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <Switch
                id="admin-jingle-public-switch"
                checked={publicEnabled}
                disabled={togglingAccess}
                onCheckedChange={handleAdminTogglePublicVisibility}
              />
              <div>
                <Label
                  htmlFor="admin-jingle-public-switch"
                  className="text-xs font-semibold text-foreground cursor-pointer"
                >
                  Make tool page available to all users
                </Label>
                <p className="text-xs text-muted-foreground">
                  {publicEnabled
                    ? 'Switched ON: All signed-in users see Brand Jingle Studio in navigation & marketplace.'
                    : 'Switched OFF: Hidden from regular users while Admins retain full access here.'}
                </p>
              </div>
            </div>

            {adminBrands.length > 0 && (
              <div className="flex items-center gap-2 min-w-0">
                <SwitchCamera className="h-4 w-4 text-muted-foreground shrink-0" />
                <Select value={selectedAdminBrandId} onValueChange={handleSelectAdminBrand}>
                  <SelectTrigger className="h-9 w-full md:w-[260px] text-xs rounded-xl">
                    <SelectValue placeholder="Load a user business profile" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="own">My Admin / Account Profile</SelectItem>
                    {adminBrands.map((b) => (
                      <SelectItem key={b.id} value={b.id}>
                        {b.business_name}
                        {b.state ? ` · ${b.state}` : ''}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Main Two-Column Studio Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Brand Info & Nigerian Groove Controls */}
        <div className="lg:col-span-5 space-y-5">
          {/* Business Details Section */}
          <section className="rounded-2xl border border-border bg-card p-5 space-y-4">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-border">
              <div className="flex items-center gap-2">
                <Building2 className="h-4 w-4 text-orange-600" />
                <h2 className="text-sm font-bold text-foreground">01. Brand & Business Details</h2>
              </div>
              <span className="text-xs text-muted-foreground">
                {loadingProfile ? 'Loading…' : 'Auto-synced'}
              </span>
            </div>

            <div className="space-y-3">
              <div className="space-y-1">
                <Label htmlFor="jingle-biz-name" className="text-xs font-semibold">
                  Business / Brand Name *
                </Label>
                <Input
                  id="jingle-biz-name"
                  value={brandInfo.businessName}
                  onChange={(e) => setBrandInfo({ ...brandInfo, businessName: e.target.value })}
                  placeholder="e.g. Mama Gold Kitchen, SwiftPay Lagos"
                  className="h-9 text-xs rounded-xl"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="jingle-category" className="text-xs font-semibold">
                    Category / Niche
                  </Label>
                  <Input
                    id="jingle-category"
                    value={brandInfo.category}
                    onChange={(e) => setBrandInfo({ ...brandInfo, category: e.target.value })}
                    placeholder="e.g. Fashion, Food, Fintech"
                    className="h-9 text-xs rounded-xl"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="jingle-location" className="text-xs font-semibold">
                    City / State
                  </Label>
                  <Input
                    id="jingle-location"
                    value={brandInfo.cityOrState}
                    onChange={(e) => setBrandInfo({ ...brandInfo, cityOrState: e.target.value })}
                    placeholder="e.g. Lekki, Lagos"
                    className="h-9 text-xs rounded-xl"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="jingle-products" className="text-xs font-semibold">
                  Products, Services & Prices
                </Label>
                <Textarea
                  id="jingle-products"
                  value={brandInfo.productsSummary}
                  onChange={(e) => setBrandInfo({ ...brandInfo, productsSummary: e.target.value })}
                  placeholder="What are you promoting? e.g. Fresh Jollof bowls from ₦3,500, same-day Lagos dispatch"
                  className="text-xs rounded-xl min-h-[72px] resize-none"
                />
                {userListings.length > 0 && (
                  <div className="space-y-1 pt-0.5">
                    <span className="text-[11px] text-muted-foreground block">
                      Tap saved products to include:
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {userListings.slice(0, 6).map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => appendProductToSummary(item.title, item.price)}
                          className="px-2.5 py-1 text-[11px] font-medium rounded-lg border border-border bg-muted/40 hover:bg-muted text-foreground transition-colors whitespace-nowrap"
                        >
                          + {item.title}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="jingle-promo" className="text-xs font-semibold">
                    Special Offer / Hook
                  </Label>
                  <Input
                    id="jingle-promo"
                    value={brandInfo.promoOffer}
                    onChange={(e) => setBrandInfo({ ...brandInfo, promoOffer: e.target.value })}
                    placeholder="e.g. 20% off today · Free delivery"
                    className="h-9 text-xs rounded-xl"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="jingle-contact" className="text-xs font-semibold">
                    WhatsApp / Phone / URL
                  </Label>
                  <Input
                    id="jingle-contact"
                    value={brandInfo.phoneOrWhatsapp || brandInfo.website}
                    onChange={(e) => setBrandInfo({ ...brandInfo, phoneOrWhatsapp: e.target.value })}
                    placeholder="e.g. 0803... or ggd.ng/shop"
                    className="h-9 text-xs rounded-xl"
                  />
                </div>
              </div>
            </div>
          </section>

          {/* Nigerian Beat, Dialect & Presenter Settings */}
          <section className="rounded-2xl border border-border bg-card p-5 space-y-4">
            <div className="flex items-center gap-2 pb-3 border-b border-border">
              <Music className="h-4 w-4 text-orange-600" />
              <h2 className="text-sm font-bold text-foreground">02. Nigerian Sound & Delivery</h2>
            </div>

            <div className="space-y-2">
              <Label className="text-xs font-semibold">Beat Genre</Label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {NIGERIAN_JINGLE_STYLES.map((style) => {
                  const active = styleId === style.id;
                  return (
                    <button
                      key={style.id}
                      type="button"
                      onClick={() => handleStyleSelect(style.id)}
                      className={`p-3 rounded-xl border text-left transition-colors ${
                        active
                          ? 'border-orange-600 bg-orange-500/10 text-foreground'
                          : 'border-border bg-background hover:bg-muted/60 text-foreground'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold truncate">{style.label}</span>
                        <span className="text-[11px] font-mono tabular-nums text-muted-foreground shrink-0">
                          {style.defaultBpm} BPM
                        </span>
                      </div>
                      <p className="text-[11px] text-muted-foreground mt-0.5 line-clamp-2">
                        {style.summary}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2">
              <Label className="text-xs font-semibold">Nigerian Dialect & Vibe</Label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {NIGERIAN_DIALECT_OPTIONS.map((opt) => {
                  const active = dialect === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setDialect(opt.id)}
                      className={`p-2.5 rounded-xl border text-left transition-colors ${
                        active
                          ? 'border-orange-600 bg-orange-500/10 text-foreground'
                          : 'border-border bg-background hover:bg-muted/60 text-foreground'
                      }`}
                    >
                      <p className="text-xs font-bold">{opt.label}</p>
                      <p className="text-[11px] text-muted-foreground">{opt.hint}</p>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Spot Length</Label>
                <div className="flex items-center gap-1 p-1 bg-muted rounded-xl border border-border">
                  {(['15s', '30s'] as const).map((len) => (
                    <button
                      key={len}
                      type="button"
                      onClick={() => setDurationMode(len)}
                      className={`flex-1 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                        durationMode === len
                          ? 'bg-card text-foreground shadow-xs'
                          : 'text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      {len} Spot
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Voice Format</Label>
                <div className="flex items-center gap-1 p-1 bg-muted rounded-xl border border-border">
                  <button
                    type="button"
                    onClick={() => setSpeakerMode('single')}
                    className={`flex-1 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                      speakerMode === 'single'
                        ? 'bg-card text-foreground shadow-xs'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    Solo Voice
                  </button>
                  <button
                    type="button"
                    onClick={() => setSpeakerMode('dual')}
                    className={`flex-1 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                      speakerMode === 'dual'
                        ? 'bg-card text-foreground shadow-xs'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    Duo Hype
                  </button>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-semibold">
                  {speakerMode === 'dual' ? 'Brand Voice' : 'Presenter Voice'}
                </Label>
                <Select value={voiceName} onValueChange={setVoiceName}>
                  <SelectTrigger className="h-9 text-xs rounded-xl">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {PRESENTER_VOICES.map((v) => (
                      <SelectItem key={v.id} value={v.id}>
                        {v.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {speakerMode === 'dual' && (
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">MC Hype Co-Host</Label>
                  <Select value={coHostVoiceName} onValueChange={setCoHostVoiceName}>
                    <SelectTrigger className="h-9 text-xs rounded-xl">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {PRESENTER_VOICES.filter((v) => v.id !== voiceName).map((v) => (
                        <SelectItem key={v.id} value={v.id}>
                          {v.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
              <Button
                type="button"
                variant="outline"
                onClick={() => handleGenerateScript()}
                disabled={generatingScript || producingAudio}
                className="flex-1 h-10 text-xs font-bold rounded-xl whitespace-nowrap"
              >
                {generatingScript ? (
                  <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />
                ) : (
                  <Wand2 className="h-4 w-4 mr-1.5" />
                )}
                1. Write Nigerian Script
              </Button>
              <Button
                type="button"
                onClick={() => handleProduceJingleAudio()}
                disabled={generatingScript || producingAudio}
                className="flex-1 h-10 text-xs font-bold rounded-xl bg-orange-600 hover:bg-orange-700 text-white whitespace-nowrap"
              >
                {producingAudio ? (
                  <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />
                ) : (
                  <Mic className="h-4 w-4 mr-1.5" />
                )}
                2. Produce Audio Jingle
              </Button>
            </div>
          </section>
        </div>

        {/* Right Column: Script Editor, Audio Mix Player & Export */}
        <div className="lg:col-span-7 space-y-5">
          {studioError && (
            <div className="rounded-xl border border-red-300 dark:border-red-900 bg-red-50 dark:bg-red-950/30 p-3.5 text-xs text-red-700 dark:text-red-300">
              {studioError}
            </div>
          )}

          {/* Script & Hook Editor */}
          <section className="rounded-2xl border border-border bg-card p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-border">
              <div>
                <h2 className="text-sm font-bold text-foreground">03. Commercial Jingle Script</h2>
                <p className="text-xs text-muted-foreground">
                  Generated from your business profile. Edit any word before synthesizing audio.
                </p>
              </div>
              {spokenScript.trim() && (
                <Button
                  type="button"
                  size="sm"
                  onClick={() => handleProduceJingleAudio()}
                  disabled={producingAudio || generatingScript}
                  className="h-9 px-3.5 text-xs font-bold rounded-xl bg-orange-600 hover:bg-orange-700 text-white whitespace-nowrap shrink-0"
                >
                  {producingAudio ? (
                    <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                  ) : (
                    <Radio className="h-3.5 w-3.5 mr-1.5" />
                  )}
                  Render Voice + Beat
                </Button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="jingle-title-input" className="text-xs font-semibold">
                  Jingle Title
                </Label>
                <Input
                  id="jingle-title-input"
                  value={jingleTitle}
                  onChange={(e) => setJingleTitle(e.target.value)}
                  placeholder="e.g. Lagos Weekend Flash Spot"
                  className="h-9 text-xs rounded-xl"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="jingle-hook-input" className="text-xs font-semibold">
                  Catchphrase / Hook Tag
                </Label>
                <Input
                  id="jingle-hook-input"
                  value={hookLine}
                  onChange={(e) => setHookLine(e.target.value)}
                  placeholder="e.g. Confirm quality every time!"
                  className="h-9 text-xs rounded-xl"
                />
              </div>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <Label htmlFor="jingle-script-editor" className="text-xs font-semibold">
                  Voiceover Script
                </Label>
                <span className="text-[11px] font-mono tabular-nums text-muted-foreground">
                  {spokenScript.trim() ? spokenScript.trim().split(/\s+/).length : 0} words
                </span>
              </div>
              <Textarea
                id="jingle-script-editor"
                value={spokenScript}
                onChange={(e) => setSpokenScript(e.target.value)}
                placeholder='Click "1. Write Nigerian Script" to draft your Nigerian radio commercial from your brand details, or type your own script directly here.'
                className="min-h-[150px] text-sm leading-relaxed rounded-xl"
              />
            </div>

            {whatsappCaption && (
              <div className="rounded-xl border border-border bg-muted/30 p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-foreground">
                    WhatsApp Status & Reels Caption
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      navigator.clipboard.writeText(whatsappCaption);
                      setCopiedCaption(true);
                      toast.success('Copied promotional caption.');
                      setTimeout(() => setCopiedCaption(false), 1800);
                    }}
                    className="h-7 px-2.5 text-[11px] rounded-lg whitespace-nowrap"
                  >
                    {copiedCaption ? (
                      <>
                        <Check className="h-3 w-3 mr-1 text-emerald-600" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3 mr-1" />
                        Copy Caption
                      </>
                    )}
                  </Button>
                </div>
                <p className="text-xs text-muted-foreground whitespace-pre-wrap">{whatsappCaption}</p>
              </div>
            )}
          </section>

          {/* Studio Mixer & Audio Player */}
          <section className="rounded-2xl border border-border bg-card p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-border">
              <div className="flex items-center gap-2">
                <Volume2 className="h-4 w-4 text-orange-600" />
                <div>
                  <h2 className="text-sm font-bold text-foreground">04. Audio Studio & Master Mix</h2>
                  <p className="text-xs text-muted-foreground">
                    {selectedStyleMeta.label} · <span className="font-mono tabular-nums">{bpm} BPM</span>
                    {mixDurationSec > 0 ? (
                      <>
                        {' '}· <span className="font-mono tabular-nums">{mixDurationSec}s</span>
                      </>
                    ) : null}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleSaveBeatAsBackgroundMusic}
                  disabled={savingBeatToBgMusic || producingAudio}
                  className="h-8 px-3 text-xs font-semibold rounded-xl whitespace-nowrap"
                >
                  {savingBeatToBgMusic ? (
                    <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                  ) : (
                    <Cloud className="h-3.5 w-3.5 mr-1.5 text-sky-600" />
                  )}
                  Save Beat to AI Music
                </Button>

                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleRemixOrPreviewBeat}
                  disabled={remixingBeat || producingAudio}
                  className="h-8 px-3 text-xs font-semibold rounded-xl whitespace-nowrap"
                >
                  {remixingBeat ? (
                    <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                  ) : (
                    <Sliders className="h-3.5 w-3.5 mr-1.5" />
                  )}
                  {vocalBase64 ? 'Re-mix Beat & Levels' : 'Preview Nigerian Beat'}
                </Button>
              </div>
            </div>

            {/* Tempo & Mix Balance Controls */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 rounded-xl border border-border bg-muted/20 p-3.5">
              <div className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-foreground">Tempo</span>
                  <span className="font-mono tabular-nums text-muted-foreground">{bpm} BPM</span>
                </div>
                <input
                  type="range"
                  min={88}
                  max={132}
                  value={bpm}
                  onChange={(e) => setBpm(Number(e.target.value))}
                  aria-label="Beat tempo BPM"
                  className="w-full accent-orange-600"
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-foreground">Beat Level</span>
                  <span className="font-mono tabular-nums text-muted-foreground">
                    {Math.round(beatGain * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={15}
                  max={100}
                  value={Math.round(beatGain * 100)}
                  onChange={(e) => setBeatGain(Number(e.target.value) / 100)}
                  aria-label="Instrumental beat level"
                  className="w-full accent-orange-600"
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-foreground">Voice Level</span>
                  <span className="font-mono tabular-nums text-muted-foreground">
                    {Math.round(vocalGain * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={50}
                  max={140}
                  value={Math.round(vocalGain * 100)}
                  onChange={(e) => setVocalGain(Number(e.target.value) / 100)}
                  aria-label="Voice level"
                  className="w-full accent-orange-600"
                />
              </div>
            </div>

            {activePlayerSrc ? (
              <div className="space-y-3 rounded-xl border border-border bg-muted/30 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1 p-1 bg-background rounded-xl border border-border">
                    <button
                      type="button"
                      disabled={!mixUrl}
                      onClick={() => setActiveAudioTrack('mix')}
                      className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                        activeAudioTrack === 'mix'
                          ? 'bg-orange-600 text-white'
                          : 'text-muted-foreground hover:text-foreground disabled:opacity-40'
                      }`}
                    >
                      Full Jingle Mix
                    </button>
                    <button
                      type="button"
                      disabled={!vocalUrl}
                      onClick={() => setActiveAudioTrack('vocal')}
                      className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                        activeAudioTrack === 'vocal'
                          ? 'bg-orange-600 text-white'
                          : 'text-muted-foreground hover:text-foreground disabled:opacity-40'
                      }`}
                    >
                      Vocals Only
                    </button>
                    <button
                      type="button"
                      disabled={!instrumentalUrl}
                      onClick={() => setActiveAudioTrack('instrumental')}
                      className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                        activeAudioTrack === 'instrumental'
                          ? 'bg-orange-600 text-white'
                          : 'text-muted-foreground hover:text-foreground disabled:opacity-40'
                      }`}
                    >
                      Beat Only
                    </button>
                  </div>

                  <a
                    href={activePlayerSrc}
                    download={downloadFilename}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-foreground text-background text-xs font-semibold hover:opacity-90 transition-opacity whitespace-nowrap"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download WAV
                  </a>
                </div>

                <audio controls src={activePlayerSrc} className="w-full" />
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-border p-8 text-center space-y-2">
                <Play className="h-7 w-7 mx-auto text-muted-foreground/60" />
                <p className="text-sm font-semibold text-foreground">
                  No audio mixed yet
                </p>
                <p className="text-xs text-muted-foreground max-w-md mx-auto">
                  Click "2. Produce Audio Jingle" to voice your Nigerian brand spot and master it over a custom {selectedStyleMeta.label} groove, or click "Preview Nigerian Beat" to audition the rhythm first.
                </p>
              </div>
            )}
          </section>

          {/* Firebase Background Music Library connected to AI */}
          <section className="rounded-2xl border border-border bg-card p-5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-border">
              <div>
                <h2 className="text-sm font-bold text-foreground flex items-center gap-2">
                  <Music className="h-4 w-4 text-orange-600" />
                  <span>05. Firebase Background Music Library ({firebaseBgTracks.length})</span>
                </h2>
                <p className="text-xs text-muted-foreground">
                  Background tracks &amp; saved grooves stored in Firebase Storage so Vixora AI can play and apply them in chat.
                </p>
              </div>

              <div className="shrink-0">
                <input
                  ref={bgMusicFileInputRef}
                  type="file"
                  accept="audio/*"
                  onChange={handleUploadCustomBackgroundMusic}
                  className="hidden"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={uploadingBgMusic}
                  onClick={() => bgMusicFileInputRef.current?.click()}
                  className="h-8 px-3 text-xs font-semibold rounded-xl whitespace-nowrap"
                >
                  {uploadingBgMusic ? (
                    <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                  ) : (
                    <Upload className="h-3.5 w-3.5 mr-1.5" />
                  )}
                  Upload Background Track
                </Button>
              </div>
            </div>

            {firebaseBgTracks.length === 0 ? (
              <p className="text-xs text-muted-foreground py-2">
                Click "Save Beat to AI Music" above or upload an audio track to store custom background music in Firebase Storage.
              </p>
            ) : (
              <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                {firebaseBgTracks.map((track) => (
                  <div
                    key={track.id}
                    className="p-2.5 rounded-xl border border-border bg-muted/20 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-foreground truncate">{track.title}</p>
                      <p className="text-[11px] text-muted-foreground truncate">
                        {track.mood} · {track.bpm ? `${track.bpm} BPM` : track.source}
                      </p>
                    </div>
                    <audio controls src={track.audioUrl} className="h-8 w-full sm:w-56" />
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Saved Jingles History */}
          {history.length > 0 && (
            <section className="rounded-2xl border border-border bg-card p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-foreground">Recent Brand Jingles</h2>
                <button
                  type="button"
                  onClick={() => persistHistory([], userId)}
                  className="text-xs text-muted-foreground hover:text-foreground inline-flex items-center gap-1"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Clear
                </button>
              </div>
              <div className="divide-y divide-border">
                {history.map((item) => (
                  <div
                    key={item.id}
                    className="py-2.5 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-foreground truncate">{item.title}</p>
                      <p className="text-[11px] text-muted-foreground truncate">
                        {item.businessName} · {item.styleId} ·{' '}
                        <span className="font-mono tabular-nums">{item.durationSec}s</span>
                        {item.firebaseSynced || item.mixUrl
                          ? ' · Firebase Cloud'
                          : item.vocalBase64
                          ? ' · Audio saved'
                          : ' · Script saved'}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {item.mixUrl && (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            navigator.clipboard?.writeText(item.mixUrl!);
                            toast.success('Copied Firebase Storage audio URL!');
                          }}
                          title="Copy Firebase Audio URL"
                          className="h-8 px-2 text-xs rounded-lg"
                        >
                          <Copy className="h-3 w-3" />
                        </Button>
                      )}
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => handleLoadHistoryItem(item)}
                        className="h-8 px-3 text-xs rounded-lg whitespace-nowrap"
                      >
                        <Sparkles className="h-3 w-3 mr-1" />
                        Load
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => handleDeleteHistoryItem(item)}
                        aria-label={`Delete ${item.title}`}
                        className="h-8 px-2 text-xs text-muted-foreground hover:text-red-600 rounded-lg"
                      >
                        <Trash2 className="h-3 w-3" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
};

export default BrandJingleStudio;
