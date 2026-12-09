import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react-swc";
import path from "path";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./src/test/setup.ts"],
    include: ["src/**/*.{test,spec}.{ts,tsx}"],
    exclude: [
      "src/lib/adTargeting.test.ts",
      "src/lib/bannerAds.test.ts",
      "src/lib/callChatNavigation.test.ts",
      "src/lib/callPayload.test.ts",
      "src/lib/profileNotes.test.ts",
      "src/lib/pushPolicy.test.ts",
      "src/lib/vixoraAdminTools.test.ts",
      "src/lib/vixoraServerHandler.test.ts",
      "src/vixora/server/vixoraDb.test.ts",
      "src/server/digitalProductsRoutes.test.ts",
    ],
  },
  resolve: {
    alias: { "@": path.resolve(__dirname, "./src") },
  },
});
