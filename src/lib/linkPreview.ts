export interface ChatLinkPreview {
  url: string;
  finalUrl: string;
  domain: string;
  siteName: string;
  title: string;
  description: string;
  image: string | null;
  favicon: string | null;
  isHttps: boolean;
  status: 'reviewed' | 'fallback';
  category: 'ggd' | 'social' | 'video' | 'docs' | 'web';
}

export type ChatMessageSegment =
  | { type: 'text'; content: string }
  | { type: 'link'; content: string; displayText: string; url: string }
  | { type: 'inline_code'; content: string }
  | { type: 'code_block'; content: string; language: string; isApiOrJson: boolean };

export interface ParsedChatMessage {
  segments: ChatMessageSegment[];
  urls: string[];
}

const COMMON_TLDS =
  '(?:com|net|org|io|ng|co|app|dev|ai|xyz|me|info|biz|edu|gov|tv|shop|store|site|online|tech|cloud|uk|us|ca|de|fr|in|za|gh|ke)';

// Matches explicit http(s):// URLs, www. URLs, or domain.tld(/...) not preceded by @
const INLINE_URL_REGEX = new RegExp(
  `(?:https?:\\/\\/[^\\s<>"'\\\`]+|www\\.[^\\s<>"'\\\`]+|(?:[a-zA-Z0-9-]+\\.)+${COMMON_TLDS}(?::\\d{2,5})?(?:\\/[^\\s<>"'\\\`]*)?)`,
  'gi'
);

const FENCED_CODE_REGEX = /```([a-zA-Z0-9_-]*)[ \t]*\n?([\s\S]*?)```/g;
const INLINE_CODE_REGEX = /`([^`\n]{1,240})`/g;

function normalizeIpForCheck(rawIp: string): string {
  return rawIp.trim().toLowerCase().replace(/^\[|\]$/g, '').split('%')[0];
}

export function isPrivateOrReservedIp(rawIp: string): boolean {
  const ip = normalizeIpForCheck(rawIp);
  if (!ip) return true;

  // IPv4-mapped IPv6 addresses (e.g. ::ffff:127.0.0.1 or ::ffff:7f00:1)
  if (ip.startsWith('::ffff:')) {
    const mapped = ip.slice(7);
    if (mapped.includes('.')) {
      return isPrivateOrReservedIp(mapped);
    }
    const hexParts = mapped.split(':');
    if (hexParts.length === 2) {
      const hi = parseInt(hexParts[0], 16);
      const lo = parseInt(hexParts[1], 16);
      if (!Number.isNaN(hi) && !Number.isNaN(lo)) {
        const ipv4 = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
        return isPrivateOrReservedIp(ipv4);
      }
    }
  }

  // Standard IPv4 dotted quad
  const v4Match = ip.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (v4Match) {
    const octets = v4Match.slice(1).map((n) => Number(n));
    if (octets.some((n) => n < 0 || n > 255)) return true;
    const [a, b, c] = octets;

    if (a === 0) return true; // 0.0.0.0/8 "this network"
    if (a === 10) return true; // 10.0.0.0/8 RFC1918
    if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
    if (a === 127) return true; // 127.0.0.0/8 loopback
    if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local / cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 RFC1918
    if (a === 192 && b === 0 && c === 0) return true; // 192.0.0.0/24 IETF protocol
    if (a === 192 && b === 0 && c === 2) return true; // 192.0.2.0/24 TEST-NET-1
    if (a === 192 && b === 168) return true; // 192.168.0.0/16 RFC1918
    if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15 benchmark
    if (a === 198 && b === 51 && c === 100) return true; // 198.51.100.0/24 TEST-NET-2
    if (a === 203 && b === 0 && c === 113) return true; // 203.0.113.0/24 TEST-NET-3
    if (a >= 224) return true; // multicast & reserved 224.0.0.0+
    return false;
  }

  // IPv6 reserved ranges
  if (ip.includes(':')) {
    if (ip === '::' || ip === '::1' || ip === '0:0:0:0:0:0:0:1' || ip === '0:0:0:0:0:0:0:0') {
      return true;
    }
    const firstHextet = ip.split(':')[0] || '';
    const firstVal = parseInt(firstHextet, 16);
    if (!Number.isNaN(firstVal)) {
      // fc00::/7 Unique Local Address (ULA)
      if ((firstVal & 0xfe00) === 0xfc00) return true;
      // fe80::/10 Link-local
      if ((firstVal & 0xffc0) === 0xfe80) return true;
      // ff00::/8 Multicast
      if ((firstVal & 0xff00) === 0xff00) return true;
    }
    return false;
  }

  return false;
}

export function isPrivateOrReservedHost(hostname: string): boolean {
  const host = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '').replace(/\.+$/, '');
  if (!host) return true;

  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.localdomain') ||
    host === 'metadata.google.internal' ||
    host === 'metadata' ||
    host === 'host.docker.internal'
  ) {
    return true;
  }

  // Block integer/hex/octal obfuscated IPv4 hostnames (e.g., 2130706433, 0x7f000001, 0177.0.0.1)
  if (/^(?:0x[0-9a-f]+|\d+)$/i.test(host)) {
    return true;
  }
  if (/^\d+(?:\.\d+){1,3}$/.test(host)) {
    const parts = host.split('.');
    if (parts.length !== 4 || parts.some((p) => p.length > 1 && p.startsWith('0'))) {
      return true;
    }
    return isPrivateOrReservedIp(host);
  }

  if (host.includes(':')) {
    return isPrivateOrReservedIp(host);
  }

  return false;
}

export function normalizeUrl(urlStr: string): string {
  const trimmed = urlStr.trim();
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }
  return `https://${trimmed}`;
}

