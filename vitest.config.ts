import { defineConfig } from "vitest/config";
import path from "path";

const templateRoot = path.resolve(import.meta.dirname);

export default defineConfig({
  root: templateRoot,
  esbuild: { jsx: "automatic" },
  resolve: {
    alias: {
      "@": path.resolve(templateRoot, "client", "src"),
      "@shared": path.resolve(templateRoot, "shared"),
      "@assets": path.resolve(templateRoot, "attached_assets"),
    },
  },
  test: {
    environment: "node",
    // Keep legacy fixtures independent of a developer's selected mainnet .env profile.
    // Mainnet tests explicitly select their own chain, protocol and activation flag.
    env: {
      VITE_PRIVACY_CHAIN_IDS: "46630",
      VITE_PRIVACY_PROTOCOL: "hylsia-pp-v1",
      VITE_PRIVACY_ENABLE_MAINNET_APP: "false",
    },
    include: ["server/**/*.test.ts", "server/**/*.spec.ts"],
    testTimeout: 20000,
  },
});
