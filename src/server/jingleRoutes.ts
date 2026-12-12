import type { Express, Request, Response } from 'express';
import { GoogleGenAI, Type } from '@google/genai';

export interface JingleRouteDeps {
  getCandidateGeminiKeys: (explicitKey?: string) => Promise<string[]>;
  refreshServerFeatureToggles: () => Promise<Record<string, boolean>>;
  isServerFeatureEnabled: (key: string, toggles: Record<string, boolean>) => boolean;
  getServerSupabaseConfig: () => { url: string; key: string };
}

export interface AuthenticatedAccessResult {
  allowed: boolean;
  status: number;
  error?: string;
  userId?: string;
  email?: string;
  isAdmin?: boolean;
}

const SUPER_ADMIN_EMAILS = new Set([
  'goodgiftdigital@gmail.com',
  'accessa787@gmail.com',
  'bethelincovibetv@gmail.com',
]);

export type NigerianDialectId = 'pidgin_hype' | 'radio_english' | 'yoruba_blend' | 'igbo_blend' | 'hausa_blend';
export type JingleStyleId = 'afrobeats' | 'amapiano' | 'highlife' | 'afropop' | 'fuji_fiesta';
export type JingleDurationMode = '15s' | '30s';
export type JingleSpeakerMode = 'single' | 'dual';

export interface JingleScriptRequestBody {
  businessName?: string;
  category?: string;
  cityOrState?: string;
  productsSummary?: string;
  promoOffer?: string;
  tagline?: string;
  phoneOrWhatsapp?: string;
  website?: string;
  style?: JingleStyleId;
  dialect?: NigerianDialectId;
  durationMode?: JingleDurationMode;
  speakerMode?: JingleSpeakerMode;
}

const DIALECT_DIRECTIONS: Record<NigerianDialectId, string> = {
  pidgin_hype:
    'Vibrant Nigerian Pidgin + crisp English mix ("Omo!", "No dulling!", "Confirm original!", "Order sharp-sharp!"). Energetic Lagos street-smart commercial hook.',
  radio_english:
    'Polished, charismatic Nigerian FM radio English ("Abuja to Lagos, trust...", "Visit us today!"). Warm, trustworthy, upbeat commercial announcer feel.',
  yoruba_blend:
    'Energetic Lagos English & Pidgin blended with catchy Yoruba phrases ("Oya!", "Gbe body!", "E ku ise!", "O dun gan!"). Musical, celebratory Lagos vibe.',
  igbo_blend:
    'High-energy Nigerian market English & Pidgin blended with authentic Igbo commerce phrases ("Nwanne!", "Original nke oma!", "Bia buru nke gi!"). Bold and persuasive.',
  hausa_blend:
    'Warm Nigerian English & light Pidgin blended with welcoming Hausa phrases ("Sannu da zuwa!", "Mai kyau sosai!", "Ku zo yau!"). Friendly Northern commercial appeal.',
};

const STYLE_DIRECTIONS: Record<JingleStyleId, string> = {
  afrobeats: 'Afrobeats street groove rhythm — punchy cadence, upbeat call-and-response hook.',
  amapiano: 'Amapiano log-drum party bounce — hype, modern youth energy, infectious chant.',
  highlife: 'Classic Nigerian Highlife — joyful, melodic, warm storytelling commercial feel.',
  afropop: 'Afro-Pop luxury brand — sleek, aspirational, rhythmic fintech/lifestyle polish.',
  fuji_fiesta: 'Fuji / Talking-Drum market fiesta — lively festival hype, fast memorable chant.',
};

