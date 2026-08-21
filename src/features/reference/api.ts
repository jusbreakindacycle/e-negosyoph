/**
 * Reference-data access: business categories, PSGC lookups, dataset provenance.
 */

import { supabase } from "@/lib/supabase/client";
import { toDomainError } from "@/lib/errors";
import { TIMEOUTS, withRetry, withTimeout } from "@/lib/net";
import type { BusinessCategoryRow, ReferenceDatasetRow } from "@/types/database";
import type { ReferenceDataset } from "@/domain/types";
import type { PsgcEntry } from "@/domain/location/resolver";
import { ADDRESS_NOISE_WORDS, normalizeAddress } from "@/domain/location/resolver";

export async function listCategories(): Promise<BusinessCategoryRow[]> {
  return withRetry(
    () =>
      withTimeout(async () => {
        const { data, error } = await supabase
          .from("business_categories")
          .select("code, label_en, label_fil, description_en, psic_section_hint, sort_order, is_active")
          .eq("is_active", true)
          .order("sort_order", { ascending: true });

        if (error) throw toDomainError(error);
        return data ?? [];
      }, TIMEOUTS.read),
    { idempotent: true },
  );
}

export async function getActiveDataset(key: string): Promise<ReferenceDataset | null> {
  return withRetry(
    () =>
      withTimeout(async () => {
        const { data, error } = await supabase
          .from("reference_datasets")
          .select(
            "id, key, revision, title, authority, source_url, license, effective_from, retrieved_at, coverage, verification, known_gaps, is_active, created_at",
          )
          .eq("key", key)
          .eq("is_active", true)
          .maybeSingle();

        if (error) throw toDomainError(error);
        if (!data) return null;

        const row = data as ReferenceDatasetRow;
        return {
          id: row.id,
          key: row.key,
          revision: row.revision,
          title: row.title,
          authority: row.authority,
          sourceUrl: row.source_url,
          coverage: row.coverage,
          verification: row.verification,
          knownGaps: row.known_gaps,
        } satisfies ReferenceDataset;
      }, TIMEOUTS.read),
    { idempotent: true },
  );
}

/**
 * Candidate PSGC entries for an address, fetched server-side rather than by
 * downloading the dataset.
 *
 * The naive approach — pull all 1,732 cities, provinces, and regions into
 * memory and filter locally — is roughly 150KB per session on a connection
 * that charges by the megabyte, and section 106 warns specifically against
 * loading whole reference datasets into screens.
 *
 * So the address is broken into candidate words client-side and only rows
 * whose name starts with one of them are requested. `ilike 'word%'` is
 * anchored, so it uses the (dataset_id, level, lower(name)) index rather
 * than scanning.
 */
export async function findPsgcCandidates(
  datasetId: string,
  rawAddress: string,
): Promise<PsgcEntry[]> {
  const words = extractCandidateWords(rawAddress);
  if (words.length === 0) return [];

  return withRetry(
    () =>
      withTimeout(async () => {
        const pattern = words.map((w) => `name.ilike.${w}%`).join(",");

        const { data, error } = await supabase
          .from("psgc_entries")
          .select("code, level, name, parent_code")
          .eq("dataset_id", datasetId)
          .or(pattern)
          // A hard ceiling. An address of common words like "San" would
          // otherwise pull hundreds of rows onto a low-memory device.
          .limit(200);

        if (error) throw toDomainError(error);

        return (data ?? []).map((row) => ({
          code: row.code,
          level: row.level,
          name: row.name,
          parentCode: row.parent_code,
        }));
      }, TIMEOUTS.read),
    { idempotent: true },
  );
}

/**
 * Names for a set of codes, used to render "Bulacan, Central Luzon" under an
 * ambiguous match. One batched query, never one per candidate.
 */
export async function lookupPsgcNames(
  datasetId: string,
  codes: readonly string[],
): Promise<Map<string, string>> {
  const unique = [...new Set(codes.filter(Boolean))];
  if (unique.length === 0) return new Map();

  return withRetry(
    () =>
      withTimeout(async () => {
        const { data, error } = await supabase
          .from("psgc_entries")
          .select("code, name")
          .eq("dataset_id", datasetId)
          .in("code", unique);

        if (error) throw toDomainError(error);
        return new Map((data ?? []).map((row) => [row.code, row.name]));
      }, TIMEOUTS.read),
    { idempotent: true },
  );
}

/**
 * Words worth asking the database about.
 *
 * Address noise ("brgy", "street", "purok") and very short fragments are
 * dropped, because they match nothing useful and each one widens the OR
 * clause. Multi-word place names are handled by also emitting adjacent
 * pairs, so "San Jose" is looked up as a phrase and not only as "san".
 */
export function extractCandidateWords(rawAddress: string): string[] {
  const normalized = normalizeAddress(rawAddress).replace(/,/g, " ");

  const words = normalized
    .split(/\s+/)
    .map((w) => w.trim())
    .filter((w) => w.length >= 3 && !ADDRESS_NOISE_WORDS.has(w) && !/^\d+$/.test(w));

  const phrases: string[] = [];
  for (let i = 0; i < words.length - 1; i += 1) {
    phrases.push(`${words[i]} ${words[i + 1]}`);
  }

  // Phrases first: a longer, more selective pattern is the one most likely
  // to produce the single correct match.
  return [...new Set([...phrases, ...words])].slice(0, 12);
}
