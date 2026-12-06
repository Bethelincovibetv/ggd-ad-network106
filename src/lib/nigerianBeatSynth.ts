export type JingleStyleId = 'afrobeats' | 'amapiano' | 'highlife' | 'afropop' | 'fuji_fiesta';
export type NigerianDialectId = 'pidgin_hype' | 'radio_english' | 'yoruba_blend' | 'igbo_blend' | 'hausa_blend';

export interface NigerianJingleStyleOption {
  id: JingleStyleId;
  label: string;
  defaultBpm: number;
  summary: string;
  rootMidi: number;
  progressionSemitones: number[][];
}

export const NIGERIAN_JINGLE_STYLES: NigerianJingleStyleOption[] = [
  {
    id: 'afrobeats',
    label: 'Afrobeats Groove',
    defaultBpm: 106,
    summary: 'Syncopated shaker, rimshot clave, warm bass & Lagos marimba plucks',
    rootMidi: 53, // F3
    progressionSemitones: [
      [0, 3, 7, 10],
      [-4, 0, 3, 7],
      [-2, 2, 5, 10],
      [-5, -1, 2, 7],
    ],
  },
  {
    id: 'amapiano',
    label: 'Amapiano Log-Drum',
    defaultBpm: 114,
    summary: 'Deep bouncing log-drum bassline, crisp shakers & soulful Rhodes chords',
    rootMidi: 50, // D3
    progressionSemitones: [
      [0, 3, 7, 10],
      [-2, 2, 5, 9],
      [-4, 0, 3, 7],
      [-5, -2, 2, 5],
    ],
  },
  {
    id: 'highlife',
    label: 'Highlife Brass & Guitar',
    defaultBpm: 100,
    summary: 'Joyful palm-wine guitar chord arpeggios, cowbell & festive horn swells',
    rootMidi: 55, // G3
    progressionSemitones: [
      [0, 4, 7],
      [5, 9, 12],
      [7, 11, 14],
      [0, 4, 7],
    ],
  },
  {
    id: 'afropop',
    label: 'Afro-Pop Luxe Brand',
    defaultBpm: 102,
    summary: 'Modern sleek fintech & lifestyle synth pads with bright melodic bell hits',
    rootMidi: 57, // A3
    progressionSemitones: [
      [0, 3, 7, 12],
      [-4, 0, 4, 7],
      [-2, 2, 5, 9],
      [-5, -1, 2, 7],
    ],
  },
  {
    id: 'fuji_fiesta',
    label: 'Fuji Talking-Drum Fiesta',
    defaultBpm: 118,
    summary: 'Talking drum pitch glides, agogo bell syncopation & street market energy',
    rootMidi: 52, // E3
    progressionSemitones: [
      [0, 3, 7],
      [3, 7, 10],
      [5, 8, 12],
      [2, 5, 9],
    ],
  },
];

export const NIGERIAN_DIALECT_OPTIONS: Array<{
  id: NigerianDialectId;
  label: string;
  hint: string;
}> = [
  { id: 'pidgin_hype', label: 'Lagos Pidgin Hype', hint: 'Catchy street-smart Nigerian Pidgin + English' },
  { id: 'radio_english', label: 'Radio Pro English', hint: 'Crisp Lagos/Abuja FM broadcast tone' },
  { id: 'yoruba_blend', label: 'Pidgin + Yoruba', hint: 'Oya! Gbe body! Southwest Lagos energy' },
  { id: 'igbo_blend', label: 'Pidgin + Igbo', hint: 'Nwanne! Original confirm commerce appeal' },
  { id: 'hausa_blend', label: 'English + Hausa', hint: 'Sannu da zuwa! Warm Northern market vibe' },
];

export const PRESENTER_VOICES = [
  { id: 'Kore', label: 'Kore — Warm Brand Host' },
  { id: 'Puck', label: 'Puck — High-Energy Hype' },
  { id: 'Fenrir', label: 'Fenrir — Deep Radio Bass' },
  { id: 'Zephyr', label: 'Zephyr — Bright Lifestyle Voice' },
  { id: 'Charon', label: 'Charon — Authoritative Corporate' },
] as const;

