import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import pg from "pg";

/**
 * Postgres connection for the database test suite.
 *
 * Deliberately separate from scripts/db.mjs: that file is a plain-Node CLI
 * used by the ingestion scripts and cannot be imported from TypeScript
 * without a declaration file. The overlap is a dozen lines of env parsing,
 * which is cheaper than the indirection needed to share it.
 */

const ROOT = resolve(import.meta.dirname, "../..");

function loadEnvLocal(): void {
  try {
    const raw = readFileSync(resolve(ROOT, ".env.local"), "utf8");
    for (const line of raw.split(/\r?\n/)) {
      const match = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
      const key = match?.[1];
      if (key && !process.env[key]) {
        process.env[key] = (match?.[2] ?? "").replace(/^["']|["']$/g, "");
      }
    }
  } catch {
    // No .env.local: fall back to the ambient environment (CI secrets).
  }
}

export function newClient(): pg.Client {
  loadEnvLocal();

  const connectionString = process.env.SUPABASE_DB_URL;
  if (!connectionString) {
    throw new Error(
      "SUPABASE_DB_URL is not set. These tests need a database. " +
        "Add it to .env.local (git-ignored) or to the CI secrets.",
    );
  }

  return new pg.Client({
    connectionString,
    // See scripts/db.mjs: the pooler presents a certificate this client has
    // no CA bundle for. Developer tooling only; no application code path
    // disables verification.
    ssl: { rejectUnauthorized: false },
    connectionTimeoutMillis: 30_000,
    query_timeout: 60_000,
  });
}
