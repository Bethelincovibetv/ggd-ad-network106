import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildCommunityPostSharePayload,
  buildSocialFallbackTargets,
  triggerUniversalShare,
} from './universalShare';

describe('universalShare — Community Post Native Web Share & Fallback', () => {
  const originalNavigator = globalThis.navigator;

  afterEach(() => {
    Object.defineProperty(globalThis, 'navigator', {
      value: originalNavigator,
      configurable: true,
      writable: true,
    });
    vi.restoreAllMocks();
  });

  it('builds a clean canonical community post share payload', () => {
    const payload = buildCommunityPostSharePayload({
      postId: 'post-123',
      authorName: 'Adaeze Fashion',
      content: 'New Ankara arrivals are now live in Lagos! Order today.',
      origin: 'https://ggdadnetwork.com',
    });

    expect(payload.title).toBe('Adaeze Fashion on GGD Community');
    expect(payload.text).toContain('New Ankara arrivals');
    expect(payload.url).toBe('https://ggdadnetwork.com/community#post-post-123');
  });

  it('triggers navigator.share directly to open the user social app share sheet', async () => {
    const shareMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(globalThis, 'navigator', {
      value: { share: shareMock, canShare: () => true },
      configurable: true,
      writable: true,
    });

    const payload = buildCommunityPostSharePayload({
      postId: 'abc',
      authorName: 'Chidi Tech',
      content: 'Check out our weekend flash promo!',
      origin: 'https://ggdadnetwork.com',
    });

    const result = await triggerUniversalShare(payload);

    expect(result.status).toBe('shared');
    expect(shareMock).toHaveBeenCalledTimes(1);
    expect(shareMock).toHaveBeenCalledWith({
      title: payload.title,
      text: payload.text,
      url: payload.url,
    });
  });

  it('returns cancelled without opening fallback when user dismisses the native share sheet', async () => {
    const abortErr = new DOMException('Share cancelled', 'AbortError');
    const shareMock = vi.fn().mockRejectedValue(abortErr);
    Object.defineProperty(globalThis, 'navigator', {
      value: { share: shareMock },
      configurable: true,
      writable: true,
    });

    const payload = buildCommunityPostSharePayload({
      postId: 'abc',
      content: 'Hello world',
      origin: 'https://ggdadnetwork.com',
    });

    const result = await triggerUniversalShare(payload);
    expect(result.status).toBe('cancelled');
  });

  it('returns fallback and builds encoded social targets when navigator.share is unavailable', async () => {
    Object.defineProperty(globalThis, 'navigator', {
      value: {},
      configurable: true,
      writable: true,
    });

    const payload = buildCommunityPostSharePayload({
      postId: 'blog-99',
      authorName: 'GGD Editorial',
      blogTitle: 'How to Scale Nigerian Brands',
      origin: 'https://ggdadnetwork.com',
    });

    const result = await triggerUniversalShare(payload);
    expect(result.status).toBe('fallback');

    const targets = buildSocialFallbackTargets(payload);
    expect(targets.map((t) => t.key)).toEqual([
      'whatsapp',
      'facebook',
      'twitter',
      'telegram',
      'linkedin',
    ]);
    expect(targets[0].href).toContain('https://wa.me/?text=');
    expect(targets[0].href).toContain(encodeURIComponent(payload.url));
  });
});
