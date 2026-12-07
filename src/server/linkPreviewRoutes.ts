import type { Express, Request, Response } from 'express';
import dns from 'dns/promises';
import {
  buildFallbackPreview,
  ChatLinkPreview,
  classifyLinkCategory,
  isPrivateOrReservedHost,
  isPrivateOrReservedIp,
  isValidHttpUrl,
  sanitizePreviewText,
} from '../lib/linkPreview';

interface CachedPreviewEntry {
  expiresAt: number;
  preview: ChatLinkPreview;
}

const PREVIEW_CACHE_TTL_MS = 15 * 60 * 1000;
const MAX_CACHE_SIZE = 500;
const MAX_HTML_BYTES = 512 * 1024; // 512 KB cap
const FETCH_TIMEOUT_MS = 4500;
const MAX_REDIRECTS = 3;

const RATE_WINDOW_MS = 60 * 1000;
const RATE_MAX_REQUESTS = 40;

const previewCache = new Map<string, CachedPreviewEntry>();
const rateLimitMap = new Map<string, { count: number; resetAt: number }>();

function getClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  return req.ip || req.socket?.remoteAddress || 'unknown';
}

function checkRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = rateLimitMap.get(ip);
  if (!entry || entry.resetAt <= now) {
    rateLimitMap.set(ip, { count: 1, resetAt: now + RATE_WINDOW_MS });
    if (rateLimitMap.size > 2000) {
      for (const [k, v] of rateLimitMap.entries()) {
        if (v.resetAt <= now) rateLimitMap.delete(k);
      }
    }
    return true;
  }
  if (entry.count >= RATE_MAX_REQUESTS) {
    return false;
  }
  entry.count += 1;
  return true;
}

function getCachedPreview(url: string): ChatLinkPreview | null {
  const hit = previewCache.get(url);
  if (!hit) return null;
  if (hit.expiresAt <= Date.now()) {
    previewCache.delete(url);
    return null;
  }
  return hit.preview;
}

function setCachedPreview(url: string, preview: ChatLinkPreview): void {
  if (previewCache.size >= MAX_CACHE_SIZE) {
    const oldestKey = previewCache.keys().next().value;
    if (oldestKey) previewCache.delete(oldestKey);
  }
  previewCache.set(url, {
    expiresAt: Date.now() + PREVIEW_CACHE_TTL_MS,
    preview,
  });
}

async function assertPublicDnsResolution(hostname: string): Promise<boolean> {
  if (isPrivateOrReservedHost(hostname)) return false;

  try {
    const records = await dns.lookup(hostname, { all: true });
    if (!records || records.length === 0) return false;
    return records.every((record) => !isPrivateOrReservedIp(record.address));
  } catch {
    return false;
  }
}

