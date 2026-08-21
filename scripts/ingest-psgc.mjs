/**
 * PSGC reference-data ingestion.
 *
 * Emits a migration that loads one `reference_datasets` row plus its
 * `psgc_entries`, with provenance recorded honestly on the dataset row.
 *
 *   node scripts/ingest-psgc.mjs
 *
 * ---------------------------------------------------------------------------
 * SOURCE AND ITS LIMITS -- read before trusting the output
 * ---------------------------------------------------------------------------
 * The authoritative publisher is the Philippine Statistics Authority. Its own
 * distribution channels are, as of 2026-08-21:
 *
 *   * a spreadsheet under psa.gov.ph, which returns HTTP 403 to non-browser
 *     clients, so it cannot be fetched by this script;
 *   * an API at classification.psa.gov.ph requiring a token obtained through
 *     an access-request form, which has not been provisioned.
 *
 * This script therefore reads a widely used community mirror. That mirror is
 * derived from PSA data but is NOT the authority, so the dataset row it
 * produces is written with verification = 'unverified' and a known_gaps note
 * naming the substitution. The application surfaces that status to the owner
 * rather than hiding it.
 *
 * Barangay level is deliberately NOT ingested. Roughly 42,000 unverified
 * barangay rows would let the resolver present a barangay match the product
 * cannot stand behind, and the master specification is explicit: never guess
 * a barangay. Barangay arrives when a verified PSA source does.
 *
 * Replacing the source later is a matter of pointing SOURCE at the official
 * file and raising `verification`; no application code changes.
 */

import { writeFileSync, mkdirSync, readdirSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const MIGRATIONS_DIR = resolve(ROOT, "supabase/migrations");

/**
 * A generated migration must sort AFTER the schema it depends on. Wall-clock
 * UTC is not sufficient: a local date can be a day ahead of UTC, which once
 * produced a seed that sorted before the table it inserts into. So the stamp
 * is derived from the existing migrations, not from the clock alone.
 */
function nextMigrationStamp(prefix) {
  const now = new Date().toISOString().replace(/[-:T]/g, "").slice(0, 14);

  let highest = "0";
  for (const name of readdirSync(MIGRATIONS_DIR)) {
    const match = /^(\d{14})_/.exec(name);
    if (match && match[1] > highest && !name.endsWith(`_${prefix}.sql`)) {
      highest = match[1];
    }
  }

  return now > highest ? now : String(BigInt(highest) + 1n);
}

const SOURCE = {
  base: "https://psgc.gitlab.io/api",
  authority: "Philippine Statistics Authority",
  mirror: "psgc.gitlab.io (community mirror, not the authority)",
  license: "PSA data, CC BY 4.0",
};

const TIMEOUT_MS = 30_000;

/** Bounded fetch with two retries and jittered backoff. */
async function getJson(path, attempt = 0) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`${SOURCE.base}/${path}`, { signal: controller.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${path}`);
    return await res.json();
  } catch (error) {
    if (attempt >= 2) throw error;
    const delay = 500 * 2 ** attempt + Math.random() * 250;
    await new Promise((r) => setTimeout(r, delay));
    return getJson(path, attempt + 1);
  } finally {
    clearTimeout(timer);
  }
}

const sql = (value) =>
  value === null || value === undefined ? "null" : `'${String(value).replace(/'/g, "''")}'`;

/**
 * The mirror exposes both a 9-digit `code` and a `psgc10DigitCode`. The
 * 10-digit form is the current PSA format, so it is what gets stored -- but
 * parent references in the source use the 9-digit form, so both are indexed
 * and parents are translated on the way out.
 */
function tenDigit(entry) {
  return entry.psgc10DigitCode ?? entry.code;
}

