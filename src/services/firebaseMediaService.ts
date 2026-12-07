import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  setDoc,
  where,
} from 'firebase/firestore';
import {
  deleteObject,
  getDownloadURL,
  ref,
  uploadBytes,
} from 'firebase/storage';
import {
  db,
  ensureFirebaseAuth,
  getFirebaseAuthUid,
  getFirebaseEnvironmentInfo,
  handleFirestoreError,
  OperationType,
  storage,
} from '@/lib/firebase';
import { PRESET_MUSIC_TRACKS } from '@/vixora/constants';
import type { JingleStyleId, NigerianDialectId } from '@/lib/nigerianBeatSynth';

export interface FirebaseStorageUploadResult {
  downloadUrl: string;
  storagePath: string;
  sizeBytes: number;
  provider: 'firebase' | 'local';
}

export interface FirebaseBackgroundMusicTrack {
  id: string;
  title: string;
  mood: string;
  genre?: string;
  bpm?: number;
  durationSec?: number;
  description: string;
  artist?: string;
  audioUrl: string;
  storagePath?: string;
  firebaseUid: string;
  supabaseUserId?: string;
  isPublic: boolean;
  source: 'firebase_storage' | 'ai_synth' | 'preset' | 'upload';
  createdAt: string;
}

export interface FirebaseBrandJingleRecord {
  id: string;
  title: string;
  businessName: string;
  hookLine: string;
  spokenScript: string;
  whatsappCaption: string;
  styleId: JingleStyleId | string;
  dialect: NigerianDialectId | string;
  bpm: number;
  durationSec: number;
  mixUrl?: string;
  vocalUrl?: string;
  instrumentalUrl?: string;
  mixStoragePath?: string;
  vocalStoragePath?: string;
  instrumentalStoragePath?: string;
  firebaseUid: string;
  supabaseUserId?: string;
  createdAt: string;
}

export interface FirebaseAiEnvironmentConfig {
  defaultModel: string;
  defaultVoice: string;
  autoSfxEnabled: boolean;
  allowPublicApi: boolean;
  firebaseStorageEnabled: boolean;
  projectId: string;
  storageBucket: string;
  firestoreDatabaseId: string;
  updatedAt: string;
}

export interface FirebaseAiStudioAssetsSummary {
  environment: ReturnType<typeof getFirebaseEnvironmentInfo>;
  firebaseUid: string | null;
  jingles: FirebaseBrandJingleRecord[];
  backgroundMusic: FirebaseBackgroundMusicTrack[];
  voiceovers: Array<{
    id: string;
    text: string;
    audioUrl?: string;
    date: string;
  }>;
  videos: Array<{
    id: string;
    topic: string;
    videoUrl?: string;
    date: string;
  }>;
}

export function sanitizeFirebaseId(raw: string, fallbackPrefix = 'item'): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_\-.:]/g, '_')
    .slice(0, 120);
  return cleaned || `${fallbackPrefix}_${Date.now()}`;
}

