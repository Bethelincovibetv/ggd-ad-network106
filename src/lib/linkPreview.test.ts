import { describe, expect, it } from 'vitest';
import {
  formatCompactUrl,
  isPrivateOrReservedHost,
  isPrivateOrReservedIp,
  isValidHttpUrl,
  parseChatMessageSegments,
} from './linkPreview';

describe('linkPreview utilities — compact URL formatting, code/API parsing & SSRF guards', () => {
  it('compacts long tracking URLs without losing domain context', () => {
    const longUrl =
      'https://www.docs.stripe.com/api/checkout/sessions/create?expand=line_items&api_version=2026-01-01&utm_source=partner_network_campaign_very_long_tracking_token_1234567890';
    const compact = formatCompactUrl(longUrl, 44);
    expect(compact.length).toBeLessThanOrEqual(45);
    expect(compact.startsWith('docs.stripe.com/')).toBe(true);
    expect(compact).toContain('…');
  });

  it('parses URLs, trailing punctuation, emails, and balanced Wikipedia parens cleanly', () => {
    const text =
      'Check https://en.wikipedia.org/wiki/Lagos_(state). Also email help@ggd.ng or visit https://ggdadnetwork.com/b/adaeze-store?ref=whatsapp_campaign_2026!';
    const parsed = parseChatMessageSegments(text);

    expect(parsed.urls).toEqual([
      'https://en.wikipedia.org/wiki/Lagos_(state)',
      'https://ggdadnetwork.com/b/adaeze-store?ref=whatsapp_campaign_2026',
    ]);
    // Email domain must NOT be parsed as a clickable link preview
    expect(parsed.urls.some((u) => u.includes('ggd.ng'))).toBe(false);

    const linkSegments = parsed.segments.filter((s) => s.type === 'link');
    expect(linkSegments).toHaveLength(2);
    if (linkSegments[1].type === 'link') {
      expect(linkSegments[1].displayText.length).toBeLessThanOrEqual(45);
    }
  });

  it('structures fenced code blocks and raw JSON/curl API snippets without overflowing or spawning preview cards', () => {
    const apiJson = '{"endpoint":"https://api.example.com/v1/payouts/initiate","amount":25000,"currency":"NGN"}';
    const parsedJson = parseChatMessageSegments(apiJson);
    expect(parsedJson.segments).toHaveLength(1);
    expect(parsedJson.segments[0].type).toBe('code_block');
    if (parsedJson.segments[0].type === 'code_block') {
      expect(parsedJson.segments[0].language).toBe('json');
      expect(parsedJson.segments[0].isApiOrJson).toBe(true);
      expect(parsedJson.segments[0].content).toContain('\n');
    }
    expect(parsedJson.urls).toHaveLength(0);

    const curlSnippet =
      'curl -X POST https://api.ggdadnetwork.com/v1/webhooks -H "Authorization: Bearer secret_token_123"';
    const parsedCurl = parseChatMessageSegments(curlSnippet);
    expect(parsedCurl.segments[0].type).toBe('code_block');
    if (parsedCurl.segments[0].type === 'code_block') {
      expect(parsedCurl.segments[0].language).toBe('curl');
    }

    const fencedMsg = 'Use this snippet:\n```ts\nconst url = "https://example.com/api";\n```\nAnd check https://ggdadnetwork.com';
    const parsedFenced = parseChatMessageSegments(fencedMsg);
    expect(parsedFenced.segments.some((s) => s.type === 'code_block')).toBe(true);
    expect(parsedFenced.urls).toEqual(['https://ggdadnetwork.com/']);
  });

  it('blocks private, loopback, metadata IPs and unsafe URL schemes', () => {
    expect(isPrivateOrReservedHost('localhost')).toBe(true);
    expect(isPrivateOrReservedHost('127.0.0.1')).toBe(true);
    expect(isPrivateOrReservedHost('169.254.169.254')).toBe(true);
    expect(isPrivateOrReservedHost('10.0.0.8')).toBe(true);
    expect(isPrivateOrReservedHost('172.16.4.2')).toBe(true);
    expect(isPrivateOrReservedHost('192.168.1.100')).toBe(true);
    expect(isPrivateOrReservedHost('[::1]')).toBe(true);
    expect(isPrivateOrReservedIp('::ffff:127.0.0.1')).toBe(true);
    expect(isPrivateOrReservedIp('fe80::1')).toBe(true);

    expect(isValidHttpUrl('http://127.0.0.1:3000/api')).toBeNull();
    expect(isValidHttpUrl('http://169.254.169.254/latest/meta-data')).toBeNull();
    expect(isValidHttpUrl('javascript:alert(1)')).toBeNull();
    expect(isValidHttpUrl('data:text/html,<script>alert(1)</script>')).toBeNull();
    expect(isValidHttpUrl('https://user:pass@example.com/secret')).toBeNull();

    expect(isValidHttpUrl('https://ggdadnetwork.com/b/adaeze')?.hostname).toBe('ggdadnetwork.com');
  });
});
