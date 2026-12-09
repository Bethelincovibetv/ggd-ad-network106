import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

const {
  mockGetSession,
  mockUserRoles,
  mockAppSettingsRow,
  mockUpsert,
  mockStorageUpload,
  mockStorageRemove,
  mockStorageGetPublicUrl,
  toastSuccessSpy,
  toastErrorSpy,
} = vi.hoisted(() => ({
  mockGetSession: vi.fn(),
  mockUserRoles: { value: [{ role: "admin" }] as Array<{ role: string }>, error: null as any },
  mockAppSettingsRow: { value: null as string | null, error: null as any },
  mockUpsert: vi.fn(),
  mockStorageUpload: vi.fn(),
  mockStorageRemove: vi.fn(),
  mockStorageGetPublicUrl: vi.fn((path: string) => ({
    data: {
      publicUrl: `https://example.supabase.co/storage/v1/object/public/slide-images/${path}`,
    },
  })),
  toastSuccessSpy: vi.fn(),
  toastErrorSpy: vi.fn(),
}));

vi.mock("sonner", () => ({
  toast: {
    success: toastSuccessSpy,
    error: toastErrorSpy,
    info: vi.fn(),
  },
}));

vi.mock("@/integrations/supabase/client", () => ({
  SUPABASE_URL: "https://example.supabase.co",
  SUPABASE_PUBLISHABLE_KEY: "test-anon-key",
  supabase: {
    auth: {
      getSession: mockGetSession,
    },
    from: vi.fn((table: string) => {
      if (table === "user_roles") {
        return {
          select: vi.fn(() => ({
            eq: vi.fn().mockResolvedValue({
              data: mockUserRoles.value,
              error: mockUserRoles.error,
            }),
          })),
        };
      }
      if (table === "app_settings") {
        return {
          select: vi.fn(() => ({
            eq: vi.fn(() => ({
              maybeSingle: vi.fn().mockResolvedValue({
                data: mockAppSettingsRow.value !== null ? { value: mockAppSettingsRow.value } : null,
                error: mockAppSettingsRow.error,
              }),
            })),
          })),
          upsert: mockUpsert,
        };
      }
      return {
        select: vi.fn().mockResolvedValue({ data: [], error: null }),
      };
    }),
    storage: {
      from: vi.fn(() => ({
        upload: mockStorageUpload,
        remove: mockStorageRemove,
        getPublicUrl: mockStorageGetPublicUrl,
      })),
    },
  },
}));

import {
  buildHomepageImageEntries,
  canDeleteHomepageSectionCustomImage,
  HOMEPAGE_IMAGE_SECTION_MAP,
  HOMEPAGE_IMAGE_SECTIONS,
  HomepageImagesStoredConfig,
  parseHomepageImagesConfig,
  resolveHomepageSectionImage,
  validateHomepageImageFile,
} from "@/lib/homepageImages";
import {
  deleteHomepageSectionCustomImage,
  HOMEPAGE_IMAGES_CACHE_KEY,
  saveHomepageSectionImage,
  verifyHomepageAdminAuthorization,
} from "@/services/homepageImageService";
import { HomepageSectionImage } from "@/components/HomepageSectionImage";
import AdminHomepageImageManager from "@/components/admin/AdminHomepageImageManager";

