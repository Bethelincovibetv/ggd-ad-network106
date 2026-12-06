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

describe('ECO Reward Redeem Feature Toggle Gating', () => {
  it('defaults to enabled and hides when eco_reward_redeem or its legacy aliases are disabled', () => {
    expect(isFeatureEnabled('eco_reward_redeem', {})).toBe(true);
    expect(isFeatureEnabled('eco_reward_redeem', { eco_reward_redeem: false })).toBe(false);
    expect(isFeatureEnabled('eco_reward_redeem', { eco_rewards: false })).toBe(false);
    expect(isFeatureEnabled('eco_reward_redeem', { eco_redeem: false })).toBe(false);
    expect(isFeatureEnabled('eco_reward_redeem', WHATSAPP_SYNDICATE_FOCUS_PRESET)).toBe(false);
  });

  it('guards ECO Rewards UI inside CreditRedeemAirtime with eco_reward_redeem', () => {
    const content = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/CreditRedeemAirtime.tsx'),
      'utf8'
    );
    expect(content).toContain("isEnabled('eco_reward_redeem')");
    expect(content).toMatch(/isEcoRedeemEnabled\s*&&\s*activeTab\s*===\s*'eco'/);
  });
});

describe('Nigerian Brand Jingle Studio Feature Toggle Gating & Admin Access', () => {
  it('defaults brand_jingle_studio and nav_jingle_studio to false until switched on by Admin', () => {
    expect(isFeatureEnabled('brand_jingle_studio', {})).toBe(false);
    expect(isFeatureEnabled('nav_jingle_studio', {})).toBe(false);
    expect(isFeatureEnabled('nigerian_jingle', {})).toBe(false);
    expect(isFeatureEnabled('jingle_studio', {})).toBe(false);
    expect(isFeatureEnabled('brand_jingle', {})).toBe(false);
    expect(isFeatureEnabled('brand_jingle_studio', WHATSAPP_SYNDICATE_FOCUS_PRESET)).toBe(false);
  });

  it('becomes enabled when Admin turns brand_jingle_studio or nav_jingle_studio on', () => {
    expect(isFeatureEnabled('brand_jingle_studio', { brand_jingle_studio: true })).toBe(true);
    expect(isFeatureEnabled('nav_jingle_studio', { nav_jingle_studio: true })).toBe(true);
    expect(isFeatureEnabled('brand_jingle_studio', { brand_jingle_studio: true, nigerian_jingle: false })).toBe(true);
    expect(isFeatureEnabled('brand_jingle_studio', { brand_jingle_studio: false })).toBe(false);
  });

  it('gates user routes and navigation items while keeping Admin views accessible', () => {
    const appCode = fs.readFileSync(path.resolve(process.cwd(), 'src/App.tsx'), 'utf8');
    expect(appCode).toContain('<FeatureRoute feature="brand_jingle_studio"');
    expect(appCode).toContain('path="/jingle-studio"');

    const sideNav = fs.readFileSync(path.resolve(process.cwd(), 'src/components/SideNavMenu.tsx'), 'utf8');
    expect(sideNav).toContain("isEnabled('brand_jingle_studio')");
    expect(sideNav).toContain("isEnabled('nav_jingle_studio')");

    const topNav = fs.readFileSync(path.resolve(process.cwd(), 'src/components/TopNavMenu.tsx'), 'utf8');
    expect(topNav).toContain("isEnabled('brand_jingle_studio')");

    const marketplace = fs.readFileSync(path.resolve(process.cwd(), 'src/components/MarketingAppsMarketplace.tsx'), 'utf8');
    expect(marketplace).toContain("isEnabled('brand_jingle_studio')");

    const dashboard = fs.readFileSync(path.resolve(process.cwd(), 'src/components/Dashboard.tsx'), 'utf8');
    expect(dashboard).toContain("case 'jingle-studio':");

    const adminPanel = fs.readFileSync(path.resolve(process.cwd(), 'src/components/AdminPanel.tsx'), 'utf8');
    expect(adminPanel).toContain('BrandJingleStudio');
    expect(adminPanel).toContain('isAdminView={true}');

    const adminPage = fs.readFileSync(path.resolve(process.cwd(), 'src/components/AdminPage.tsx'), 'utf8');
    expect(adminPage).toContain('brand-jingle');
  });
});

