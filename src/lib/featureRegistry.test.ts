import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  isAiChatEnabled,
  isFeatureEnabled,
  WHATSAPP_SYNDICATE_FOCUS_PRESET,
} from './featureRegistry';

describe('Vixora AI Chat / GGD AI Chat Feature Toggle Gating', () => {
  it('returns true when defaults or all AI chat toggles are enabled', () => {
    expect(isAiChatEnabled({})).toBe(true);
    expect(
      isAiChatEnabled({
        vixora_ai_studio: true,
        vixora_ai: true,
        ggd_ai_chat: true,
      })
    ).toBe(true);
  });

  it('returns false when admin disables vixora_ai_studio even if ggd_ai_chat remains true', () => {
    expect(
      isAiChatEnabled({
        vixora_ai_studio: false,
        vixora_ai: true,
        ggd_ai_chat: true,
      })
    ).toBe(false);
  });

  it('returns false when admin disables ggd_ai_chat even if vixora_ai_studio remains true', () => {
    expect(
      isAiChatEnabled({
        vixora_ai_studio: true,
        vixora_ai: true,
        ggd_ai_chat: false,
      })
    ).toBe(false);
  });

  it('returns false when admin disables legacy key vixora_ai even if vixora_ai_studio is true', () => {
    expect(
      isAiChatEnabled({
        vixora_ai_studio: true,
        vixora_ai: false,
        ggd_ai_chat: true,
      })
    ).toBe(false);
  });

  it('keeps Vixora AI Chat disabled under WhatsApp Syndicate Focus preset', () => {
    expect(isAiChatEnabled(WHATSAPP_SYNDICATE_FOCUS_PRESET)).toBe(false);
    expect(isFeatureEnabled('vixora_ai_studio', WHATSAPP_SYNDICATE_FOCUS_PRESET)).toBe(false);
    expect(isFeatureEnabled('ggd_ai_chat', WHATSAPP_SYNDICATE_FOCUS_PRESET)).toBe(false);
  });

  it('never uses permissive OR checks or admin bypasses for Vixora/GGD AI Chat in UI components', () => {
    const guardedFiles = [
      'src/components/HomeDashboard.tsx',
      'src/components/TopNavMenu.tsx',
      'src/components/SideNavMenu.tsx',
      'src/components/Dashboard.tsx',
      'src/components/MarketingAppsMarketplace.tsx',
      'src/pages/VixoraCreatorPage.tsx',
    ];

    for (const rel of guardedFiles) {
      const content = fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');
      expect(content).not.toMatch(/isEnabled\(['"]vixora_ai_studio['"]\)\s*\|\|\s*isEnabled\(['"]ggd_ai_chat['"]\)/);
      expect(content).not.toMatch(/isEnabled\(['"]vixora_ai['"]\)\s*\|\|\s*isEnabled\(['"]ggd_ai_chat['"]\)/);
      expect(content).not.toMatch(/!isEnabled\(['"]vixora_ai_studio['"]\)\s*&&\s*!isEnabled\(['"]ggd_ai_chat['"]\)\s*&&\s*!isAdmin/);
    }
  });
});