export function isValidHttpUrl(rawUrl: string): URL | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (trimmed.length < 4 || trimmed.length > 4096) return null;

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    if (parsed.username || parsed.password) {
      return null;
    }
    if (!parsed.hostname || !parsed.hostname.includes('.')) {
      return null;
    }
    if (isPrivateOrReservedHost(parsed.hostname)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function getDomainName(urlStr: string): string {
  try {
    const parsed = new URL(normalizeUrl(urlStr));
    return parsed.hostname.replace(/^www\./i, '');
  } catch {
    return urlStr;
  }
}

export function formatCompactUrl(urlStr: string, maxLength = 42): string {
  try {
    const parsed = new URL(normalizeUrl(urlStr));
    const host = parsed.hostname.replace(/^www\./i, '');
    const cleanPath = parsed.pathname === '/' ? '' : parsed.pathname;
    const hasQuery = Boolean(parsed.search && parsed.search.length > 1);
    const fullCompact = `${host}${cleanPath}${hasQuery ? parsed.search : ''}`;

    if (fullCompact.length <= maxLength) {
      return fullCompact;
    }

    if (host.length >= maxLength - 4) {
      return `${host.slice(0, Math.max(12, maxLength - 1))}…`;
    }

    const remaining = maxLength - host.length;
    if (!cleanPath && hasQuery) {
      const tailLen = Math.max(4, remaining - 3);
      return `${host}/?…${parsed.search.slice(-tailLen)}`;
    }

    const segments = cleanPath.split('/').filter(Boolean);
    if (segments.length <= 1) {
      const pathAndQuery = `${cleanPath}${hasQuery ? '?…' : ''}`;
      const keepHead = Math.max(6, Math.floor((remaining - 1) * 0.65));
      const keepTail = Math.max(4, remaining - 1 - keepHead);
      if (pathAndQuery.length <= remaining) {
        return `${host}${pathAndQuery}`;
      }
      return `${host}${pathAndQuery.slice(0, keepHead)}…${pathAndQuery.slice(-keepTail)}`;
    }

    const firstSeg = segments[0];
    const lastSeg = segments[segments.length - 1];
    const candidate = `${host}/${firstSeg}/…/${lastSeg}${hasQuery ? '?…' : ''}`;
    if (candidate.length <= maxLength) {
      return candidate;
    }

    const availLast = Math.max(6, maxLength - host.length - 4);
    const clippedLast = lastSeg.length > availLast ? `${lastSeg.slice(0, availLast)}…` : lastSeg;
    return `${host}/…/${clippedLast}`;
  } catch {
    const stripped = urlStr.replace(/^https?:\/\//i, '').replace(/^www\./i, '');
    if (stripped.length <= maxLength) return stripped;
    return `${stripped.slice(0, maxLength - 1)}…`;
  }
}

function splitTextWithUrls(
  chunk: string,
  collectedUrls: string[]
): ChatMessageSegment[] {
  const result: ChatMessageSegment[] = [];
  let lastIndex = 0;
  const matches = Array.from(chunk.matchAll(INLINE_URL_REGEX));

  for (const match of matches) {
    const rawMatch = match[0];
    const matchIndex = match.index ?? 0;

    // Skip email addresses (character right before match is @ or alphanumeric touching @)
    if (matchIndex > 0) {
      const prevChar = chunk[matchIndex - 1];
      if (prevChar === '@' || /[a-zA-Z0-9._%+-]/.test(prevChar)) {
        // If bare domain immediately follows alphanumeric (not whitespace/punctuation), skip
        if (!/^https?:\/\//i.test(rawMatch) && !/^www\./i.test(rawMatch)) {
          continue;
        }
      }
    }

    // Strip trailing punctuation while preserving balanced parentheses inside URLs
    let cleanUrl = rawMatch;
    let trailing = '';
    while (cleanUrl.length > 0) {
      const lastChar = cleanUrl[cleanUrl.length - 1];
      if (/[.,!?:;'"\]>]/.test(lastChar)) {
        trailing = lastChar + trailing;
        cleanUrl = cleanUrl.slice(0, -1);
      } else if (lastChar === ')') {
        const openParens = (cleanUrl.match(/\(/g) || []).length;
        const closeParens = (cleanUrl.match(/\)/g) || []).length;
        if (closeParens > openParens) {
          trailing = lastChar + trailing;
          cleanUrl = cleanUrl.slice(0, -1);
        } else {
          break;
        }
      } else {
        break;
      }
    }

    const normalized = normalizeUrl(cleanUrl);
    const validParsed = isValidHttpUrl(normalized);

    if (matchIndex > lastIndex) {
      result.push({
        type: 'text',
        content: chunk.slice(lastIndex, matchIndex),
      });
    }

    if (validParsed) {
      const finalHref = validParsed.toString();
      if (!collectedUrls.includes(finalHref)) {
        collectedUrls.push(finalHref);
      }
      result.push({
        type: 'link',
        content: cleanUrl,
        displayText: formatCompactUrl(finalHref, 44),
        url: finalHref,
      });
    } else {
      result.push({
        type: 'text',
        content: cleanUrl,
      });
    }

    if (trailing) {
      result.push({
        type: 'text',
        content: trailing,
      });
    }

    lastIndex = matchIndex + rawMatch.length;
  }

  if (lastIndex < chunk.length) {
    result.push({
      type: 'text',
      content: chunk.slice(lastIndex),
    });
  }

  return result;
}

function splitInlineCodeAndUrls(
  chunk: string,
  collectedUrls: string[]
): ChatMessageSegment[] {
  const result: ChatMessageSegment[] = [];
  let lastIndex = 0;
  const matches = Array.from(chunk.matchAll(INLINE_CODE_REGEX));

  for (const match of matches) {
    const matchIndex = match.index ?? 0;
    if (matchIndex > lastIndex) {
      result.push(...splitTextWithUrls(chunk.slice(lastIndex, matchIndex), collectedUrls));
    }
    result.push({
      type: 'inline_code',
      content: match[1],
    });
    lastIndex = matchIndex + match[0].length;
  }

  if (lastIndex < chunk.length) {
    result.push(...splitTextWithUrls(chunk.slice(lastIndex), collectedUrls));
  }

  return result;
}

function detectUnfencedApiOrCodeBlock(
  text: string
): { language: string; isApiOrJson: boolean } | null {
  const trimmed = text.trim();
  if (trimmed.length < 18) return null;

  // JSON object or array
  if (
    (trimmed.startsWith('{') && trimmed.endsWith('}')) ||
    (trimmed.startsWith('[') && trimmed.endsWith(']'))
  ) {
    try {
      const parsed = JSON.parse(trimmed);
      if (parsed && typeof parsed === 'object') {
        return { language: 'json', isApiOrJson: true };
      }
    } catch {
      if (trimmed.includes('\n') && /"[^"]+"\s*:/.test(trimmed)) {
        return { language: 'json', isApiOrJson: true };
      }
    }
  }

  // cURL or HTTP API request snippet
  if (/^curl\s+(?:-X\s+|-H\s+|--|https?:\/\/)/i.test(trimmed)) {
    return { language: 'curl', isApiOrJson: true };
  }

  if (
    /^(?:GET|POST|PUT|PATCH|DELETE|HEAD)\s+(?:https?:\/\/|\/api\/|\/v\d+\/)/i.test(trimmed) &&
    (trimmed.includes('\n') || trimmed.length > 48)
  ) {
    return { language: 'http', isApiOrJson: true };
  }

  // Multi-line code / headers snippet
  const lines = trimmed.split('\n');
  if (lines.length >= 2) {
    const codeSignals = [
      /^(?:import|export|const|let|var|function|async\s+function|class|interface|type)\s+/m,
      /^(?:Authorization|Content-Type|X-API-Key|Bearer\s+[A-Za-z0-9._-]+)/im,
      /(?:fetch\(|axios\.|await\s+fetch|console\.log\(|res\.status\(|SELECT\s+.+\s+FROM\s+)/i,
    ];
    const matchedSignals = codeSignals.filter((rx) => rx.test(trimmed)).length;
    if (matchedSignals >= 1 && (trimmed.includes('{') || trimmed.includes('(') || trimmed.includes(':'))) {
      const hasApiMarkers =
        /(?:fetch\(|axios\.|Authorization|X-API-Key|\/api\/|https?:\/\/)/i.test(trimmed);
      return {
        language: hasApiMarkers ? 'api' : 'code',
        isApiOrJson: hasApiMarkers,
      };
    }
  }

  return null;
}

export function parseChatMessageSegments(text: string): ParsedChatMessage {
  if (!text) return { segments: [], urls: [] };

  const segments: ChatMessageSegment[] = [];
  const collectedUrls: string[] = [];

  // First check fenced code blocks (```lang ... ```)
  const fencedMatches = Array.from(text.matchAll(FENCED_CODE_REGEX));
  if (fencedMatches.length > 0) {
    let lastIndex = 0;
    for (const match of fencedMatches) {
      const matchIndex = match.index ?? 0;
      if (matchIndex > lastIndex) {
        const beforeText = text.slice(lastIndex, matchIndex);
        segments.push(...splitInlineCodeAndUrls(beforeText, collectedUrls));
      }
      const rawLang = (match[1] || '').trim().toLowerCase() || 'code';
      const codeBody = match[2].replace(/^\n+|\n+$/g, '');
      const isApiOrJson =
        ['json', 'http', 'curl', 'bash', 'sh', 'rest', 'api'].includes(rawLang) ||
        /(?:https?:\/\/|\/api\/|authorization|x-api-key|fetch\()/i.test(codeBody);
      segments.push({
        type: 'code_block',
        content: codeBody,
        language: rawLang,
        isApiOrJson,
      });
      lastIndex = matchIndex + match[0].length;
    }

    if (lastIndex < text.length) {
      segments.push(...splitInlineCodeAndUrls(text.slice(lastIndex), collectedUrls));
    }

    return { segments, urls: collectedUrls.slice(0, 3) };
  }

  // Next, check if the entire message is an unfenced JSON / curl / HTTP / multi-line API payload
  const detectedWholeBlock = detectUnfencedApiOrCodeBlock(text);
  if (detectedWholeBlock) {
    let formattedContent = text.trim();
    if (detectedWholeBlock.language === 'json') {
      try {
        formattedContent = JSON.stringify(JSON.parse(formattedContent), null, 2);
      } catch {
        // Keep original text when partially valid JSON
      }
    }
    return {
      segments: [
        {
          type: 'code_block',
          content: formattedContent,
          language: detectedWholeBlock.language,
          isApiOrJson: detectedWholeBlock.isApiOrJson,
        },
      ],
      urls: [],
    };
  }

  // Otherwise parse inline code & URLs across normal message text
  segments.push(...splitInlineCodeAndUrls(text, collectedUrls));
  return {
    segments,
    urls: collectedUrls.slice(0, 3),
  };
}

export function decodeHtmlEntities(input: string): string {
  if (!input) return '';
  return input
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&nbsp;/gi, ' ')
    .replace(/&#(\d+);/g, (_, dec) => {
      const code = Number(dec);
      return Number.isFinite(code) && code > 0 && code < 0x10ffff ? String.fromCodePoint(code) : '';
    })
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 && code < 0x10ffff ? String.fromCodePoint(code) : '';
    });
}

export function sanitizePreviewText(input: string | null | undefined, maxLen = 180): string {
  if (!input || typeof input !== 'string') return '';
  const decoded = decodeHtmlEntities(input);
  let noControls = '';
  for (let i = 0; i < decoded.length; i += 1) {
    const code = decoded.charCodeAt(i);
    noControls += code < 32 || code === 127 ? ' ' : decoded[i];
  }
  const cleaned = noControls.replace(/\s+/g, ' ').trim();
  if (cleaned.length <= maxLen) return cleaned;
  return `${cleaned.slice(0, maxLen - 1).trimEnd()}…`;
}

export function classifyLinkCategory(domain: string): ChatLinkPreview['category'] {
  const d = domain.toLowerCase();
  if (d.includes('ggdadnetwork') || d.includes('ggd')) return 'ggd';
  if (
    d.includes('youtube.com') ||
    d.includes('youtu.be') ||
    d.includes('vimeo.com') ||
    d.includes('tiktok.com')
  ) {
    return 'video';
  }
  if (
    d.includes('github.com') ||
    d.includes('gitlab.com') ||
    d.startsWith('docs.') ||
    d.startsWith('developer.') ||
    d.includes('stackoverflow.com') ||
    d.includes('npmjs.com')
  ) {
    return 'docs';
  }
  if (
    d.includes('x.com') ||
    d.includes('twitter.com') ||
    d.includes('instagram.com') ||
    d.includes('facebook.com') ||
    d.includes('linkedin.com') ||
    d.includes('whatsapp.com') ||
    d.includes('t.me')
  ) {
    return 'social';
  }
  return 'web';
}

export function buildFallbackPreview(parsed: URL): ChatLinkPreview {
  const domain = parsed.hostname.replace(/^www\./i, '');
  const pathParts = parsed.pathname.split('/').filter(Boolean);
  const readablePath =
    pathParts.length > 0
      ? decodeURIComponent(pathParts[pathParts.length - 1])
          .replace(/[-_]+/g, ' ')
          .trim()
      : '';
  const title = readablePath && readablePath.length >= 3
    ? `${readablePath.slice(0, 80)} — ${domain}`
    : domain;

  return {
    url: parsed.toString(),
    finalUrl: parsed.toString(),
    domain,
    siteName: domain,
    title,
    description: `External link reviewed for ${domain}${parsed.pathname !== '/' ? ` (${formatCompactUrl(parsed.toString(), 48)})` : ''}.`,
    image: null,
    favicon: `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=64`,
    isHttps: parsed.protocol === 'https:',
    status: 'fallback',
    category: classifyLinkCategory(domain),
  };
}
