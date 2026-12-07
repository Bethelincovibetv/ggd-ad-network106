export interface UniversalSharePayload {
  title: string;
  text: string;
  url: string;
}

export interface UniversalShareResult {
  status: 'shared' | 'cancelled' | 'fallback';
}

export interface BuildCommunityShareInput {
  postId: string;
  authorName?: string | null;
  content?: string | null;
  blogTitle?: string | null;
  origin?: string | null;
}

export interface SocialFallbackTarget {
  key: 'whatsapp' | 'twitter' | 'facebook' | 'telegram' | 'linkedin';
  label: string;
  emoji: string;
  href: string;
}

export function buildCommunityPostSharePayload({
  postId,
  authorName,
  content,
  blogTitle,
  origin,
}: BuildCommunityShareInput): UniversalSharePayload {
  const baseOrigin =
    origin || (typeof window !== 'undefined' ? window.location.origin : 'https://ggdadnetwork.com');
  const url = `${baseOrigin.replace(/\/+$/, '')}/community#post-${encodeURIComponent(postId)}`;
  const cleanAuthor = (authorName || 'GGD Member').trim();

  if (blogTitle && blogTitle.trim()) {
    const cleanTitle = blogTitle.trim().slice(0, 120);
    return {
      title: cleanTitle,
      text: `${cleanTitle} — by ${cleanAuthor} on GGD Ad Network`,
      url,
    };
  }

  const normalizedContent = (content || '').replace(/\s+/g, ' ').trim();
  const snippet = normalizedContent
    ? normalizedContent.length > 140
      ? `${normalizedContent.slice(0, 137).trimEnd()}…`
      : normalizedContent
    : 'Check out this post on GGD Community';

  return {
    title: `${cleanAuthor} on GGD Community`,
    text: snippet,
    url,
  };
}

export async function triggerUniversalShare(
  payload: UniversalSharePayload
): Promise<UniversalShareResult> {
  if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') {
    return { status: 'fallback' };
  }

  const shareData: ShareData = {
    title: payload.title,
    text: payload.text,
    url: payload.url,
  };

  try {
    if (typeof navigator.canShare === 'function' && !navigator.canShare(shareData)) {
      return { status: 'fallback' };
    }
  } catch {
    // Some browsers throw in canShare for partial data; continue to navigator.share attempt
  }

  try {
    await navigator.share(shareData);
    return { status: 'shared' };
  } catch (err: any) {
    if (err?.name === 'AbortError') {
      return { status: 'cancelled' };
    }
    return { status: 'fallback' };
  }
}

export function buildSocialFallbackTargets(
  payload: UniversalSharePayload
): SocialFallbackTarget[] {
  const combinedText = payload.text ? `${payload.text}\n${payload.url}` : payload.url;
  const encodedUrl = encodeURIComponent(payload.url);
  const encodedText = encodeURIComponent(payload.text || payload.title);
  const encodedCombined = encodeURIComponent(combinedText);

  return [
    {
      key: 'whatsapp',
      label: 'WhatsApp',
      emoji: '💬',
      href: `https://wa.me/?text=${encodedCombined}`,
    },
    {
      key: 'facebook',
      label: 'Facebook',
      emoji: '📘',
      href: `https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}`,
    },
    {
      key: 'twitter',
      label: 'X / Twitter',
      emoji: '𝕏',
      href: `https://twitter.com/intent/tweet?text=${encodedText}&url=${encodedUrl}`,
    },
    {
      key: 'telegram',
      label: 'Telegram',
      emoji: '✈️',
      href: `https://t.me/share/url?url=${encodedUrl}&text=${encodedText}`,
    },
    {
      key: 'linkedin',
      label: 'LinkedIn',
      emoji: '💼',
      href: `https://www.linkedin.com/sharing/share-offsite/?url=${encodedUrl}`,
    },
  ];
}
