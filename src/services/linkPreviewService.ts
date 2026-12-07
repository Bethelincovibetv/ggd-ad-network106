import { buildFallbackPreview, ChatLinkPreview, isValidHttpUrl } from '@/lib/linkPreview';

interface ClientCacheEntry {
  expiresAt: number;
  preview: ChatLinkPreview;
}

const CLIENT_TTL_MS = 10 * 60 * 1000;
const clientCache = new Map<string, ClientCacheEntry>();
const inFlightRequests = new Map<string, Promise<ChatLinkPreview>>();

export async function fetchChatLinkPreview(rawUrl: string): Promise<ChatLinkPreview | null> {
  const valid = isValidHttpUrl(rawUrl);
  if (!valid) return null;

  const normalized = valid.toString();
  const cached = clientCache.get(normalized);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.preview;
  }

  const existingPromise = inFlightRequests.get(normalized);
  if (existingPromise) {
    return existingPromise;
  }

  const requestPromise = (async () => {
    const fallback = buildFallbackPreview(valid);
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 5000);
      const resp = await fetch(`/api/chat/link-preview?url=${encodeURIComponent(normalized)}`, {
        method: 'GET',
        signal: controller.signal,
      });
      clearTimeout(timeoutId);

      if (!resp.ok) {
        clientCache.set(normalized, { expiresAt: Date.now() + 60_000, preview: fallback });
        return fallback;
      }

      const payload = await resp.json();
      if (payload?.success && payload?.preview) {
        const preview = payload.preview as ChatLinkPreview;
        clientCache.set(normalized, {
          expiresAt: Date.now() + CLIENT_TTL_MS,
          preview,
        });
        return preview;
      }

      clientCache.set(normalized, { expiresAt: Date.now() + 60_000, preview: fallback });
      return fallback;
    } catch {
      clientCache.set(normalized, { expiresAt: Date.now() + 60_000, preview: fallback });
      return fallback;
    } finally {
      inFlightRequests.delete(normalized);
    }
  })();

  inFlightRequests.set(normalized, requestPromise);
  return requestPromise;
}
