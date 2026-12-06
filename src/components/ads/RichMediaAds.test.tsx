import React from "react";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import AnimatedBannerCreative from "@/components/AnimatedBannerCreative";
import RichMediaFormatConfigurator from "@/components/ads/RichMediaFormatConfigurator";
import AdminAdManager from "@/components/AdminAdManager";
import { resetEnabledAdFormatsCacheForTests } from "@/hooks/useEnabledAdFormats";
import {
  AD_ANIMATION_TYPES,
  AdAnimationType,
  WORKING_3_AD_FORMATS,
} from "@/lib/adAnimation";

const insertSpy = vi.fn().mockResolvedValue({ error: null });
const updateEqSpy = vi.fn().mockResolvedValue({ error: null });
const updateSpy = vi.fn(() => ({ eq: updateEqSpy }));
const upsertSpy = vi.fn().mockResolvedValue({ error: null });
let mockStoredEnabledFormatsValue: string | null = null;

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      getUser: vi.fn().mockResolvedValue({ data: { user: { id: "admin-1" } } }),
    },
    from: vi.fn((table: string) => {
      if (table === "app_settings") {
        return {
          select: vi.fn(() => ({
            eq: vi.fn(() => ({
              maybeSingle: vi.fn().mockImplementation(async () => ({
                data: mockStoredEnabledFormatsValue !== null ? { value: mockStoredEnabledFormatsValue } : null,
                error: null,
              })),
            })),
          })),
          upsert: upsertSpy,
        };
      }
      if (table === "ads" || table === "api_keys" || table === "profiles") {
        return {
          select: vi.fn(() => ({
            order: vi.fn().mockResolvedValue({ data: [], error: null }),
            in: vi.fn().mockResolvedValue({ data: [], error: null }),
          })),
          update: updateSpy,
          delete: vi.fn(() => ({ eq: vi.fn().mockResolvedValue({ error: null }) })),
        };
      }
      return {
        insert: insertSpy,
        update: updateSpy,
        upsert: upsertSpy,
      };
    }),
  },
}));

import {
  resetAdTrackingSessionForTests,
  trackAdClick,
  trackAdEngagement,
  trackAdImpression,
} from "@/lib/adTracking";