export function base64ToAudioBlob(base64OrDataUrl: string, defaultMime = 'audio/wav'): Blob {
  let mime = defaultMime;
  let base64 = base64OrDataUrl.trim();
  const dataUrlMatch = base64.match(/^data:([^;]+);base64,(.+)$/);
  if (dataUrlMatch) {
    mime = dataUrlMatch[1] || defaultMime;
    base64 = dataUrlMatch[2];
  }
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

export async function uploadBlobToFirebaseStorage(
  storagePath: string,
  blob: Blob,
  contentType?: string
): Promise<FirebaseStorageUploadResult | null> {
  try {
    await ensureFirebaseAuth();
    const safePath = storagePath.replace(/^\/+/, '');
    const storageRef = ref(storage, safePath);
    const snapshot = await uploadBytes(storageRef, blob, {
      contentType: contentType || blob.type || 'application/octet-stream',
      cacheControl: 'public,max-age=31536000',
    });
    const downloadUrl = await getDownloadURL(snapshot.ref);
    return {
      downloadUrl,
      storagePath: safePath,
      sizeBytes: blob.size,
      provider: 'firebase',
    };
  } catch (err) {
    console.warn('[Firebase Storage] Upload fallback for', storagePath, err);
    return null;
  }
}

export async function uploadDataUrlToFirebaseStorage(
  storagePath: string,
  dataUrl: string
): Promise<FirebaseStorageUploadResult | null> {
  try {
    if (!dataUrl || !dataUrl.startsWith('data:')) return null;
    const res = await fetch(dataUrl);
    const blob = await res.blob();
    return uploadBlobToFirebaseStorage(storagePath, blob, blob.type);
  } catch (err) {
    console.warn('[Firebase Storage] Data URL conversion warning:', err);
    return null;
  }
}

export async function deleteFirebaseStorageAsset(storagePath?: string): Promise<void> {
  if (!storagePath) return;
  try {
    await ensureFirebaseAuth();
    await deleteObject(ref(storage, storagePath));
  } catch (err) {
    console.warn('[Firebase Storage] Non-fatal delete notice:', err);
  }
}

export async function saveBackgroundMusicToFirebase(input: {
  id?: string;
  title: string;
  mood: string;
  genre?: string;
  bpm?: number;
  durationSec?: number;
  description?: string;
  artist?: string;
  audioBlob?: Blob;
  audioUrl?: string;
  isPublic?: boolean;
  source?: 'firebase_storage' | 'ai_synth' | 'preset' | 'upload';
  supabaseUserId?: string;
}): Promise<FirebaseBackgroundMusicTrack> {
  const uid = await getFirebaseAuthUid();
  if (!uid) {
    throw new Error('Firebase authentication is not ready yet.');
  }

  const trackId = sanitizeFirebaseId(input.id || `bgm_${Date.now()}`, 'bgm');
  let finalUrl = (input.audioUrl || '').trim();
  let storagePath = '';
  let source = input.source || 'firebase_storage';

  if (input.audioBlob) {
    const ext = input.audioBlob.type.includes('mpeg') || input.audioBlob.type.includes('mp3') ? 'mp3' : 'wav';
    const targetPath = `background_music/${uid}/${trackId}.${ext}`;
    const uploaded = await uploadBlobToFirebaseStorage(targetPath, input.audioBlob, input.audioBlob.type || 'audio/wav');
    if (uploaded?.downloadUrl) {
      finalUrl = uploaded.downloadUrl;
      storagePath = uploaded.storagePath;
    } else if (!finalUrl) {
      finalUrl = URL.createObjectURL(input.audioBlob);
      source = 'ai_synth';
    }
  }

  if (!finalUrl) {
    throw new Error('An audio file or URL is required to save background music.');
  }

  const record: FirebaseBackgroundMusicTrack = {
    id: trackId,
    title: String(input.title || 'Vixora Background Track').trim().slice(0, 160),
    mood: String(input.mood || 'upbeat').trim().slice(0, 60),
    genre: String(input.genre || input.mood || 'afrobeats').trim().slice(0, 60),
    bpm: typeof input.bpm === 'number' && input.bpm >= 40 && input.bpm <= 240 ? Math.round(input.bpm) : 106,
    durationSec: typeof input.durationSec === 'number' ? Math.round(input.durationSec) : 30,
    description: String(input.description || 'Firebase-backed background track for Vixora AI & jingles.').trim().slice(0, 500),
    artist: String(input.artist || 'Vixora Studio Audio').trim().slice(0, 120),
    audioUrl: finalUrl.slice(0, 2048),
    storagePath: storagePath || undefined,
    firebaseUid: uid,
    supabaseUserId: input.supabaseUserId ? String(input.supabaseUserId).slice(0, 128) : undefined,
    isPublic: Boolean(input.isPublic),
    source,
    createdAt: new Date().toISOString(),
  };

  // Only persist non-blob HTTPS URLs in Firestore
  if (!record.audioUrl.startsWith('blob:')) {
    try {
      await setDoc(doc(db, 'background_music', trackId), record, { merge: true });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `background_music/${trackId}`);
    }
  }

  return record;
}