export interface BusinessInfoForJingle {
  businessName: string;
  category: string;
  cityOrState: string;
  productsSummary: string;
  promoOffer: string;
  tagline: string;
  phoneOrWhatsapp: string;
  website: string;
}

export function extractBusinessContextForJingle(params: {
  businessProfile?: Record<string, any> | null;
  userProfile?: Record<string, any> | null;
  categories?: Array<{ id?: string; name?: string }>;
  listings?: Array<{ title?: string; price?: number; listing_type?: string; is_active?: boolean }>;
}): BusinessInfoForJingle {
  const bp = params.businessProfile || {};
  const up = params.userProfile || {};
  const categories = params.categories || [];
  const activeListings = (params.listings || []).filter((item) => item?.is_active !== false && item?.title);

  const matchedCategory = categories.find((c) => c.id && c.id === bp.category_id)?.name;
  const topListingsText = activeListings
    .slice(0, 4)
    .map((item) => {
      const priceNum = Number(item.price || 0);
      return priceNum > 0 ? `${item.title} (₦${priceNum.toLocaleString('en-NG')})` : String(item.title);
    })
    .join(', ');

  const rawState = String(bp.state || up.state || '').trim();
  const rawCity = String(up.city || '').trim();
  const rawAddress = String(bp.address || up.business_location || '').trim();
  const cityOrState =
    [rawCity, rawState].filter(Boolean).join(', ') ||
    rawAddress ||
    'Lagos & Nationwide, Nigeria';

  const rawWhatsapp = String(bp.whatsapp_link || up.whatsapp_number || bp.phone_number || up.business_phone || '').trim();
  const cleanPhoneOrWhatsapp = rawWhatsapp
    .replace(/^https?:\/\/(wa\.me\/?|api\.whatsapp\.com\/send\?phone=)/i, '')
    .replace(/^\/+/, '');

  const businessName = String(
    bp.business_name || up.business_name || up.display_name || ''
  ).trim();

  const category = String(
    matchedCategory || up.business_category || up.industry || 'General Commerce & Services'
  ).trim();

  const descriptionText = String(bp.description || up.business_description || '').trim();
  const productsSummary = topListingsText || descriptionText || '';

  return {
    businessName,
    category,
    cityOrState,
    productsSummary,
    promoOffer: '',
    tagline: descriptionText.split(/[.!?]/)[0]?.trim().slice(0, 120) || '',
    phoneOrWhatsapp: cleanPhoneOrWhatsapp,
    website: String(bp.website_link || up.business_website || '').trim(),
  };
}

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function createNoiseBuffer(ctx: BaseAudioContext, durationSec: number): AudioBuffer {
  const sampleCount = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
  const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
  const channel = buffer.getChannelData(0);
  for (let i = 0; i < sampleCount; i++) {
    channel[i] = Math.random() * 2 - 1;
  }
  return buffer;
}

function triggerKick(ctx: BaseAudioContext, dest: AudioNode, time: number, gainAmount = 0.72) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(132, time);
  osc.frequency.exponentialRampToValueAtTime(46, time + 0.13);

  gain.gain.setValueAtTime(gainAmount, time);
  gain.gain.exponentialRampToValueAtTime(0.001, time + 0.22);

  osc.connect(gain);
  gain.connect(dest);
  osc.start(time);
  osc.stop(time + 0.24);
}

function triggerRimOrSnare(ctx: BaseAudioContext, dest: AudioNode, noiseBuffer: AudioBuffer, time: number, toneGain = 0.25) {
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer;
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(1800, time);
  filter.Q.setValueAtTime(1.6, time);

  const g = ctx.createGain();
  g.gain.setValueAtTime(toneGain, time);
  g.gain.exponentialRampToValueAtTime(0.001, time + 0.085);

  src.connect(filter);
  filter.connect(g);
  g.connect(dest);
  src.start(time);
  src.stop(time + 0.095);

  const wood = ctx.createOscillator();
  const wg = ctx.createGain();
  wood.type = 'triangle';
  wood.frequency.setValueAtTime(410, time);
  wood.frequency.exponentialRampToValueAtTime(220, time + 0.04);
  wg.gain.setValueAtTime(toneGain * 0.75, time);
  wg.gain.exponentialRampToValueAtTime(0.001, time + 0.055);
  wood.connect(wg);
  wg.connect(dest);
  wood.start(time);
  wood.stop(time + 0.06);
}

