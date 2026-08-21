import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  test: {
    // The deterministic domain layer is pure TypeScript with no React Native
    // imports, so it runs in plain Node. Screens are verified by typecheck and
    // by device walkthrough, not by a JSDOM simulation of React Native.
    environment: "node",
    include: ["tests/domain/**/*.test.ts"],
    reporters: ["default"],
  },
});