export async function fetchFirebaseBackgroundMusic(options?: {
  mood?: string;
  queryText?: string;
  includePresets?: boolean;
}): Promise<FirebaseBackgroundMusicTrack[]> {
  const uid = await getFirebaseAuthUid();
  const byId = new Map<string, FirebaseBackgroundMusicTrack>();

  if (uid) {
    const queries = [
      query(collection(db, 'background_music'), where('firebaseUid', '==', uid), limit(30)),
      query(collection(db, 'background_music'), where('isPublic', '==', true), limit(40)),
    ];

    for (const q of queries) {
      try {
        const snap = await getDocs(q);
        snap.forEach((docSnap) => {
          const data = docSnap.data() as Partial<FirebaseBackgroundMusicTrack>;
          if (!data?.audioUrl) return;
          const id = data.id || docSnap.id;
          byId.set(id, {
            id,
            title: data.title || 'Saved Track',
            mood: data.mood || 'upbeat',
            genre: data.genre || data.mood || 'custom',
            bpm: data.bpm,
            durationSec: data.durationSec,
            description: data.description || 'Stored in Firebase Storage',
            artist: data.artist || 'Firebase Cloud Audio',
            audioUrl: data.audioUrl,
            storagePath: data.storagePath,
            firebaseUid: data.firebaseUid || uid,
            supabaseUserId: data.supabaseUserId,
            isPublic: Boolean(data.isPublic),
            source: data.source || 'firebase_storage',
            createdAt: data.createdAt || new Date().toISOString(),
          });
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.LIST, 'background_music');
      }
    }
  }

  const firebaseTracks = Array.from(byId.values()).sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );

  const includePresets = options?.includePresets !== false;
  const presetTracks: FirebaseBackgroundMusicTrack[] = includePresets
    ? PRESET_MUSIC_TRACKS.map((track) => ({
        id: track.id,
        title: track.name,
        mood: track.mood,
        genre: track.mood,
        description: track.description,
        artist: 'Vixora Curated Library',
        audioUrl: track.url,
        firebaseUid: 'preset',
        isPublic: true,
        source: 'preset',
        createdAt: '2026-01-01T00:00:00.000Z',
      }))
    : [];

  let combined = [...firebaseTracks, ...presetTracks.filter((p) => !byId.has(p.id))];

  const moodFilter = options?.mood?.trim().toLowerCase();
  const searchFilter = options?.queryText?.trim().toLowerCase();

  if (moodFilter) {
    const exactMood = combined.filter(
      (t) =>
        t.mood.toLowerCase().includes(moodFilter) ||
        (t.genre || '').toLowerCase().includes(moodFilter) ||
        t.title.toLowerCase().includes(moodFilter)
    );
    if (exactMood.length > 0) combined = exactMood;
  }

  if (searchFilter) {
    const terms = searchFilter.split(/\s+/).filter((w) => w.length > 2);
    if (terms.length > 0) {
      const matched = combined.filter((t) => {
        const hay = `${t.title} ${t.mood} ${t.genre || ''} ${t.description}`.toLowerCase();
        return terms.some((term) => hay.includes(term));
      });
      if (matched.length > 0) combined = matched;
    }
  }

  return combined;
}