describe("Homepage Image Manager", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.removeItem(HOMEPAGE_IMAGES_CACHE_KEY);
    // Force storage.upload branch in test environment instead of real network XHR
    vi.stubGlobal("XMLHttpRequest", undefined);
    vi.stubGlobal("URL", {
      ...URL,
      createObjectURL: vi.fn(() => "blob:http://localhost/preview-image"),
      revokeObjectURL: vi.fn(),
    });

    mockGetSession.mockResolvedValue({
      data: {
        session: {
          access_token: "admin-jwt",
          user: { id: "admin-1", email: "admin@ggdadnetwork.com" },
        },
      },
      error: null,
    });
    mockUserRoles.value = [{ role: "admin" }];
    mockUserRoles.error = null;
    mockAppSettingsRow.value = null;
    mockAppSettingsRow.error = null;
    mockUpsert.mockImplementation(async (payload: { value: string }) => {
      mockAppSettingsRow.value = payload.value;
      return { error: null };
    });
    mockStorageUpload.mockResolvedValue({ error: null });
    mockStorageRemove.mockResolvedValue({ error: null });
  });

  it("validates allowed image file types and 5 MB limit strictly", () => {
    expect(
      validateHomepageImageFile({ name: "hero.jpg", type: "image/jpeg", size: 250_000 })
    ).toEqual({ valid: true, extension: "jpg" });

    expect(
      validateHomepageImageFile({ name: "banner.webp", type: "image/webp", size: 1_200_000 })
    ).toEqual({ valid: true, extension: "webp" });

    expect(
      validateHomepageImageFile({ name: "vector.svg", type: "image/svg+xml", size: 10_000 }).valid
    ).toBe(false);

    expect(
      validateHomepageImageFile({ name: "anim.gif", type: "image/gif", size: 50_000 }).valid
    ).toBe(false);

    expect(
      validateHomepageImageFile({ name: "empty.png", type: "image/png", size: 0 }).valid
    ).toBe(false);

    expect(
      validateHomepageImageFile({
        name: "huge.png",
        type: "image/png",
        size: 6 * 1024 * 1024,
      }).valid
    ).toBe(false);
  });

  it("covers all 7 required core homepage sections independently and isolates draft/published states", () => {
    const coreKeys = HOMEPAGE_IMAGE_SECTIONS.filter((s) => s.group === "core").map(
      (s) => s.sectionKey
    );
    expect(coreKeys).toEqual([
      "hero",
      "for_businesses",
      "for_people",
      "how_it_works",
      "state_targeting",
      "promoter_network",
      "final_cta",
    ]);

    const config: HomepageImagesStoredConfig = {
      version: 1,
      sections: {
        hero: {
          name: "Custom Festive Hero",
          imageUrl: "https://example.supabase.co/storage/v1/object/public/slide-images/homepage/hero/1.jpg",
          storagePath: "homepage/hero/1.jpg",
          altText: "Custom Hero Alt",
          isPublished: true,
          updatedAt: "2026-12-09T01:00:00.000Z",
        },
        state_targeting: {
          name: "Draft States Graphic",
          imageUrl: "https://example.supabase.co/storage/v1/object/public/slide-images/homepage/state_targeting/2.png",
          storagePath: "homepage/state_targeting/2.png",
          altText: "Draft States Alt",
          isPublished: false,
          updatedAt: "2026-12-09T01:05:00.000Z",
        },
      },
      unusedAssets: [],
    };

    // Published custom section resolves to custom URL
    const heroResolved = resolveHomepageSectionImage(config, "hero");
    expect(heroResolved.isCustomPublished).toBe(true);
    expect(heroResolved.src).toBe(
      "https://example.supabase.co/storage/v1/object/public/slide-images/homepage/hero/1.jpg"
    );
    expect(heroResolved.alt).toBe("Custom Hero Alt");

    // Unpublished draft keeps built-in default active on the live homepage
    const stateResolved = resolveHomepageSectionImage(config, "state_targeting");
    expect(stateResolved.isCustomPublished).toBe(false);
    expect(stateResolved.src).toBe(HOMEPAGE_IMAGE_SECTION_MAP.state_targeting.defaultImageUrl);

    // Other sections remain untouched defaults
    const businessesResolved = resolveHomepageSectionImage(config, "for_businesses");
    expect(businessesResolved.isCustomPublished).toBe(false);
    expect(businessesResolved.src).toBe(HOMEPAGE_IMAGE_SECTION_MAP.for_businesses.defaultImageUrl);

    const entries = buildHomepageImageEntries(config);
    expect(entries.find((e) => e.sectionKey === "hero")?.status).toBe("published_custom");
    expect(entries.find((e) => e.sectionKey === "state_targeting")?.status).toBe(
      "unpublished_draft"
    );
    expect(entries.find((e) => e.sectionKey === "final_cta")?.status).toBe("default_fallback");
  });

  it("blocks deleting built-in default or unbacked critical slots while allowing safe custom revert", () => {
    const builtInOnly = canDeleteHomepageSectionCustomImage({
      isCustomConfigured: false,
      isCritical: true,
      hasBuiltInFallback: true,
      sectionLabel: "Homepage Hero Image",
    });
    expect(builtInOnly.allowed).toBe(false);
    expect(builtInOnly.effect).toBe("blocked");

    const criticalWithoutFallback = canDeleteHomepageSectionCustomImage({
      isCustomConfigured: true,
      isCritical: true,
      hasBuiltInFallback: false,
      sectionLabel: "Homepage Hero Image",
    });
    expect(criticalWithoutFallback.allowed).toBe(false);

    const safeRevert = canDeleteHomepageSectionCustomImage({
      isCustomConfigured: true,
      isCritical: true,
      hasBuiltInFallback: true,
      sectionLabel: "Homepage Hero Image",
    });
    expect(safeRevert.allowed).toBe(true);
    expect(safeRevert.effect).toBe("revert_to_fallback");
  });

  it("rejects unauthorized non-admin and unauthenticated requests", async () => {
    mockGetSession.mockResolvedValueOnce({ data: { session: null }, error: null });
    await expect(verifyHomepageAdminAuthorization()).rejects.toThrow(
      /Administrator authentication is required/i
    );

    mockUserRoles.value = [{ role: "promoter" }];
    await expect(verifyHomepageAdminAuthorization()).rejects.toThrow(/Only authorized administrators/i);
  });

  it("preserves existing image if upload or DB write fails, and cleans up old file only after save succeeds", async () => {
    mockAppSettingsRow.value = JSON.stringify({
      version: 1,
      sections: {
        hero: {
          name: "Old Hero",
          imageUrl:
            "https://example.supabase.co/storage/v1/object/public/slide-images/homepage/hero/old.jpg",
          storagePath: "homepage/hero/old.jpg",
          altText: "Old Hero",
          isPublished: true,
          updatedAt: "2026-12-08T10:00:00.000Z",
        },
        for_businesses: {
          name: "Business Visual",
          imageUrl:
            "https://example.supabase.co/storage/v1/object/public/slide-images/homepage/for_businesses/keep.jpg",
          storagePath: "homepage/for_businesses/keep.jpg",
          altText: "Business Visual",
          isPublished: true,
          updatedAt: "2026-12-08T10:00:00.000Z",
        },
      },
      unusedAssets: [],
    });

    const newFile = new File(["binary-image-data"], "new-hero.png", { type: "image/png" });

    // Failure during DB upsert must NOT delete the old image
    mockUpsert.mockResolvedValueOnce({ error: { message: "DB connection dropped" } });
    await expect(
      saveHomepageSectionImage({
        sectionKey: "hero",
        file: newFile,
        name: "New Hero",
        altText: "Updated Hero Alt",
        isPublished: true,
      })
    ).rejects.toThrow(/DB connection dropped/);
    expect(mockStorageRemove).not.toHaveBeenCalled();

    // Successful replacement saves DB first and THEN removes old storage file without affecting other sections
    mockUpsert.mockImplementationOnce(async (payload: { value: string }) => {
      mockAppSettingsRow.value = payload.value;
      return { error: null };
    });

    const updated = await saveHomepageSectionImage({
      sectionKey: "hero",
      file: newFile,
      name: "New Hero",
      altText: "Updated Hero Alt",
      isPublished: true,
    });

    expect(updated.sections.hero?.name).toBe("New Hero");
    expect(updated.sections.hero?.storagePath).toMatch(/^homepage\/hero\/\d+_/);
    expect(updated.sections.for_businesses?.storagePath).toBe("homepage/for_businesses/keep.jpg");
    expect(mockStorageRemove).toHaveBeenCalledWith(["homepage/hero/old.jpg"]);

    // Deleting custom hero override reverts hero cleanly and cleans up the custom file
    const afterDelete = await deleteHomepageSectionCustomImage("hero");
    expect(afterDelete.sections.hero).toBeUndefined();
    expect(afterDelete.sections.for_businesses?.storagePath).toBe("homepage/for_businesses/keep.jpg");
    expect(mockStorageRemove).toHaveBeenCalledTimes(2);
    expect(parseHomepageImagesConfig(mockAppSettingsRow.value).sections.hero).toBeUndefined();
  });

  it("renders HomepageSectionImage with fallback protection when custom URL fails to load", () => {
    render(
      <HomepageSectionImage
        src="https://broken.example.com/missing.jpg"
        fallbackSrc="/fallback-hero.jpg"
        alt="Hero Showcase"
      />
    );

    const img = screen.getByAltText("Hero Showcase") as HTMLImageElement;
    expect(img.getAttribute("src")).toBe("https://broken.example.com/missing.jpg");

    fireEvent.error(img);
    expect(img.getAttribute("src")).toBe("/fallback-hero.jpg");
  });

  it("renders all 7 core sections in AdminHomepageImageManager and supports Preview & Replace confirmation flows", async () => {
    mockAppSettingsRow.value = JSON.stringify({
      version: 1,
      sections: {
        hero: {
          name: "Festive Hero",
          imageUrl:
            "https://example.supabase.co/storage/v1/object/public/slide-images/homepage/hero/custom.jpg",
          storagePath: "homepage/hero/custom.jpg",
          altText: "Festive Hero Alt",
          isPublished: true,
          updatedAt: "2026-12-09T02:00:00.000Z",
        },
      },
      unusedAssets: [],
    });

    render(<AdminHomepageImageManager />);

    await waitFor(() => {
      expect(screen.getByText("Homepage Image Manager")).toBeTruthy();
    });

    for (const key of [
      "hero",
      "for_businesses",
      "for_people",
      "how_it_works",
      "state_targeting",
      "promoter_network",
      "final_cta",
    ]) {
      expect(screen.getByTestId(`homepage-image-card-${key}`)).toBeTruthy();
    }

    // Open Preview on Hero card and switch between Desktop & Mobile views
    const heroCard = screen.getByTestId("homepage-image-card-hero");
    const previewBtn = heroCard.querySelector("button:has(svg)")!;
    expect(previewBtn).toBeTruthy();
    const buttons = Array.from(heroCard.querySelectorAll("button"));
    const previewButton = buttons.find((b) => b.textContent?.includes("Preview"))!;
    fireEvent.click(previewButton);

    await waitFor(() => {
      expect(screen.getByText("Homepage Hero Image — Section Preview")).toBeTruthy();
    });
    expect(screen.getByText("Desktop View")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Mobile/i }));
    expect(screen.getByText("Mobile View")).toBeTruthy();

    // Open Replace flow directly from preview modal, select a valid file, confirm replacement
    fireEvent.click(screen.getByRole("button", { name: /Replace Image/i }));
    await waitFor(() => {
      expect(screen.getByText(/Replace — Homepage Hero Image/i)).toBeTruthy();
    });

    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    const replacementFile = new File(["img"], "updated-hero.webp", { type: "image/webp" });
    fireEvent.change(fileInput, { target: { files: [replacementFile] } });

    await waitFor(() => {
      expect(screen.getByText(/Selected: updated-hero.webp/i)).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: /Continue to Replace/i }));
    await waitFor(() => {
      expect(screen.getByText("Confirm Homepage Image Replacement")).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: /Confirm Replacement/i }));
    await waitFor(() => {
      expect(mockStorageUpload).toHaveBeenCalledTimes(1);
      expect(mockUpsert).toHaveBeenCalledTimes(1);
      expect(toastSuccessSpy).toHaveBeenCalledWith(
        "Homepage Hero Image updated and published to the homepage!"
      );
    });
  });
});