function extractTagAttributes(tagHtml: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const attrRegex = /([a-zA-Z0-9_:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g;
  let match: RegExpExecArray | null;
  while ((match = attrRegex.exec(tagHtml)) !== null) {
    const key = match[1].toLowerCase();
    const val = match[2] ?? match[3] ?? match[4] ?? '';
    attrs[key] = val;
  }
  return attrs;
}

function resolveSafeHttpAssetUrl(rawCandidate: string | undefined, baseUrl: URL): string | null {
  if (!rawCandidate) return null;
  const trimmed = rawCandidate.trim();
  if (!trimmed || trimmed.startsWith('data:') || trimmed.startsWith('javascript:')) {
    return null;
  }
  try {
    const resolved = new URL(trimmed, baseUrl);
    const valid = isValidHttpUrl(resolved.toString());
    return valid ? valid.toString() : null;
  } catch {
    return null;
  }
}

function parseHtmlPreviewMetadata(html: string, requestedUrl: URL, finalUrl: URL): ChatLinkPreview {
  const fallback = buildFallbackPreview(finalUrl);
  fallback.url = requestedUrl.toString();

  const metaValues: Record<string, string> = {};
  const metaTagRegex = /<meta\b[^>]*>/gi;
  let metaMatch: RegExpExecArray | null;
  while ((metaMatch = metaTagRegex.exec(html)) !== null) {
    const attrs = extractTagAttributes(metaMatch[0]);
    const key = (attrs.property || attrs.name || attrs.itemprop || '').toLowerCase().trim();
    const content = attrs.content;
    if (key && content && !metaValues[key]) {
      metaValues[key] = content;
    }
  }

  let htmlTitle = '';
  const titleMatch = html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
  if (titleMatch?.[1]) {
    htmlTitle = titleMatch[1];
  }

  let iconHref: string | undefined;
  const linkTagRegex = /<link\b[^>]*>/gi;
  let linkMatch: RegExpExecArray | null;
  while ((linkMatch = linkTagRegex.exec(html)) !== null) {
    const attrs = extractTagAttributes(linkMatch[0]);
    const rel = (attrs.rel || '').toLowerCase();
    if (
      rel.includes('icon') ||
      rel === 'shortcut icon' ||
      rel === 'apple-touch-icon'
    ) {
      if (attrs.href) {
        iconHref = attrs.href;
        if (rel === 'apple-touch-icon' || rel === 'icon') break;
      }
    }
  }

  const rawTitle =
    metaValues['og:title'] ||
    metaValues['twitter:title'] ||
    htmlTitle ||
    fallback.title;
  const rawDescription =
    metaValues['og:description'] ||
    metaValues['twitter:description'] ||
    metaValues.description ||
    '';
  const rawSiteName = metaValues['og:site_name'] || fallback.domain;
  const rawImage =
    metaValues['og:image:secure_url'] ||
    metaValues['og:image'] ||
    metaValues['twitter:image:src'] ||
    metaValues['twitter:image'];

  const title = sanitizePreviewText(rawTitle, 110) || fallback.title;
  const description = sanitizePreviewText(rawDescription, 190) || fallback.description;
  const siteName = sanitizePreviewText(rawSiteName, 50) || fallback.domain;
  const image = resolveSafeHttpAssetUrl(rawImage, finalUrl);
  const favicon = resolveSafeHttpAssetUrl(iconHref, finalUrl) || fallback.favicon;

  return {
    url: requestedUrl.toString(),
    finalUrl: finalUrl.toString(),
    domain: fallback.domain,
    siteName,
    title,
    description,
    image,
    favicon,
    isHttps: finalUrl.protocol === 'https:',
    status: 'reviewed',
    category: classifyLinkCategory(fallback.domain),
  };
}

async function readBoundedHtml(response: globalThis.Response): Promise<string> {
  if (!response.body) return '';
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (totalBytes < MAX_HTML_BYTES) {
      const { done, value } = await reader.read();
      if (done || !value) break;
      const remaining = MAX_HTML_BYTES - totalBytes;
      const slice = value.byteLength > remaining ? value.subarray(0, remaining) : value;
      chunks.push(slice);
      totalBytes += slice.byteLength;
      if (totalBytes >= MAX_HTML_BYTES) break;
    }
  } finally {
    try {
      await reader.cancel();
    } catch {
      // stream already closed
    }
  }

  const combined = Buffer.concat(chunks.map((c) => Buffer.from(c)));
  return combined.toString('utf8');
}

async function fetchSafeLinkPreview(requestedUrl: URL): Promise<ChatLinkPreview> {
  const cached = getCachedPreview(requestedUrl.toString());
  if (cached) return cached;

  let currentUrl = requestedUrl;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const dnsAllowed = await assertPublicDnsResolution(currentUrl.hostname);
    if (!dnsAllowed) {
      throw new Error('Blocked private or unresolvable host');
    }

    let response: globalThis.Response;
    try {
      response = await fetch(currentUrl.toString(), {
        method: 'GET',
        redirect: 'manual',
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        headers: {
          'User-Agent': 'GGDLinkReviewer/1.0 (+https://ggdadnetwork.com)',
          Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.1',
          'Accept-Language': 'en-US,en;q=0.9',
        },
      });
    } catch {
      const fallback = buildFallbackPreview(currentUrl);
      fallback.url = requestedUrl.toString();
      setCachedPreview(requestedUrl.toString(), fallback);
      return fallback;
    }

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      if (!location) break;
      try {
        const nextUrl = new URL(location, currentUrl);
        const validNext = isValidHttpUrl(nextUrl.toString());
        if (!validNext) {
          throw new Error('Blocked unsafe redirect destination');
        }
        currentUrl = validNext;
        continue;
      } catch (err) {
        if (err instanceof Error && err.message.includes('Blocked')) {
          throw err;
        }
        break;
      }
    }

    if (!response.ok) {
      const fallback = buildFallbackPreview(currentUrl);
      fallback.url = requestedUrl.toString();
      setCachedPreview(requestedUrl.toString(), fallback);
      return fallback;
    }

    const contentType = (response.headers.get('content-type') || '').toLowerCase();
    if (!contentType.includes('text/html') && !contentType.includes('application/xhtml+xml')) {
      const fallback = buildFallbackPreview(currentUrl);
      fallback.url = requestedUrl.toString();
      if (contentType.startsWith('image/')) {
        fallback.image = currentUrl.toString();
        fallback.title = `Image from ${fallback.domain}`;
      } else if (contentType.includes('application/json')) {
        fallback.title = `API / JSON Endpoint — ${fallback.domain}`;
        fallback.category = 'docs';
      }
      setCachedPreview(requestedUrl.toString(), fallback);
      return fallback;
    }

    const html = await readBoundedHtml(response);
    const preview = parseHtmlPreviewMetadata(html, requestedUrl, currentUrl);
    setCachedPreview(requestedUrl.toString(), preview);
    return preview;
  }

  const fallback = buildFallbackPreview(currentUrl);
  fallback.url = requestedUrl.toString();
  setCachedPreview(requestedUrl.toString(), fallback);
  return fallback;
}

export function registerLinkPreviewRoutes(app: Express): void {
  const handler = async (req: Request, res: Response) => {
    const clientIp = getClientIp(req);
    if (!checkRateLimit(clientIp)) {
      return res.status(429).json({
        success: false,
        error: 'Too many link preview requests. Please wait a moment.',
      });
    }

    const rawUrl =
      typeof req.query.url === 'string'
        ? req.query.url
        : typeof req.body?.url === 'string'
        ? req.body.url
        : '';

    const validUrl = isValidHttpUrl(rawUrl);
    if (!validUrl) {
      return res.status(400).json({
        success: false,
        error: 'Unsupported or private link address.',
      });
    }

    try {
      const preview = await fetchSafeLinkPreview(validUrl);
      return res.json({ success: true, preview });
    } catch (err: any) {
      const msg = err?.message || 'Unable to review link';
      if (msg.includes('Blocked')) {
        return res.status(400).json({ success: false, error: msg });
      }
      const fallback = buildFallbackPreview(validUrl);
      return res.json({ success: true, preview: fallback });
    }
  };

  app.get('/api/chat/link-preview', handler);
  app.post('/api/chat/link-preview', handler);
}