// Minimal canvas & ResizeObserver shims for jsdom
beforeEach(() => {
  vi.clearAllMocks();
  mockStoredEnabledFormatsValue = null;
  resetEnabledAdFormatsCacheForTests();
  resetAdTrackingSessionForTests();

  if (typeof globalThis.ResizeObserver === "undefined") {
    globalThis.ResizeObserver = class ResizeObserver {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  }

  HTMLCanvasElement.prototype.getContext = vi.fn(() => ({
    clearRect: vi.fn(),
    fillRect: vi.fn(),
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    arc: vi.fn(),
    closePath: vi.fn(),
    fill: vi.fn(),
    stroke: vi.fn(),
    save: vi.fn(),
    restore: vi.fn(),
    fillText: vi.fn(),
    translate: vi.fn(),
    rotate: vi.fn(),
    setTransform: vi.fn(),
    createLinearGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
    getImageData: vi.fn(() => ({ data: new Uint8ClampedArray(16) })),
    globalCompositeOperation: "source-over",
    globalAlpha: 1,
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    lineCap: "round",
    lineJoin: "round",
    font: "",
    textAlign: "center",
  })) as unknown as typeof HTMLCanvasElement.prototype.getContext;
});

function buildSampleAd(animationType: AdAnimationType) {
  return {
    id: `ad-${animationType}`,
    title: "GGD Mega Launch Deal",
    description: "Save big on verified nationwide business promotions.",
    image_url: "https://example.com/banner.jpg",
    target_url: "https://example.com/offer",
    animation_type: animationType,
    creative_meta: {
      accent_color: "#ea580c",
      cta_label: "Claim Deal",
      reveal_message: "VIP25 unlocked for today",
      before_label: "Regular",
      after_label: "Boosted",
      expanded_headline: "Full Campaign Perks",
      expanded_body: "Reach verified shoppers nationwide.",
      cards: [
        { title: "Fast Reach", subtitle: "Targeted by state" },
        { title: "High CTR", subtitle: "Interactive HTML5 formats" },
      ],
      wheel_prizes: ["10% OFF", "Bonus Credits", "VIP Pass", "25% OFF"],
      drag_prompt: "Drop token to claim",
      game_goal: 3,
      game_reward_label: "Winner Bonus",
    },
  };
}

describe("AnimatedBannerCreative rich media templates", () => {
  it.each(AD_ANIMATION_TYPES)("renders %s cleanly without errors", (formatId) => {
    const { container } = render(<AnimatedBannerCreative ad={buildSampleAd(formatId)} />);
    expect(container.firstChild).not.toBeNull();
  });

  it("tracks rich media interactions independently from outer clicks", () => {
    const parentClick = vi.fn();
    const engagementSpy = vi.fn();
    const ctaSpy = vi.fn();

    render(
      <div onClick={parentClick}>
        <AnimatedBannerCreative
          ad={buildSampleAd("expandable_banner")}
          onEngagement={engagementSpy}
          onCtaClick={ctaSpy}
        />
      </div>,
    );

    // Expanding fires 'expand' without triggering parent destination navigation
    fireEvent.click(screen.getByRole("button", { name: /expand/i }));
    expect(engagementSpy).toHaveBeenCalledWith("expand");
    expect(parentClick).not.toHaveBeenCalled();

    // Expanded state exposes Close / Collapse button and explicit CTA
    fireEvent.click(screen.getByRole("button", { name: /claim deal/i }));
    expect(ctaSpy).toHaveBeenCalledTimes(1);
    expect(parentClick).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: /close/i }));
    expect(engagementSpy).toHaveBeenCalledWith("collapse");
  });

  it("supports swipe deck navigation, slider reveal, tap-and-pop, spin wheel, and shake fallback", () => {
    const engagement = vi.fn();

    const { rerender } = render(
      <AnimatedBannerCreative ad={buildSampleAd("swipe_deck")} onEngagement={engagement} />,
    );
    fireEvent.click(screen.getByRole("button", { name: /next card/i }));
    expect(engagement).toHaveBeenCalledWith("swipe");

    rerender(<AnimatedBannerCreative ad={buildSampleAd("swipe_reveal")} onEngagement={engagement} />);
    const slider = screen.getByRole("slider");
    fireEvent.change(slider, { target: { value: "80" } });
    expect(engagement).toHaveBeenCalledWith("reveal");

    rerender(<AnimatedBannerCreative ad={buildSampleAd("spin_wheel")} onEngagement={engagement} />);
    fireEvent.click(screen.getByRole("button", { name: /spin the wheel/i }));
    expect(engagement).toHaveBeenCalledWith("wheel_spin");

    rerender(<AnimatedBannerCreative ad={buildSampleAd("shake_reveal")} onEngagement={engagement} />);
    fireEvent.click(screen.getByRole("button", { name: /shake \/ tap to reveal/i }));
    expect(engagement).toHaveBeenCalledWith("reveal");
  });

  it("completes mini-game challenge and pops offer bubbles", () => {
    const engagement = vi.fn();
    const { rerender } = render(
      <AnimatedBannerCreative ad={buildSampleAd("mini_game")} onEngagement={engagement} />,
    );

    fireEvent.click(screen.getByRole("button", { name: /start mini-game/i }));
    expect(engagement).toHaveBeenCalledWith("game_start");

    const tokenBtns = screen.getAllByRole("button", { name: /catch offer token/i });
    expect(tokenBtns.length).toBe(3);
    tokenBtns.forEach((btn) => fireEvent.click(btn));
    expect(engagement).toHaveBeenCalledWith("game_complete");

    rerender(<AnimatedBannerCreative ad={buildSampleAd("tap_pop")} onEngagement={engagement} />);
    const popBtns = screen.getAllByRole("button", { name: /deal 1|bonus|vip|prize/i });
    expect(popBtns.length).toBeGreaterThanOrEqual(3);
    fireEvent.click(popBtns[0]);
    expect(engagement).toHaveBeenCalledWith("tap_pop");
  });
});