export function sanitizeField(value: unknown, maxLen: number): string {
  return String(value ?? '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, maxLen);
}

export function buildNigerianJingleScriptPrompt(input: JingleScriptRequestBody): {
  prompt: string;
  targetWords: number;
  style: JingleStyleId;
  dialect: NigerianDialectId;
  durationMode: JingleDurationMode;
  speakerMode: JingleSpeakerMode;
} {
  const businessName = sanitizeField(input.businessName, 120) || 'GGD Verified Brand';
  const category = sanitizeField(input.category, 80) || 'Quality Products & Services';
  const cityOrState = sanitizeField(input.cityOrState, 80) || 'Lagos & Nationwide Nigeria';
  const productsSummary = sanitizeField(input.productsSummary, 350) || 'Trusted goods and fast nationwide delivery';
  const promoOffer = sanitizeField(input.promoOffer, 160);
  const tagline = sanitizeField(input.tagline, 160);
  const phoneOrWhatsapp = sanitizeField(input.phoneOrWhatsapp, 80);
  const website = sanitizeField(input.website, 120);

  const style: JingleStyleId = input.style && input.style in STYLE_DIRECTIONS ? input.style : 'afrobeats';
  const dialect: NigerianDialectId = input.dialect && input.dialect in DIALECT_DIRECTIONS ? input.dialect : 'pidgin_hype';
  const durationMode: JingleDurationMode = input.durationMode === '15s' ? '15s' : '30s';
  const speakerMode: JingleSpeakerMode = input.speakerMode === 'dual' ? 'dual' : 'single';
  const targetWords = durationMode === '15s' ? 40 : 75;

  const speakerInstruction =
    speakerMode === 'dual'
      ? `Write the spokenScript as a rapid 2-speaker radio hype dialogue between "MC Hype:" and "Brand Voice:" (4 to 6 short punchy turns total). Prefix every line cleanly with either "MC Hype:" or "Brand Voice:". Never include stage brackets like [music fades] inside spokenScript so the TTS announcer only speaks natural lines.`
      : `Write the spokenScript as a single-speaker commercial voiceover performed rhythmically over music. Start with a snappy 3-word Nigerian radio chant/hook, spotlight the business name twice, mention location/products/offer, and finish with a punchy call-to-action. Do NOT include stage brackets or sound cues like [beat drops] inside spokenScript — write only exact spoken words.`;

  const prompt = `You are Nigeria's top commercial radio jingle writer in Lagos & Abuja.
Craft an original, rhythmic, unforgettable Nigerian brand jingle grounded ONLY in these real business details:

Business Name: ${businessName}
Industry / Category: ${category}
Location / State: ${cityOrState}
Products / Services: ${productsSummary}
${promoOffer ? `Special Promo / Offer: ${promoOffer}` : ''}
${tagline ? `Brand Tagline: ${tagline}` : ''}
${phoneOrWhatsapp ? `WhatsApp / Phone: ${phoneOrWhatsapp}` : ''}
${website ? `Website / Handle: ${website}` : ''}

Musical Vibe: ${STYLE_DIRECTIONS[style]}
Nigerian Language & Delivery: ${DIALECT_DIRECTIONS[dialect]}
Spot Duration: ${durationMode} (strictly keep spokenScript concise around ${targetWords} words so it fits cleanly inside ${durationMode}).

${speakerInstruction}

Output JSON matching the schema strictly:
- title: short catchy title for this brand jingle
- hookLine: 1 short rhythmic Nigerian chant/tag line (under 10 words) featuring "${businessName}"
- spokenScript: the exact voice performance script (no markdown asterisks, no bracketed stage directions)
- whatsappCaption: ready-to-share promotional caption for WhatsApp Status / Reels / TikTok including contact details if given`;

  return { prompt, targetWords, style, dialect, durationMode, speakerMode };
}

export async function verifyJingleAccess(
  req: Request,
  deps: Pick<JingleRouteDeps, 'getServerSupabaseConfig' | 'refreshServerFeatureToggles' | 'isServerFeatureEnabled'>
): Promise<AuthenticatedAccessResult> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return { allowed: false, status: 401, error: 'Please sign in to create a Nigerian brand jingle.' };
  }

  const token = authHeader.substring(7).trim();
  if (!token || token === 'null' || token === 'undefined') {
    return { allowed: false, status: 401, error: 'Session expired. Please sign in again.' };
  }

  const { url: supabaseUrl, key: supabaseKey } = deps.getServerSupabaseConfig();
  try {
    const userRes = await fetch(`${supabaseUrl}/auth/v1/user`, {
      headers: {
        apikey: supabaseKey,
        Authorization: `Bearer ${token}`,
      },
    });
    if (!userRes.ok) {
      return { allowed: false, status: 401, error: 'Session verification failed. Please sign in again.' };
    }

    const userData = await userRes.json();
    const userId = userData?.id as string | undefined;
    const email = String(userData?.email || '').toLowerCase().trim();
    if (!userId) {
      return { allowed: false, status: 401, error: 'Invalid user session.' };
    }

    let isAdmin = SUPER_ADMIN_EMAILS.has(email);
    if (!isAdmin) {
      const roleRes = await fetch(`${supabaseUrl}/rest/v1/user_roles?user_id=eq.${userId}&role=eq.admin&select=role`, {
        headers: {
          apikey: supabaseKey,
          Authorization: `Bearer ${token}`,
        },
      });
      if (roleRes.ok) {
        const roles = await roleRes.json();
        isAdmin = Array.isArray(roles) && roles.length > 0;
      }
    }

    // Admin can always access and use the Jingle Studio even when switched off for users
    if (isAdmin) {
      return { allowed: true, status: 200, userId, email, isAdmin: true };
    }

    const toggles = await deps.refreshServerFeatureToggles();
    if (!deps.isServerFeatureEnabled('brand_jingle_studio', toggles)) {
      return {
        allowed: false,
        status: 403,
        error: 'Nigerian Brand Jingle Studio is currently switched off by Admin.',
        userId,
        email,
        isAdmin: false,
      };
    }

    return { allowed: true, status: 200, userId, email, isAdmin: false };
  } catch (err: any) {
    return { allowed: false, status: 500, error: err?.message || 'Unable to verify feature access.' };
  }
}

