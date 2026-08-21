import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

/**
 * Database test configuration.
 *
 * Kept separate from vitest.config.mts because these tests need a real
 * PostgreSQL connection and the domain tests must stay runnable — fast, and
 * with no credentials — by anyone who clones the repository.
 *
 *     npm run test:db
 *
 * Every test opens a transaction and rolls it back, so running this against
 * a shared database leaves no residue. It is still a real connection: do not
 * point SUPABASE_DB_URL at a database whose contents matter without reading
 * tests/database/helpers.ts first.
 */
export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  test: {
    environment: "node",
    include: ["tests/database/**/*.test.ts"],
    // Each test opens its own transaction on its own connection. Running
    // files in parallel would multiply connections against the pooler for no
    // real gain, and makes a failure harder to read.
    fileParallelism: false,
    testTimeout: 60_000,
    hookTimeout: 60_000,
  },
});