export async function deleteBackgroundMusicFromFirebase(track: {
  id: string;
  storagePath?: string;
}): Promise<void> {
  await ensureFirebaseAuth();
  if (track.storagePath) {
    await deleteFirebaseStorageAsset(track.storagePath);
  }
  try {
    await deleteDoc(doc(db, 'background_music', track.id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `background_music/${track.id}`);
  }
}

export async function saveBrandJingleToFirebase(input: {
  id?: string;
  title: string;
  businessName: string;
  hookLine?: string;
  spokenScript: string;
  whatsappCaption?: string;
  styleId: JingleStyleId | string;
  dialect: NigerianDialectId | string;
  bpm: number;
  durationSec: number;
  mixBlob?: Blob;
  instrumentalBlob?: Blob;
  vocalBlob?: Blob;
  vocalBase64?: string;
  mixUrl?: string;
  instrumentalUrl?: string;
  vocalUrl?: string;
  supabaseUserId?: string;
}): Promise<FirebaseBrandJingleRecord> {
  const uid = await getFirebaseAuthUid();
  if (!uid) {
    throw new Error('Firebase authentication is not ready yet.');
  }

  const jingleId = sanitizeFirebaseId(input.id || `jingle_${Date.now()}`, 'jingle');

  let mixUrl = input.mixUrl?.startsWith('http') ? input.mixUrl : '';
  let mixStoragePath = '';
  if (input.mixBlob) {
    const uploadedMix = await uploadBlobToFirebaseStorage(
      `brand_jingles/${uid}/${jingleId}/mix.wav`,
      input.mixBlob,
      'audio/wav'
    );
    if (uploadedMix) {
      mixUrl = uploadedMix.downloadUrl;
      mixStoragePath = uploadedMix.storagePath;
    }
  }

  let instrumentalUrl = input.instrumentalUrl?.startsWith('http') ? input.instrumentalUrl : '';
  let instrumentalStoragePath = '';
  if (input.instrumentalBlob) {
    const uploadedInstr = await uploadBlobToFirebaseStorage(
      `brand_jingles/${uid}/${jingleId}/instrumental.wav`,
      input.instrumentalBlob,
      'audio/wav'
    );
    if (uploadedInstr) {
      instrumentalUrl = uploadedInstr.downloadUrl;
      instrumentalStoragePath = uploadedInstr.storagePath;
    }
  }

  let vocalUrl = input.vocalUrl?.startsWith('http') ? input.vocalUrl : '';
  let vocalStoragePath = '';
  const resolvedVocalBlob =
    input.vocalBlob || (input.vocalBase64 ? base64ToAudioBlob(input.vocalBase64, 'audio/wav') : undefined);
  if (resolvedVocalBlob) {
    const uploadedVocal = await uploadBlobToFirebaseStorage(
      `brand_jingles/${uid}/${jingleId}/vocal.wav`,
      resolvedVocalBlob,
      'audio/wav'
    );
    if (uploadedVocal) {
      vocalUrl = uploadedVocal.downloadUrl;
      vocalStoragePath = uploadedVocal.storagePath;
    }
  }

  const record: FirebaseBrandJingleRecord = {
    id: jingleId,
    title: String(input.title || `${input.businessName} Brand Jingle`).trim().slice(0, 160),
    businessName: String(input.businessName || 'GGD Brand').trim().slice(0, 160),
    hookLine: String(input.hookLine || '').trim().slice(0, 300),
    spokenScript: String(input.spokenScript || '').trim().slice(0, 4000),
    whatsappCaption: String(input.whatsappCaption || '').trim().slice(0, 2000),
    styleId: String(input.styleId || 'afrobeats').slice(0, 50),
    dialect: String(input.dialect || 'pidgin_hype').slice(0, 50),
    bpm: Math.max(40, Math.min(240, Math.round(Number(input.bpm) || 106))),
    durationSec: Math.max(1, Math.round(Number(input.durationSec) || 28)),
    mixUrl: mixUrl || undefined,
    vocalUrl: vocalUrl || undefined,
    instrumentalUrl: instrumentalUrl || undefined,
    mixStoragePath: mixStoragePath || undefined,
    vocalStoragePath: vocalStoragePath || undefined,
    instrumentalStoragePath: instrumentalStoragePath || undefined,
    firebaseUid: uid,
    supabaseUserId: input.supabaseUserId ? String(input.supabaseUserId).slice(0, 128) : undefined,
    createdAt: new Date().toISOString(),
  };

  try {
    await setDoc(doc(db, 'brand_jingles', jingleId), record, { merge: true });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `brand_jingles/${jingleId}`);
  }

  return record;
}

