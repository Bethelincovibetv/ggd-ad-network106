import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { StructuredChatMessage } from './StructuredChatMessage';

const { fetchChatLinkPreviewMock, copyTextToClipboardMock } = vi.hoisted(() => ({
  fetchChatLinkPreviewMock: vi.fn(),
  copyTextToClipboardMock: vi.fn().mockResolvedValue(true),
}));

vi.mock('@/services/linkPreviewService', () => ({
  fetchChatLinkPreview: fetchChatLinkPreviewMock,
}));

vi.mock('@/lib/chatMessageActions', () => ({
  copyTextToClipboard: copyTextToClipboardMock,
}));

describe('StructuredChatMessage — Social Link Review & Mobile-Safe Code Cards', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders a compact inline link and social-media style link review card for very long URLs', async () => {
    const longUrl =
      'https://ggdadnetwork.com/b/adaeze-fashion-house-lagos-verified-storefront?utm_source=whatsapp_promoter_campaign&utm_medium=social_share&token=abcdefghijklmnopqrstuvwxyz0123456789';

    fetchChatLinkPreviewMock.mockResolvedValue({
      url: longUrl,
      finalUrl: longUrl,
      domain: 'ggdadnetwork.com',
      siteName: 'GGD Ad Network',
      title: 'Adaeze Fashion House — Verified Lagos Storefront',
      description: 'Shop custom Ankara & ready-to-wear outfits with fast delivery.',
      image: 'https://ggdadnetwork.com/og-preview.jpg',
      favicon: 'https://ggdadnetwork.com/favicon.ico',
      isHttps: true,
      status: 'reviewed',
      category: 'ggd',
    });

    const { container } = render(
      <StructuredChatMessage text={`Visit our catalog: ${longUrl}`} isMine={false} />
    );

    const root = container.firstElementChild as HTMLElement;
    expect(root.className).toContain('min-w-0');
    expect(root.className).toContain('max-w-full');
    expect(root.className).toContain('overflow-hidden');

    await waitFor(() => {
      expect(screen.getByText('Adaeze Fashion House — Verified Lagos Storefront')).toBeTruthy();
    });

    expect(screen.getByText('GGD Ad Network')).toBeTruthy();
    expect(screen.getByText(/GGD • Reviewed/i)).toBeTruthy();
    expect(screen.getByText(/Shop custom Ankara/i)).toBeTruthy();

    const copyBtn = screen.getByRole('button', { name: /Copy link/i });
    fireEvent.click(copyBtn);
    await waitFor(() => {
      expect(copyTextToClipboardMock).toHaveBeenCalledWith(longUrl);
      expect(screen.getByText('Copied')).toBeTruthy();
    });
  });

  it('renders pasted API / JSON payloads inside a bounded mobile-friendly code card', async () => {
    const payload =
      '{"api_endpoint":"https://api.ggdadnetwork.com/v2/campaigns/launch","budget_ngn":50000,"target":"Lagos"}';

    render(<StructuredChatMessage text={payload} isMine={true} />);

    expect(screen.getByText('JSON')).toBeTruthy();
    const copySnippetBtn = screen.getByRole('button', { name: /Copy code snippet/i });
    fireEvent.click(copySnippetBtn);
    await waitFor(() => {
      expect(copyTextToClipboardMock).toHaveBeenCalledTimes(1);
      expect(screen.getByText('Copied')).toBeTruthy();
    });

    const pre = document.querySelector('pre');
    expect(pre).toBeTruthy();
    expect(pre?.className).toContain('max-w-full');
  });
});