async function main() {
  process.stdout.write("Fetching PSGC reference data...\n");

  const [regions, provinces, citiesMunicipalities] = await Promise.all([
    getJson("regions.json"),
    getJson("provinces.json"),
    getJson("cities-municipalities.json"),
  ]);

  // 9-digit -> 10-digit, so a child's parent reference can be rewritten.
  const byNineDigit = new Map();
  for (const entry of [...regions, ...provinces, ...citiesMunicipalities]) {
    byNineDigit.set(entry.code, tenDigit(entry));
  }
  const parentOf = (nineDigitCode) =>
    nineDigitCode ? (byNineDigit.get(nineDigitCode) ?? null) : null;

  const rows = [];

  for (const region of regions) {
    rows.push({ code: tenDigit(region), level: "region", name: region.name, parent: null });
  }

  for (const province of provinces) {
    rows.push({
      code: tenDigit(province),
      level: "province",
      name: province.name,
      parent: parentOf(province.regionCode),
    });
  }

  let orphans = 0;
  for (const entry of citiesMunicipalities) {
    // A highly urbanised city has no province; its parent is the region.
    const parent = parentOf(entry.provinceCode) ?? parentOf(entry.regionCode);
    if (!parent) orphans += 1;

    rows.push({
      code: tenDigit(entry),
      level: entry.isCity ? "city" : "municipality",
      name: entry.name,
      parent,
    });
  }

  // A duplicate code would break the primary key. Fail loudly rather than
  // emitting a migration that cannot apply.
  const seen = new Set();
  for (const row of rows) {
    if (seen.has(row.code)) throw new Error(`Duplicate PSGC code in source: ${row.code}`);
    seen.add(row.code);
    if (!/^[0-9]{9,10}$/.test(row.code)) {
      throw new Error(`Malformed PSGC code in source: ${row.code}`);
    }
  }

  const counts = rows.reduce((acc, r) => ({ ...acc, [r.level]: (acc[r.level] ?? 0) + 1 }), {});
  const retrievedAt = new Date().toISOString();
  const revision = `mirror-${retrievedAt.slice(0, 10)}`;

  const knownGaps = [
    "Barangay level is not loaded: no verified PSA source was reachable, and the",
    "product must not guess a barangay. Address resolution therefore stops at the",
    "city/municipality level and reports barangay as unresolved.",
    "",
    `Retrieved from ${SOURCE.mirror} because psa.gov.ph returns HTTP 403 to`,
    "non-browser clients and the PSA classifications API requires an access token",
    "that has not been provisioned. Content is PSA-derived but unverified against",
    "the PSA publication. Re-run scripts/ingest-psgc.mjs against the official file",
    "and raise verification to 'verified' once that token or file is available.",
  ].join("\n");

  const stamp = nextMigrationStamp("seed_psgc_dataset");
  const outPath = resolve(MIGRATIONS_DIR, `${stamp}_seed_psgc_dataset.sql`);

  const lines = [
    "-- GENERATED by scripts/ingest-psgc.mjs -- do not edit by hand.",
    `-- Retrieved: ${retrievedAt}`,
    `-- Source:    ${SOURCE.mirror}`,
    `-- Counts:    ${JSON.stringify(counts)}`,
    "--",
    "-- This dataset is marked coverage='partial', verification='unverified'.",
    "-- Those values are load-bearing: src/domain/location reads them and refuses",
    "-- to present an unverified match as a confirmed geographic fact.",
    "",
    "insert into public.reference_datasets (",
    "  key, revision, title, authority, source_url, license,",
    "  retrieved_at, coverage, verification, known_gaps, is_active",
    ") values (",
    `  'psgc', ${sql(revision)},`,
    "  'Philippine Standard Geographic Code',",
    `  ${sql(SOURCE.authority)},`,
    `  ${sql(SOURCE.base)},`,
    `  ${sql(SOURCE.license)},`,
    `  ${sql(retrievedAt)}::timestamptz,`,
    "  'partial', 'unverified',",
    `  ${sql(knownGaps)},`,
    "  true",
    ");",
    "",
    "insert into public.psgc_entries (dataset_id, code, level, name, parent_code)",
    "select d.id, v.code, v.level::public.psgc_level, v.name, v.parent_code",
    "from public.reference_datasets d",
    "cross join (values",
  ];

  const values = rows.map(
    (r, i) =>
      `  (${sql(r.code)}, ${sql(r.level)}, ${sql(r.name)}, ${sql(r.parent)})${
        i === rows.length - 1 ? "" : ","
      }`,
  );

  lines.push(
    ...values,
    ") as v(code, level, name, parent_code)",
    `where d.key = 'psgc' and d.revision = ${sql(revision)};`,
    "",
  );

  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, lines.join("\n"), "utf8");

  process.stdout.write(
    `Wrote ${rows.length} PSGC entries to ${outPath}\n` +
      `  ${JSON.stringify(counts)}\n` +
      (orphans ? `  WARNING: ${orphans} entries had no resolvable parent\n` : ""),
  );
}

main().catch((error) => {
  process.stderr.write(`PSGC ingestion failed: ${error.message}\n`);
  process.exitCode = 1;
});
