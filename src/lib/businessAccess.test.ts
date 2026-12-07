import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  canAccessBusinessInsideFeature,
  isBusinessVerified,
} from './businessAccess';

describe('businessAccess — Verified & Activated Business Gating', () => {
  it('denies access to unactivated and unverified users', () => {
    expect(
      canAccessBusinessInsideFeature({
        isActivated: false,
        requiresActivation: true,
        profileIsVerified: false,
        businessProfileIsVerified: false,
      })
    ).toBe(false);
  });

  it('denies access to activated users who are NOT verified as a business', () => {
    expect(
      canAccessBusinessInsideFeature({
        isActivated: true,
        requiresActivation: false,
        profileIsVerified: false,
        profileVerificationStatus: 'UNVERIFIED',
        businessProfileIsVerified: false,
        businessProfileVerificationStatus: 'FLAGGED_FOR_MANUAL_REVIEW',
        verificationBadgeGranted: false,
        verificationStatus: 'REJECTED',
      })
    ).toBe(false);
  });

  it('denies access to verified businesses whose account has NOT been activated yet', () => {
    expect(
      canAccessBusinessInsideFeature({
        isActivated: false,
        requiresActivation: true,
        profileIsVerified: true,
        businessProfileIsVerified: true,
        verificationBadgeGranted: true,
        verificationStatus: 'VERIFIED',
      })
    ).toBe(false);
  });

  it('grants access ONLY when account is activated AND business is verified', () => {
    expect(
      canAccessBusinessInsideFeature({
        isActivated: true,
        requiresActivation: false,
        businessProfileIsVerified: true,
      })
    ).toBe(true);

    expect(
      canAccessBusinessInsideFeature({
        isActivated: true,
        requiresActivation: false,
        verificationBadgeGranted: true,
      })
    ).toBe(true);

    expect(
      isBusinessVerified({
        verificationStatus: 'VERIFIED',
      })
    ).toBe(true);
  });

  it('hides Business Inside Your Business from TopNavMenu & SideNavMenu and gates it across Business Management, Growth, Dashboard & Guide', () => {
    const sideNav = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/SideNavMenu.tsx'),
      'utf8'
    );
    expect(sideNav).not.toContain("id: 'business-inside'");
    expect(sideNav).not.toContain('Hidden Business Lab');

    const topNav = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/TopNavMenu.tsx'),
      'utf8'
    );
    expect(topNav).not.toContain("id: 'business-inside'");
    expect(topNav).not.toContain('Business Lab');

    const dashboard = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/Dashboard.tsx'),
      'utf8'
    );
    expect(dashboard).toContain('useVerifiedBusinessAccess');
    expect(dashboard).toContain('canAccessBusinessInside');

    const growth = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/BusinessGrowthDashboard.tsx'),
      'utf8'
    );
    expect(growth).toContain('useVerifiedBusinessAccess');
    expect(growth).toContain('{canAccessBusinessInside && (');

    const storefront = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/BusinessStorefront.tsx'),
      'utf8'
    );
    expect(storefront).toContain('BusinessInsideModule');
    expect(storefront).toContain('canAccessBusinessInside');
    expect(storefront).toContain('value="business-inside"');

    const guide = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/UserGuide.tsx'),
      'utf8'
    );
    expect(guide).toContain('useVerifiedBusinessAccess');
    expect(guide).toContain('if (canAccessBusinessInside)');
    expect(guide).toContain('The Business Inside Your Business');
  });
});
