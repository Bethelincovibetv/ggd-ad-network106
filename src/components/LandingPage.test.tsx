import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

const { mockNavigate } = vi.hoisted(() => ({
  mockNavigate: vi.fn(),
}));

vi.mock("react-router-dom", async () => {
  const actual = await vi.importActual<typeof import("react-router-dom")>("react-router-dom");
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

vi.mock("@/integrations/supabase/client", () => {
  const chain: any = {
    select: vi.fn(() => chain),
    eq: vi.fn(() => chain),
    or: vi.fn(() => chain),
    ilike: vi.fn(() => chain),
    order: vi.fn(() => Promise.resolve({ data: [], error: null })),
    limit: vi.fn(() => Promise.resolve({ data: [], error: null })),
    maybeSingle: vi.fn(() => Promise.resolve({ data: null, error: null })),
    single: vi.fn(() => Promise.resolve({ data: null, error: null })),
    then: (resolve: any) => Promise.resolve({ data: [], count: 0, error: null }).then(resolve),
  };
  return {
    SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_PUBLISHABLE_KEY: "test-key",
    supabase: {
      auth: {
        getUser: vi.fn().mockResolvedValue({ data: { user: null } }),
        getSession: vi.fn().mockResolvedValue({ data: { session: null } }),
      },
      from: vi.fn(() => chain),
    },
  };
});

vi.mock("@/hooks/useFeatureToggles", () => ({
  useFeatureToggles: () => ({
    isEnabled: () => true,
    aiChatEnabled: false,
    loading: false,
  }),
}));

vi.mock("@/hooks/useHomepageImages", () => ({
  useHomepageImages: () => ({
    getImage: (sectionKey: string) => ({
      src: `/mock-${sectionKey}.jpg`,
      fallbackSrc: `/fallback-${sectionKey}.jpg`,
      alt: `Mock ${sectionKey}`,
      isCustomPublished: false,
    }),
  }),
}));

vi.mock("@/components/YouTubeEmbed", () => ({
  default: () => <div data-testid="youtube-embed" />,
}));

vi.mock("@/components/MarketingAppsMarketplace", () => ({
  default: ({ title }: { title?: string }) => <div data-testid="marketing-apps">{title}</div>,
}));

vi.mock("@/components/AdminChatWidget", () => ({
  default: () => <div data-testid="admin-chat-widget" />,
}));

import LandingPage from "@/components/LandingPage";

describe("LandingPage design refinement preservation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.defineProperty(window, "IntersectionObserver", {
      writable: true,
      value: vi.fn().mockImplementation(() => ({
        observe: vi.fn(),
        disconnect: vi.fn(),
        unobserve: vi.fn(),
      })),
    });
  });

  it("preserves all core GGD messaging, brand identity, CTAs, and interactive flows", async () => {
    const onGetStarted = vi.fn();

    render(
      <MemoryRouter>
        <LandingPage onGetStarted={onGetStarted} whatsappPositioning={false} />
      </MemoryRouter>
    );

    // Core brand positioning & messaging
    expect(screen.getByText(/Everyone Has Influence\. Every/i)).toBeTruthy();
    expect(screen.getByText(/Business Deserves Visibility\./i)).toBeTruthy();
    expect(screen.getByText(/Making Business Visibility More Accessible/i)).toBeTruthy();
    expect(screen.getByText(/What GGD Helps You Do/i)).toBeTruthy();
    expect(screen.getByText(/Your Business Deserves to Be Seen/i)).toBeTruthy();
    expect(screen.getByText(/Your Influence Has Value/i)).toBeTruthy();
    expect(screen.getByText(/10 contacts\. 100 contacts\. Every connection counts\./i)).toBeTruthy();
    expect(screen.getAllByText(/23a Adebayo Doherty Rd, Lekki Phase 1, Lagos/i).length).toBeGreaterThan(0);

    // Primary CTA triggers auth/start flow
    fireEvent.click(screen.getAllByText(/Advertise Your Business/i)[0]);
    expect(onGetStarted).toHaveBeenCalledTimes(1);

    // Mobile drawer opens and closes cleanly
    const menuBtn = screen.getByLabelText(/Open navigation menu/i);
    fireEvent.click(menuBtn);
    expect(screen.getByText(/Register as Syndicate Member/i)).toBeTruthy();
    fireEvent.click(screen.getByLabelText(/Close navigation menu/i));

    // How It Works switcher works
    fireEvent.click(screen.getByText(/For Everyday Participants/i));
    await waitFor(() => {
      expect(screen.getByText(/Submit Screenshot Proof/i)).toBeTruthy();
      expect(screen.getByText(/Apply as Syndicate Promoter/i)).toBeTruthy();
    });
  }, 15000);

  it("preserves WhatsApp positioning mode cards and CTAs cleanly", async () => {
    const onGetStarted = vi.fn();

    render(
      <MemoryRouter>
        <LandingPage onGetStarted={onGetStarted} whatsappPositioning={true} />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText(/Why Businesses Use GGD/i)).toBeTruthy();
      expect(screen.getByText(/Target Customers by Nigerian State/i)).toBeTruthy();
      expect(screen.getByText(/Vetted & Managed Promoter Team/i)).toBeTruthy();
      expect(screen.getByText(/Ready to Get Customers Messaging You\?/i)).toBeTruthy();
    });
  }, 15000);
});
