/**
 * Small Postgres helper for development tooling.
 *
 * Used by the verification scripts to inspect schema state and to run the
 * database security tests. It is NOT part of the application: nothing under
 * app/ or src/ imports it, and it reads a secret (SUPABASE_DB_URL) that must
 * never reach the mobile bundle.
 *
 *   node scripts/db.mjs "select 1"
 */

import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/** Minimal .env.local reader — avoids a dependency for six lines of parsing. */
export function loadEnv() {
  try {
    const raw = readFileSync(resolve(ROOT, ".env.local"), "utf8");
    for (const line of raw.split(/\r?\n/)) {
      const match = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
      if (match?.[1] && !process.env[match[1]]) {
        process.env[match[1]] = (match[2] ?? "").replace(/^["']|["']$/g, "");
      }
    }
  } catch {
    // No .env.local: fall back to the ambient environment (CI).
  }
}

export function connectionString() {
  loadEnv();
  const url = process.env.SUPABASE_DB_URL;
  if (!url) {
    throw new Error(
      "SUPABASE_DB_URL is not set. Add it to .env.local (git-ignored) or the CI secrets.",
    );
  }
  return url;
}

/**
 * Supabase terminates TLS at the pooler with a certificate this client does
 * not carry a CA bundle for. Verification is disabled for that reason and
 * that reason only: this is a developer tool talking to a known host over a
 * connection that is still encrypted. No application code path does this.
 */
export function newClient() {
  return new pg.Client({
    connectionString: connectionString(),
    ssl: { rejectUnauthorized: false },
    // Fail fast rather than hanging a script on a dropped connection.
    connectionTimeoutMillis: 30_000,
    query_timeout: 120_000,
    statement_timeout: 120_000,
  });
}

export async function withClient(fn) {
  const client = newClient();
  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.end();
  }
}

// Allow `node scripts/db.mjs "<sql>"` for one-off inspection.
const invokedDirectly = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (invokedDirectly) {
  const sql = process.argv[2];
  if (!sql) {
    process.stderr.write('Usage: node scripts/db.mjs "<sql>"\n');
    process.exit(1);
  }

  withClient(async (client) => {
    const result = await client.query(sql);
    process.stdout.write(`${JSON.stringify(result.rows, null, 2)}\n`);
  }).catch((error) => {
    process.stderr.write(`${error.message}\n`);
    process.exit(1);
  });
}