describe("RichMediaFormatConfigurator", () => {
  it("switches formats, filters categories, and toggles desktop/mobile preview", () => {
    const onChangeType = vi.fn();
    const onChangeMeta = vi.fn();

    render(
      <RichMediaFormatConfigurator
        animationType="none"
        creativeMeta={{}}
        previewAd={{
          title: "Preview Headline",
          description: "Preview description",
          image_url: "https://example.com/ad.jpg",
        }}
        onChangeAnimationType={onChangeType}
        onChangeCreativeMeta={onChangeMeta}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /gamified/i }));
    fireEvent.click(screen.getByRole("button", { name: /spin wheel/i }));
    expect(onChangeType).toHaveBeenCalledWith("spin_wheel");

    fireEvent.click(screen.getByRole("button", { name: /mobile/i }));
    expect(screen.getByRole("button", { name: /desktop/i })).toBeInTheDocument();
  });

  it("hides disabled formats and automatically falls back when current format is disabled", async () => {
    const onChangeType = vi.fn();
    const onChangeMeta = vi.fn();

    render(
      <RichMediaFormatConfigurator
        animationType="spin_wheel"
        enabledFormats={WORKING_3_AD_FORMATS}
        creativeMeta={{}}
        previewAd={{
          title: "Preview Headline",
          description: "Preview description",
          image_url: "https://example.com/ad.jpg",
        }}
        onChangeAnimationType={onChangeType}
        onChangeCreativeMeta={onChangeMeta}
      />,
    );

    expect(screen.queryByRole("button", { name: /spin wheel/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /scratch foil/i })).toBeNull();
    expect(screen.getByRole("button", { name: /static/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /pulse/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /3d cube/i })).toBeInTheDocument();

    await waitFor(() => {
      expect(onChangeType).toHaveBeenCalledWith("none");
    });
  });

  it("falls back to cube_3d when none is disabled and cube_3d is enabled", async () => {
    const onChangeType = vi.fn();

    render(
      <RichMediaFormatConfigurator
        animationType="scratch_reveal"
        enabledFormats={["cube_3d"]}
        creativeMeta={{}}
        previewAd={{
          title: "Cube Ad",
          description: "Cube description",
          image_url: null,
        }}
        onChangeAnimationType={onChangeType}
        onChangeCreativeMeta={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(onChangeType).toHaveBeenCalledWith("cube_3d");
    });
  });
});

describe("AdminAdManager Format Management", () => {
  it("toggles all 15 formats, applies presets, and persists enabled_ad_formats to app_settings", async () => {
    render(<AdminAdManager />);

    const formatTab = await screen.findByRole("tab", { name: /format management/i });
    fireEvent.click(formatTab);

    expect(await screen.findByTestId("admin-format-management")).toBeInTheDocument();
    expect(screen.getByText(/3 of 15 Active/i)).toBeInTheDocument();

    // Enable All 15 & Save
    fireEvent.click(screen.getByRole("button", { name: /enable all 15/i }));
    expect(screen.getByText(/15 of 15 Active/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /save format settings/i }));
    await waitFor(() => {
      expect(upsertSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          key: "enabled_ad_formats",
          value: JSON.stringify([...AD_ANIMATION_TYPES]),
        }),
        { onConflict: "key" },
      );
    });

    // Enable Working 3 Only & Save
    fireEvent.click(screen.getByRole("button", { name: /enable working 3 only/i }));
    expect(screen.getByText(/3 of 15 Active/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /save format settings/i }));
    await waitFor(() => {
      expect(upsertSpy).toHaveBeenLastCalledWith(
        expect.objectContaining({
          key: "enabled_ad_formats",
          value: JSON.stringify([...WORKING_3_AD_FORMATS]),
        }),
        { onConflict: "key" },
      );
    });
  });
});

describe("adTracking deduplication and separation", () => {
  it("deduplicates impressions and engagements per session while keeping clicks distinct", async () => {
    expect(await trackAdImpression("ad-1", 10, "feed")).toBe(true);
    expect(await trackAdImpression("ad-1", 10, "feed")).toBe(false);

    expect(await trackAdEngagement("ad-1", "wheel_spin", "feed")).toBe(true);
    expect(await trackAdEngagement("ad-1", "wheel_spin", "feed")).toBe(false);
    expect(await trackAdEngagement("ad-1", "tap_pop", "feed")).toBe(true);

    expect(await trackAdClick("ad-1", 5)).toBe(true);
    // Debounced rapid second tap within 1.2s
    expect(await trackAdClick("ad-1", 6)).toBe(false);

    // Placeholder IDs should never write database rows
    expect(await trackAdImpression("default-ggd-ad", 0, "feed")).toBe(false);
  });
});