function triggerShaker(ctx: BaseAudioContext, dest: AudioNode, noiseBuffer: AudioBuffer, time: number, gainAmount = 0.09) {
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer;
  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.setValueAtTime(5400, time);
  const g = ctx.createGain();
  g.gain.setValueAtTime(gainAmount, time);
  g.gain.exponentialRampToValueAtTime(0.001, time + 0.045);

  src.connect(hp);
  hp.connect(g);
  g.connect(dest);
  src.start(time);
  src.stop(time + 0.055);
}

function triggerTalkingOrLogDrum(
  ctx: BaseAudioContext,
  dest: AudioNode,
  time: number,
  startFreq: number,
  endFreq: number,
  duration = 0.24,
  gainAmount = 0.36
) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(startFreq, time);
  osc.frequency.exponentialRampToValueAtTime(Math.max(42, endFreq), time + duration * 0.85);

  gain.gain.setValueAtTime(gainAmount, time);
  gain.gain.exponentialRampToValueAtTime(0.001, time + duration);

  osc.connect(gain);
  gain.connect(dest);
  osc.start(time);
  osc.stop(time + duration + 0.02);
}

function triggerPluckNote(
  ctx: BaseAudioContext,
  dest: AudioNode,
  time: number,
  freq: number,
  duration = 0.26,
  gainAmount = 0.14,
  type: OscillatorType = 'triangle'
) {
  const osc = ctx.createOscillator();
  const filter = ctx.createBiquadFilter();
  const gain = ctx.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(freq, time);
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(freq * 4.5, time);
  filter.frequency.exponentialRampToValueAtTime(Math.max(260, freq * 1.4), time + duration);

  gain.gain.setValueAtTime(0.001, time);
  gain.gain.linearRampToValueAtTime(gainAmount, time + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.001, time + duration);

  osc.connect(filter);
  filter.connect(gain);
  gain.connect(dest);
  osc.start(time);
  osc.stop(time + duration + 0.02);
}