export async function fetchBrandJinglesFromFirebase(maxCount = 20): Promise<FirebaseBrandJingleRecord[]> {
  const uid = await getFirebaseAuthUid();
  if (!uid) return [];
  try {
    const q = query(
      collection(db, 'brand_jingles'),
      where('firebaseUid', '==', uid),
      limit(maxCount)
    );
    const snap = await getDocs(q);
    const items: FirebaseBrandJingleRecord[] = [];
    snap.forEach((docSnap) => {
      const data = docSnap.data() as FirebaseBrandJingleRecord;
      if (data?.spokenScript) {
        items.push({ ...data, id: data.id || docSnap.id });
      }
    });
    return items.sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'brand_jingles');
    return [];
  }
}

export async function deleteBrandJingleFromFirebase(jingle: {
  id: string;
  mixStoragePath?: string;
  vocalStoragePath?: string;
  instrumentalStoragePath?: string;
}): Promise<void> {
  await ensureFirebaseAuth();
  await Promise.allSettled([
    deleteFirebaseStorageAsset(jingle.mixStoragePath),
    deleteFirebaseStorageAsset(jingle.vocalStoragePath),
    deleteFirebaseStorageAsset(jingle.instrumentalStoragePath),
  ]);
  try {
    await deleteDoc(doc(db, 'brand_jingles', jingle.id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `brand_jingles/${jingle.id}`);
  }
}

export function sanitizeMessagesForFirestore<T extends Record<string, any>>(messages: T[]): string {
  const compact = messages.slice(-25).map((msg) => {
    const next: Record<string, any> = { ...msg };
    // Never store large inline base64 or ephemeral blob URLs inside Firestore chat documents
    if (typeof next.imageUrl === 'string' && (next.imageUrl.startsWith('data:') || next.imageUrl.startsWith('blob:'))) {
      delete next.imageUrl;
    }
    if (next.bannerAdResult && typeof next.bannerAdResult.imageUrl === 'string' && next.bannerAdResult.imageUrl.startsWith('data:')) {
      next.bannerAdResult = { ...next.bannerAdResult, imageUrl: '' };
    }
    if (next.voiceoverResult && typeof next.voiceoverResult.audioUrl === 'string' && next.voiceoverResult.audioUrl.startsWith('data:')) {
      next.voiceoverResult = { ...next.voiceoverResult, audioUrl: '' };
    }
    if (next.jingleResult) {
      const jr = { ...next.jingleResult };
      if (typeof jr.mixUrl === 'string' && jr.mixUrl.startsWith('blob:')) delete jr.mixUrl;
      if (typeof jr.vocalUrl === 'string' && jr.vocalUrl.startsWith('blob:')) delete jr.vocalUrl;
      if (typeof jr.instrumentalUrl === 'string' && jr.instrumentalUrl.startsWith('blob:')) delete jr.instrumentalUrl;
      next.jingleResult = jr;
    }
    return next;
  });
  let serialized = JSON.stringify(compact);
  if (serialized.length > 700000) {
    serialized = JSON.stringify(compact.slice(-10));
  }
  return serialized;
}

export async function syncAiChatHistoryToFirebase<T extends Record<string, any>>(
  messages: T[],
  activeModel: string,
  supabaseUserId?: string
): Promise<boolean> {
  const uid = await getFirebaseAuthUid();
  if (!uid) return false;
  try {
    const messagesJson = sanitizeMessagesForFirestore(messages);
    const now = new Date().toISOString();
    await setDoc(
      doc(db, 'ai_chat_histories', uid),
      {
        id: uid,
        firebaseUid: uid,
        supabaseUserId: supabaseUserId || '',
        activeModel: String(activeModel || '').slice(0, 120),
        messagesJson,
        updatedAt: now,
        createdAt: now,
      },
      { merge: true }
    );
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `ai_chat_histories/${uid}`);
    return false;
  }
}

export async function loadAiChatHistoryFromFirebase<T = any>(): Promise<{
  messages: T[];
  activeModel?: string;
} | null> {
  const uid = await getFirebaseAuthUid();
  if (!uid) return null;
  try {
    const snap = await getDoc(doc(db, 'ai_chat_histories', uid));
    if (!snap.exists()) return null;
    const data = snap.data() as { messagesJson?: string; activeModel?: string };
    const parsed = JSON.parse(data.messagesJson || '[]');
    if (!Array.isArray(parsed)) return null;
    return {
      messages: parsed as T[],
      activeModel: data.activeModel,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `ai_chat_histories/${uid}`);
    return null;
  }
}

