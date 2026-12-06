import { describe, expect, it } from "vitest";
import {
  AD_ANIMATION_TYPES,
  AD_FORMAT_CATALOG,
  getAnimationLabel,
  isClickEventType,
  isImpressionEventType,
  isInteractionEventType,
  normalizeAdAnimationType,
  normalizeAdCreativeMeta,
} from "./adAnimation";

describe("ad animation presets & rich media formats", () => {
  it("supports static/pulse/cube/scratch plus glitter and all 10 new rich media templates", () => {
    expect(AD_ANIMATION_TYPES).toEqual([
      "none",
      "pulse_glow",
      "cube_3d",
      "scratch_reveal",
      "glitter_ad",
      "swipe_deck",
      "drag_drop",
      "shake_reveal",
      "swipe_reveal",
      "spin_wheel",
      "tap_pop",
      "parallax_3d",
      "carousel_3d",
      "mini_game",
      "expandable_banner",
    ]);
    expect(AD_FORMAT_CATALOG).toHaveLength(15);
    expect(AD_FORMAT_CATALOG.every((f) => f.enabled && f.supported)).toBe(true);
    expect(normalizeAdAnimationType("pulse_glow")).toBe("pulse_glow");
    expect(normalizeAdAnimationType("spin_wheel")).toBe("spin_wheel");
    expect(normalizeAdAnimationType("script")).toBe("none");
    expect(getAnimationLabel("expandable_banner")).toBe("Expandable");
  });

  it("classifies impressions, destination clicks, and rich media interactions accurately", () => {
    expect(isImpressionEventType("impression")).toBe(true);
    expect(isImpressionEventType("view")).toBe(true);
    expect(isImpressionEventType("wheel_spin")).toBe(false);

    expect(isClickEventType("click")).toBe(true);
    expect(isClickEventType("cta_click")).toBe(true);
    expect(isClickEventType("expand")).toBe(false);

    expect(isInteractionEventType("wheel_spin")).toBe(true);
    expect(isInteractionEventType("scratch_reveal")).toBe(true);
    expect(isInteractionEventType("game_complete")).toBe(true);
    expect(isInteractionEventType("click")).toBe(false);
    expect(isInteractionEventType("impression")).toBe(false);
  });

  it("sanitizes creative metadata strictly and preserves contextual targeting fields", () => {
    expect(
      normalizeAdCreativeMeta({ reveal_message: "  <b>Offer</b>\nends today  " }, "scratch_reveal"),
    ).toEqual({ reveal_message: "bOffer/b ends today" });

    expect(
      normalizeAdCreativeMeta({ reveal_message: "x".repeat(200) }, "scratch_reveal").reveal_message,
    ).toHaveLength(180);

    // Strips unsupported creative fields on formats that don't support them while preserving category/accent/cta
    expect(
      normalizeAdCreativeMeta(
        {
          reveal_message: "Offer",
          category: "fashion",
          context_keywords: ["shoes", "lagos"],
          accent_color: "#EA580C",
          cta_label: "Shop Deal",
        },
        "pulse_glow",
      ),
    ).toEqual({
      category: "fashion",
      context_keywords: ["shoes", "lagos"],
      accent_color: "#ea580c",
      cta_label: "Shop Deal",
    });

    // Rejects javascript: URLs and malformed hex colors
    expect(
      normalizeAdCreativeMeta(
        {
          secondary_image_url: "javascript:alert(1)",
          accent_color: "expression(alert(1))",
          before_label: "<script>Old</script>",
          after_label: "New",
        },
        "swipe_reveal",
      ),
    ).toEqual({
      before_label: "scriptOld/script",
      after_label: "New",
    });

    // Clamps swipe deck cards to max 5 and spin wheel prizes to 2..6
    const deckMeta = normalizeAdCreativeMeta(
      {
        cards: Array.from({ length: 8 }, (_, idx) => ({
          title: `Card ${idx + 1}`,
          subtitle: `Sub ${idx + 1}`,
        })),
      },
      "swipe_deck",
    );
    expect(deckMeta.cards).toHaveLength(5);

    const wheelMeta = normalizeAdCreativeMeta(
      {
        wheel_prizes: ["10% OFF", "20% OFF", "Free Delivery", "Bonus", "VIP", "Gift", "Extra"],
      },
      "spin_wheel",
    );
    expect(wheelMeta.wheel_prizes).toHaveLength(6);

    const clampedGame = normalizeAdCreativeMeta({ game_goal: 99 }, "mini_game");
    expect(clampedGame.game_goal).toBe(8);
  });
});