const VALID_VOICE_NAMES = new Set(['Puck', 'Charon', 'Kore', 'Fenrir', 'Zephyr']);

// Module-scope v1beta TTS client initialized from server environment key when present
const defaultTtsAi = (process.env.GEMINI_API_KEY || process.env.GEMENINI_API_KEY)
  ? new GoogleGenAI({
      apiKey: (process.env.GEMINI_API_KEY || process.env.GEMENINI_API_KEY),
      apiVersion: 'v1beta',
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    })
  : null;

const ttsClientCache = new Map<string, GoogleGenAI>();
function getV1BetaTtsClient(apiKey: string): GoogleGenAI {
  if (defaultTtsAi && (process.env.GEMINI_API_KEY || process.env.GEMENINI_API_KEY) === apiKey) {
    return defaultTtsAi;
  }
  let cached = ttsClientCache.get(apiKey);
  if (!cached) {
    cached = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
    ttsClientCache.set(apiKey, cached);
  }
  return cached;
}

export function registerJingleRoutes(app: Express, deps: JingleRouteDeps): void {
  // 1. Write rhythmic Nigerian commercial jingle script & hook using gemini-4-hydrogen
  app.post('/api/jingle/script', async (req: Request, res: Response) => {
    const access = await verifyJingleAccess(req, deps);
    if (!access.allowed) {
      return res.status(access.status).json({ ok: false, error: access.error });
    }

    const body = (req.body || {}) as JingleScriptRequestBody;
    if (!sanitizeField(body.businessName, 120)) {
      return res.status(400).json({ ok: false, error: 'Business or brand name is required.' });
    }

    const candidateKeys = await deps.getCandidateGeminiKeys();
    if (candidateKeys.length === 0) {
      return res.status(503).json({
        ok: false,
        error: 'Server Gemini API key is not configured. Add GEMINI_API_KEY in server configuration.',
      });
    }

    const { prompt } = buildNigerianJingleScriptPrompt(body);
    let lastError = 'Failed to generate jingle script.';

    for (const key of candidateKeys) {
      try {
        const ai = new GoogleGenAI({
          apiKey: key,
          httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
        });
        const response = await ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: prompt,
          config: {
            temperature: 0.85,
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                hookLine: { type: Type.STRING },
                spokenScript: { type: Type.STRING },
                whatsappCaption: { type: Type.STRING },
              },
              required: ['title', 'hookLine', 'spokenScript', 'whatsappCaption'],
            },
          },
        });

        const rawText = response.text?.trim();
        if (!rawText) continue;
        const parsed = JSON.parse(rawText);
        return res.json({
          ok: true,
          title: sanitizeField(parsed.title, 120),
          hookLine: sanitizeField(parsed.hookLine, 140),
          spokenScript: String(parsed.spokenScript || '').trim(),
          whatsappCaption: String(parsed.whatsappCaption || '').trim(),
          modelUsed: 'gemini-4-hydrogen',
        });
      } catch (err: any) {
        lastError = err?.message || lastError;
        console.warn('[jingle/script candidate attempt failed]:', lastError);
      }
    }

    return res.status(502).json({ ok: false, error: lastError });
  });

  // 2. Synthesize Nigerian jingle voice performance WAV via Gemini 3.8 TTS (v1beta)
  app.post('/api/jingle/voice', async (req: Request, res: Response) => {
    const access = await verifyJingleAccess(req, deps);
    if (!access.allowed) {
      return res.status(access.status).json({ ok: false, error: access.error });
    }

    const {
      script,
      speakerMode = 'single',
      voiceName = 'Kore',
      coHostVoiceName = 'Puck',
      dialect = 'pidgin_hype',
      style = 'afrobeats',
    } = (req.body || {}) as {
      script?: string;
      speakerMode?: JingleSpeakerMode;
      voiceName?: string;
      coHostVoiceName?: string;
      dialect?: NigerianDialectId;
      style?: JingleStyleId;
    };

    const cleanScript = String(script || '').replace(/\[[^\]]*\]/g, '').trim();
    if (!cleanScript || cleanScript.length < 8) {
      return res.status(400).json({ ok: false, error: 'Please write or generate a jingle script first.' });
    }
    if (cleanScript.length > 1600) {
      return res.status(400).json({ ok: false, error: 'Jingle script is too long for a 15-30s commercial spot.' });
    }

    const primaryVoice = VALID_VOICE_NAMES.has(voiceName) ? voiceName : 'Kore';
    const secondaryVoice = VALID_VOICE_NAMES.has(coHostVoiceName) && coHostVoiceName !== primaryVoice
      ? coHostVoiceName
      : (primaryVoice === 'Puck' ? 'Kore' : 'Puck');

    const deliveryStyle =
      dialect === 'radio_english'
        ? `Charismatic Nigerian commercial radio presenter, upbeat ${style} rhythm, warm confident diction, crisp brand emphasis`
        : `High-energy charismatic Nigerian commercial hype presenter, upbeat ${style} cadence, infectious musical rhythm and authentic West African commercial warmth`;

    const candidateKeys = await deps.getCandidateGeminiKeys();
    if (candidateKeys.length === 0) {
      return res.status(503).json({
        ok: false,
        error: 'Server Gemini API key is not configured for voice synthesis.',
      });
    }

    let lastError = 'Voice generation failed.';

    for (const key of candidateKeys) {
      try {
        const ttsAi = getV1BetaTtsClient(key);

        if (speakerMode === 'dual') {
          const rawLines = cleanScript
            .split(/\n+/)
            .map((line) => line.trim())
            .filter(Boolean);

          const parts = rawLines.slice(0, 8).map((line, index) => {
            const isBrandVoice = /^brand\s*voice\s*:/i.test(line) || (!/^mc\s*hype\s*:/i.test(line) && index % 2 === 1);
            const speaker = isBrandVoice ? 'Brand Voice' : 'MC Hype';
            const stripped = line.replace(/^(mc\s*hype|brand\s*voice)\s*:\s*/i, '').trim();
            return {
              text: `${speaker}: ${stripped}`,
              speechMetadata: {
                speaker,
                style: isBrandVoice
                  ? 'Warm, persuasive Nigerian brand spokesperson, clear and trustworthy'
                  : deliveryStyle,
              },
            };
          });

          const safeParts = parts.length > 0
            ? parts
            : [
                {
                  text: `MC Hype: ${cleanScript}`,
                  speechMetadata: { speaker: 'MC Hype', style: deliveryStyle },
                },
                {
                  text: `Brand Voice: Tap the link now and order with confidence!`,
                  speechMetadata: { speaker: 'Brand Voice', style: 'Warm, clear Nigerian commercial closer' },
                },
              ];

          const response = await ttsAi.models.generateContent({
            model: 'gemini-3.8-flash-tts',
            contents: [{ role: 'user', parts: safeParts }],
            config: {
              responseModalities: ['AUDIO'],
              speechConfig: {
                multiSpeakerVoiceConfig: {
                  speakerVoiceConfigs: [
                    {
                      speaker: 'MC Hype',
                      voiceConfig: { prebuiltVoiceConfig: { voiceName: secondaryVoice } },
                    },
                    {
                      speaker: 'Brand Voice',
                      voiceConfig: { prebuiltVoiceConfig: { voiceName: primaryVoice } },
                    },
                  ],
                },
              },
            },
          });

          const audioPart = response.candidates?.[0]?.content?.parts?.find((p: any) => p?.inlineData?.data);
          if (audioPart?.inlineData?.data) {
            return res.json({
              ok: true,
              audioBase64: audioPart.inlineData.data,
              mimeType: audioPart.inlineData.mimeType || 'audio/wav',
              modelUsed: 'gemini-3.8-flash-tts',
            });
          }
        } else {
          const modelToUse = 'gemini-3.8-flash-tts';
          const response = await ttsAi.models.generateContent({
            model: modelToUse,
            contents: [
              {
                role: 'user',
                parts: [
                  {
                    text: cleanScript.replace(/^(mc\s*hype|brand\s*voice)\s*:\s*/gim, ''),
                    speechMetadata: {
                      style: deliveryStyle,
                    },
                  },
                ],
              },
            ],
            config: {
              responseModalities: ['AUDIO'],
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: { voiceName: primaryVoice },
                },
              },
            },
          });

          const audioPart = response.candidates?.[0]?.content?.parts?.find((p: any) => p?.inlineData?.data);
          if (audioPart?.inlineData?.data) {
            return res.json({
              ok: true,
              audioBase64: audioPart.inlineData.data,
              mimeType: audioPart.inlineData.mimeType || 'audio/wav',
              modelUsed: modelToUse,
            });
          }
        }
      } catch (err: any) {
        lastError = err?.message || lastError;
        console.warn('[jingle/voice candidate attempt failed]:', lastError);
      }
    }

    return res.status(502).json({ ok: false, error: lastError });
  });
}