export async function clearAiChatHistoryInFirebase(): Promise<void> {
  const uid = await getFirebaseAuthUid();
  if (!uid) return;
  try {
    await deleteDoc(doc(db, 'ai_chat_histories', uid));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `ai_chat_histories/${uid}`);
  }
}

export async function saveFirebaseAiEnvironmentConfig(
  config: Omit<FirebaseAiEnvironmentConfig, 'projectId' | 'storageBucket' | 'firestoreDatabaseId' | 'updatedAt'>
): Promise<void> {
  const uid = await getFirebaseAuthUid();
  const envInfo = getFirebaseEnvironmentInfo();
  const payload: FirebaseAiEnvironmentConfig = {
    ...config,
    projectId: envInfo.projectId,
    storageBucket: envInfo.storageBucket,
    firestoreDatabaseId: envInfo.firestoreDatabaseId,
    updatedAt: new Date().toISOString(),
  };

  try {
    await setDoc(
      doc(db, 'admin_settings', 'vixora_ai_environment'),
      {
        key: 'vixora_ai_environment',
        value: JSON.stringify(payload),
        updatedBy: uid || 'admin',
        updatedAt: payload.updatedAt,
      },
      { merge: true }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'admin_settings/vixora_ai_environment');
  }
}

export async function fetchFirebaseAiEnvironmentConfig(): Promise<FirebaseAiEnvironmentConfig | null> {
  try {
    await ensureFirebaseAuth();
    const snap = await getDoc(doc(db, 'admin_settings', 'vixora_ai_environment'));
    if (!snap.exists()) return null;
    const data = snap.data() as { value?: string };
    if (!data?.value) return null;
    return JSON.parse(data.value) as FirebaseAiEnvironmentConfig;
  } catch {
    return null;
  }
}

export async function fetchFirebaseAiStudioAssets(): Promise<FirebaseAiStudioAssetsSummary> {
  const uid = await getFirebaseAuthUid();
  const environment = getFirebaseEnvironmentInfo();

  if (!uid) {
    return {
      environment,
      firebaseUid: null,
      jingles: [],
      backgroundMusic: [],
      voiceovers: [],
      videos: [],
    };
  }

  const [jinglesRes, musicRes, voiceoversRes, videosRes] = await Promise.allSettled([
    fetchBrandJinglesFromFirebase(15),
    fetchFirebaseBackgroundMusic({ includePresets: false }),
    getDocs(query(collection(db, 'voiceovers'), where('userId', '==', uid), limit(15))),
    getDocs(query(collection(db, 'videos'), where('userId', '==', uid), limit(15))),
  ]);

  const voiceovers: FirebaseAiStudioAssetsSummary['voiceovers'] = [];
  if (voiceoversRes.status === 'fulfilled') {
    voiceoversRes.value.forEach((d) => {
      const data = d.data() as any;
      voiceovers.push({
        id: data.id || d.id,
        text: data.text || '',
        audioUrl: data.audioUrl || (data.audioBase64 ? `data:audio/wav;base64,${data.audioBase64}` : undefined),
        date: data.date || data.createdAt || '',
      });
    });
  }

  const videos: FirebaseAiStudioAssetsSummary['videos'] = [];
  if (videosRes.status === 'fulfilled') {
    videosRes.value.forEach((d) => {
      const data = d.data() as any;
      videos.push({
        id: data.id || d.id,
        topic: data.topic || 'Vixora Video',
        videoUrl: data.videoUrl,
        date: data.date || data.createdAt || '',
      });
    });
  }

  return {
    environment,
    firebaseUid: uid,
    jingles: jinglesRes.status === 'fulfilled' ? jinglesRes.value : [],
    backgroundMusic: musicRes.status === 'fulfilled' ? musicRes.value : [],
    voiceovers,
    videos,
  };
}