export function encodeAudioBufferToWav(audioBuffer: AudioBuffer): Blob {
  const numChannels = audioBuffer.numberOfChannels;
  const sampleRate = audioBuffer.sampleRate;
  const length = audioBuffer.length * numChannels * 2;
  const buffer = new ArrayBuffer(44 + length);
  const view = new DataView(buffer);

  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + length, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * numChannels * 2, true);
  view.setUint16(32, numChannels * 2, true);
  view.setUint16(34, 16, true);
  writeString(36, 'data');
  view.setUint32(40, length, true);

  const channels: Float32Array[] = [];
  for (let c = 0; c < numChannels; c++) {
    channels.push(audioBuffer.getChannelData(c));
  }

  let offset = 44;
  for (let i = 0; i < audioBuffer.length; i++) {
    for (let c = 0; c < numChannels; c++) {
      const sample = Math.max(-1, Math.min(1, channels[c][i]));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += 2;
    }
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

export function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binaryString = atob(base64);
  const bytes = new Uint8Array(binaryString.length);
  for (let i = 0; i < binaryString.length; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes.buffer;
}

export async function renderNigerianJingleMix(options: {
  vocalBase64: string | null;
  styleId: JingleStyleId;
  bpm?: number;
  beatGain?: number;
  vocalGain?: number;
  durationFallbackSec?: number;
  includeBeat?: boolean;
}): Promise<{
  mixBlob: Blob;
  instrumentalBlob: Blob;
  durationSec: number;
}> {
  if (typeof window === 'undefined' || (!window.OfflineAudioContext && !(window as any).webkitOfflineAudioContext)) {
    throw new Error('Web Audio rendering is not supported in this browser.');
  }

  const OfflineCtx = window.OfflineAudioContext || (window as any).webkitOfflineAudioContext;
  const sampleRate = 44100;
  const style = NIGERIAN_JINGLE_STYLES.find((s) => s.id === options.styleId) || NIGERIAN_JINGLE_STYLES[0];
  const bpm = Math.max(84, Math.min(136, options.bpm || style.defaultBpm));
  const beatVolume = Math.max(0, Math.min(1.2, options.beatGain ?? 0.58));
  const vocalVolume = Math.max(0.1, Math.min(1.5, options.vocalGain ?? 1.05));
  const includeBeat = options.includeBeat !== false;

  // Decode vocal WAV first (when available) so instrumental duration wraps cleanly around it
  let decodedVocal: AudioBuffer | null = null;
  if (options.vocalBase64) {
    const tempCtx = new OfflineCtx(1, sampleRate, sampleRate);
    const vocalArrayBuf = base64ToArrayBuffer(options.vocalBase64);
    decodedVocal = await tempCtx.decodeAudioData(vocalArrayBuf.slice(0));
  }

  const introSec = decodedVocal && includeBeat ? 1.35 : 0;
  const outroSec = decodedVocal && includeBeat ? 1.8 : 0.4;
  const totalSec = decodedVocal
    ? Math.max(6, introSec + decodedVocal.duration + outroSec)
    : Math.max(8, options.durationFallbackSec || 16);

  const renderGroove = async (withVocal: boolean): Promise<AudioBuffer> => {
    const frameCount = Math.ceil(totalSec * sampleRate);
    const ctx = new OfflineCtx(2, frameCount, sampleRate);

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.setValueAtTime(-14, 0);
    compressor.knee.setValueAtTime(16, 0);
    compressor.ratio.setValueAtTime(3.2, 0);
    compressor.attack.setValueAtTime(0.008, 0);
    compressor.release.setValueAtTime(0.18, 0);
    compressor.connect(ctx.destination);

    // Beat bus with broadcast ducking around the voiceover
    const beatBus = ctx.createGain();
    beatBus.gain.setValueAtTime(includeBeat ? beatVolume : 0, 0);
    if (includeBeat && withVocal && decodedVocal) {
      const duckAt = Math.max(0.05, introSec - 0.12);
      const restoreAt = introSec + decodedVocal.duration;
      beatBus.gain.setValueAtTime(beatVolume, 0);
      beatBus.gain.linearRampToValueAtTime(beatVolume * 0.48, duckAt + 0.25);
      beatBus.gain.setValueAtTime(beatVolume * 0.48, restoreAt);
      beatBus.gain.linearRampToValueAtTime(beatVolume * 0.92, Math.min(totalSec - 0.8, restoreAt + 0.4));
      beatBus.gain.linearRampToValueAtTime(0.001, totalSec);
    } else if (includeBeat) {
      beatBus.gain.setValueAtTime(beatVolume, Math.max(0, totalSec - 1.0));
      beatBus.gain.linearRampToValueAtTime(0.001, totalSec);
    }
    beatBus.connect(compressor);

    if (includeBeat) {
      const stepSec = 60 / bpm / 4; // 16th-note resolution
      const noiseBuf = createNoiseBuffer(ctx, 0.12);
      const totalSteps = Math.floor((totalSec - 0.15) / stepSec);

      for (let step = 0; step < totalSteps; step++) {
        const t = 0.04 + step * stepSec;
        const barIdx = Math.floor(step / 16);
        const stepInBar = step % 16;
        const chord = style.progressionSemitones[barIdx % style.progressionSemitones.length];
        const rootNote = style.rootMidi + chord[0];

        // Kick patterns tailored by Nigerian genre
        if (options.styleId === 'amapiano') {
          if (stepInBar === 0 || stepInBar === 4 || stepInBar === 8 || stepInBar === 12) {
            triggerKick(ctx, beatBus, t, 0.68);
          }
          if (stepInBar === 3 || stepInBar === 6 || stepInBar === 10 || stepInBar === 14) {
            const logPitch = midiToFreq(rootNote - 12 + (stepInBar === 14 ? 7 : 0));
            triggerTalkingOrLogDrum(ctx, beatBus, t, logPitch * 1.45, logPitch * 0.88, 0.26, 0.42);
          }
        } else if (options.styleId === 'fuji_fiesta') {
          if (stepInBar === 0 || stepInBar === 3 || stepInBar === 6 || stepInBar === 10 || stepInBar === 12) {
            triggerKick(ctx, beatBus, t, 0.62);
          }
          if (stepInBar === 2 || stepInBar === 5 || stepInBar === 8 || stepInBar === 11 || stepInBar === 14) {
            const hi = stepInBar % 4 === 2 ? 210 : 155;
            const lo = stepInBar % 4 === 2 ? 140 : 108;
            triggerTalkingOrLogDrum(ctx, beatBus, t, hi, lo, 0.18, 0.35);
          }
        } else {
          // Authentic Afrobeats / Highlife / Afro-Pop 3-3-2 / 4-on-floor bounce
          if (stepInBar === 0 || stepInBar === 6 || stepInBar === 10 || (options.styleId === 'highlife' && stepInBar === 8)) {
            triggerKick(ctx, beatBus, t, 0.65);
          }
        }

        // Afrobeats rimshot clave (classic 3-2 / syncopated pocket)
        if (stepInBar === 3 || stepInBar === 6 || stepInBar === 11 || stepInBar === 14) {
          triggerRimOrSnare(ctx, beatBus, noiseBuf, t, options.styleId === 'afropop' ? 0.28 : 0.24);
        }

        // Continuous shaker pocket
        if (stepInBar % 2 === 0 || options.styleId === 'amapiano') {
          triggerShaker(ctx, beatBus, noiseBuf, t, stepInBar % 4 === 0 ? 0.095 : 0.055);
        }

        // Warm Bassline on bar root & fifth
        if (stepInBar === 0 || stepInBar === 6 || stepInBar === 10) {
          const bassMidi = rootNote - 12 + (stepInBar === 10 ? 7 : 0);
          triggerPluckNote(ctx, beatBus, t, midiToFreq(bassMidi), 0.28, 0.22, 'sine');
        }

        // Chords & Plucks (Rhodes / Palm-wine guitar / Marimba feel)
        if (stepInBar === 0 || stepInBar === 4 || stepInBar === 12) {
          chord.forEach((semi, idx) => {
            const noteTime = options.styleId === 'highlife' ? t + idx * 0.045 : t;
            const synthWave: OscillatorType = options.styleId === 'afropop' ? 'sine' : 'triangle';
            triggerPluckNote(ctx, beatBus, noteTime, midiToFreq(style.rootMidi + 12 + semi), 0.34, 0.095, synthWave);
          });
        }
        if (stepInBar === 7 || stepInBar === 15) {
          const topNote = style.rootMidi + 12 + chord[chord.length - 1];
          triggerPluckNote(ctx, beatBus, t, midiToFreq(topNote), 0.2, 0.11, 'sine');
        }
      }
    }

    if (withVocal && decodedVocal) {
      const vocalSrc = ctx.createBufferSource();
      vocalSrc.buffer = decodedVocal;
      const vocalGainNode = ctx.createGain();
      vocalGainNode.gain.setValueAtTime(vocalVolume, 0);
      vocalSrc.connect(vocalGainNode);
      vocalGainNode.connect(compressor);
      vocalSrc.start(introSec);
    }

    return ctx.startRendering();
  };

  const [mixBuffer, instrumentalBuffer] = await Promise.all([
    renderGroove(Boolean(decodedVocal)),
    renderGroove(false),
  ]);

  return {
    mixBlob: encodeAudioBufferToWav(mixBuffer),
    instrumentalBlob: encodeAudioBufferToWav(instrumentalBuffer),
    durationSec: Number(totalSec.toFixed(1)),
  };
}
