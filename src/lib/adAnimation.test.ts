import { describe, expect, it } from "vitest";
import {
  AD_ANIMATION_TYPES,
  normalizeAdAnimationType,
  normalizeAdCreativeMeta,
} from "./adAnimation";

describe("ad animation presets", () => {
  it("allows only the four supported banner animation types", () => {
    expect(AD_ANIMATION_TYPES).toEqual(["none", "pulse_glow", "cube_3d", "scratch_reveal"]);
    expect(normalizeAdAnimationType("pulse_glow")).toBe("pulse_glow");
    expect(normalizeAdAnimationType("script")).toBe("none");
  });

  it("keeps creative metadata as bounded plain text for scratch-to-reveal", () => {
    expect(normalizeAdCreativeMeta({ reveal_message: "  <b>Offer</b>\nends today  " }, "scratch_reveal"))
      .toEqual({ reveal_message: "bOffer/b ends today" });
    expect(normalizeAdCreativeMeta({ reveal_message: "x".repeat(200) }, "scratch_reveal").reveal_message)
      .toHaveLength(180);
    expect(normalizeAdCreativeMeta({ reveal_message: "Offer" }, "pulse_glow")).toEqual({});
  });
});