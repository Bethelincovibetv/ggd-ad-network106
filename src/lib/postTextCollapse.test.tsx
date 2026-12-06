import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { computePostTextPreview } from '@/lib/postTextCollapse';
import { ExpandablePostText } from '@/components/feed/ExpandablePostText';

describe('computePostTextPreview', () => {
  it('keeps short posts completely visible without truncation', () => {
    const shortText = 'Hello GGD community! Quick update for Lagos members.';
    const res = computePostTextPreview(shortText, { maxChars: 260, maxLines: 4 });
    expect(res.isLong).toBe(false);
    expect(res.previewText).toBe(shortText);
    expect(res.fullText).toBe(shortText);
  });

  it('flags posts exceeding character limit and adds ellipsis cleanly', () => {
    const longText =
      'Launching our brand-new wholesale electronics promo across Lagos, Abuja, and Port Harcourt today! '.repeat(4);
    const res = computePostTextPreview(longText, { maxChars: 140, maxLines: 4 });
    expect(res.isLong).toBe(true);
    expect(res.previewText.endsWith('…')).toBe(true);
    expect(res.previewText.length).toBeLessThan(res.fullText.length);
    expect(res.fullText).toBe(longText);
  });

  it('flags posts exceeding line limit even when total characters are moderate and preserves paragraph breaks', () => {
    const multiParagraph = [
      'Line 1 intro',
      '',
      'Line 3 details',
      'Line 4 callout',
      'Line 5 extra content that pushes beyond four lines',
    ].join('\n');

    const res = computePostTextPreview(multiParagraph, { maxChars: 260, maxLines: 4 });
    expect(res.isLong).toBe(true);
    expect(res.previewText).toContain('Line 1 intro\n\nLine 3 details\nLine 4 callout…');
    expect(res.previewText).not.toContain('Line 5 extra content');
  });

  it('never splits multi-codepoint emojis or ZWJ clusters when truncating', () => {
    const emojiStream = '🔥🇳🇬👨‍👩‍👧‍👦 '.repeat(25);
    const res = computePostTextPreview(emojiStream, { maxChars: 45, maxLines: 4 });
    expect(res.isLong).toBe(true);
    // Ensure no unpaired UTF-16 surrogates remain in previewText
    const stripped = res.previewText.slice(0, -1);
    for (let i = 0; i < stripped.length; i++) {
      const code = stripped.charCodeAt(i);
      if (code >= 0xd800 && code <= 0xdbff) {
        const next = stripped.charCodeAt(i + 1);
        expect(next).toBeGreaterThanOrEqual(0xdc00);
        expect(next).toBeLessThanOrEqual(0xdfff);
      }
    }
  });
});

describe('ExpandablePostText component', () => {
  it('renders no See more button for short posts', () => {
    render(<ExpandablePostText itemKey="short-1" text="Short promo announcement" maxChars={120} maxLines={3} />);
    expect(screen.getByText('Short promo announcement')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /see more/i })).toBeNull();
  });

  it('expands full text on See more and collapses back on See less', () => {
    const longText =
      'Paragraph one introducing a great offer for verified sellers.\n\n' +
      'Paragraph two has extra instructions and discount codes that should appear after expanding. ' +
      'Make sure everyone in Ikeja, Lekki, and Surulere gets their bonus credits before Friday evening.';

    render(<ExpandablePostText itemKey="long-1" text={longText} maxChars={90} maxLines={3} />);

    const seeMoreBtn = screen.getByRole('button', { name: 'See more' });
    expect(seeMoreBtn).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText(/before Friday evening/i)).toBeNull();

    fireEvent.click(seeMoreBtn);

    const seeLessBtn = screen.getByRole('button', { name: 'See less' });
    expect(seeLessBtn).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText(/before Friday evening/i)).toBeInTheDocument();

    fireEvent.click(seeLessBtn);
    expect(screen.getByRole('button', { name: 'See more' })).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText(/before Friday evening/i)).toBeNull();
  });

  it('keeps expansion state completely independent across multiple posts', () => {
    const postAText = 'Post A first sentence. '.repeat(12) + 'UNIQUE_END_A';
    const postBText = 'Post B first sentence. '.repeat(12) + 'UNIQUE_END_B';

    render(
      <div>
        <div data-testid="post-a">
          <ExpandablePostText itemKey="post-a" text={postAText} maxChars={80} maxLines={3} />
        </div>
        <div data-testid="post-b">
          <ExpandablePostText itemKey="post-b" text={postBText} maxChars={80} maxLines={3} />
        </div>
      </div>,
    );

    const buttons = screen.getAllByRole('button', { name: 'See more' });
    expect(buttons).toHaveLength(2);

    // Expand Post A only
    fireEvent.click(buttons[0]);

    expect(screen.getByText(/UNIQUE_END_A/)).toBeInTheDocument();
    expect(screen.queryByText(/UNIQUE_END_B/)).toBeNull();
    expect(screen.getAllByRole('button', { name: 'See less' })).toHaveLength(1);
    expect(screen.getAllByRole('button', { name: 'See more' })).toHaveLength(1);
  });

  it('stops click propagation so parent card actions do not fire when toggling See more', () => {
    const parentClick = vi.fn();
    const longText = 'Click propagation safety test text. '.repeat(8);

    render(
      <div onClick={parentClick}>
        <ExpandablePostText itemKey="stop-prop" text={longText} maxChars={60} maxLines={2} />
      </div>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'See more' }));
    expect(parentClick).not.toHaveBeenCalled();
  });
});
