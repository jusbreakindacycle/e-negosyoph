/**
 * Address normalisation and PSGC resolution.
 *
 * Pure. Candidate PSGC entries are passed in, so this module has no database
 * dependency and can be exhaustively tested against fixtures.
 *
 * ---------------------------------------------------------------------------
 * THE RULE THIS MODULE EXISTS TO ENFORCE
 * ---------------------------------------------------------------------------
 *     Never guess a barangay.
 *
 * "San Isidro" is the name of dozens of barangays and several municipalities.
 * Picking one because it sorted first would put a business in the wrong LGU,
 * and every permit requirement downstream would be wrong with it -- while
 * looking perfectly confident on screen.
 *
 * So this resolver is deliberately conservative:
 *
 *   * it resolves down to city/municipality and stops;
 *   * a name matching more than one place returns AMBIGUOUS with the list,
 *     never a pick;
 *   * a barangay is captured as the owner's own text and reported unresolved;
 *   * a province or region in the text is used to disambiguate a city, never
 *     to stand in for one.
 */

import type { LocationResolutionStatus } from "../types";

export const RESOLVER_VERSION = "address-resolver@1.0.0";

export interface PsgcEntry {
  code: string;
  level: "region" | "province" | "city" | "municipality" | "sub_municipality" | "barangay";
  name: string;
  parentCode: string | null;
}

export interface ResolvedPlace {
  code: string;
  name: string;
  level: PsgcEntry["level"];
  /** Human-readable parent chain, e.g. "Bulacan, Central Luzon". */
  context: string;
  parentCode: string | null;
}

export interface LocationResolution {
  status: LocationResolutionStatus;
  normalizedAddress: string;
  /** Set only when status is "resolved". */
  cityMunicipality: ResolvedPlace | null;
  provinceCode: string | null;
  regionCode: string | null;
  /** Populated when status is "ambiguous"; the owner chooses. */
  candidates: ResolvedPlace[];
  /** The barangay as the owner wrote it. Never turned into a code here. */
  barangayText: string | null;
  barangayStatus: LocationResolutionStatus;
  confidence: number | null;
  resolverVersion: string;
  /** Why the resolver stopped where it did. Shown to the owner. */
  explanation: string;
}

// ---------------------------------------------------------------------------
// Normalisation
// ---------------------------------------------------------------------------

/**
 * Common Philippine address noise that never helps identify an LGU.
 *
 * Exported because the data layer needs the same list when deciding which
 * words are worth querying the reference table for. Two copies of this list
 * would drift, and the drift would show up as an address that resolves in
 * one code path and not the other.
 */
export const ADDRESS_NOISE_WORDS: ReadonlySet<string> = new Set([
  "brgy", "barangay", "bgy", "purok", "sitio", "zone", "phase", "blk", "block",
  "lot", "unit", "rm", "room", "flr", "floor", "st", "street", "ave", "avenue",
  "rd", "road", "subd", "subdivision", "village", "compound", "cmpd", "bldg",
  "building", "no", "num", "philippines", "ph",
  // Only meaningful for the candidate-word filter: these appear inside real
  // place names ("City of San Fernando", "Sto. Tomas") but are far too common
  // to be worth a lookup on their own.
  "city", "municipality", "of", "del", "de", "sta", "sto",
]);

export function normalizeAddress(raw: string): string {
  return raw
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9,]+/g, " ")
    .replace(/\s*,\s*/g, ", ")
    .replace(/\s+/g, " ")
    .trim();
}

function canonicalPlaceName(name: string): string {
  return normalizeAddress(name)
    .replace(/,/g, " ")
    // "City of Manila" and "Manila City" are the same place written two ways.
    .replace(/^city of /, "")
    .replace(/ city$/, "")
    .replace(/^municipality of /, "")
    .replace(/\s*\(capital\)\s*/, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Pulls the barangay out of the address as written. Returns null rather than
 * a guess when the address never names one -- an absent barangay is a fact
 * the owner can supply later, whereas a wrong one is silently corrupt data.
 */
export function extractBarangayText(raw: string): string | null {
  const match = /\b(?:brgy|bgy|barangay)\.?\s+([a-zA-Z0-9ñÑ.\- ]{1,60})/i.exec(raw);
  if (!match?.[1]) return null;

  const value = match[1].split(",")[0]?.trim().replace(/\s+/g, " ") ?? "";
  return value.length >= 1 ? value : null;
}

// ---------------------------------------------------------------------------
// Resolution
// ---------------------------------------------------------------------------

export interface ResolveOptions {
  /**
   * All PSGC entries that could plausibly match. In practice the data layer
   * pre-filters by name so this is a handful of rows, not the whole dataset.
   */
  entries: readonly PsgcEntry[];
  /** Used to render the parent chain. Keyed by code. */
  namesByCode?: ReadonlyMap<string, string>;
  /** False when no PSGC dataset is loaded at all. */
  referenceAvailable?: boolean;
}

export function resolveAddress(raw: string, options: ResolveOptions): LocationResolution {
  const normalizedAddress = normalizeAddress(raw);
  const barangayText = extractBarangayText(raw);

  const base = {
    normalizedAddress,
    barangayText,
    // Barangay level is not in the loaded dataset, and the product will not
    // guess one. This is a permanent, honest answer until a verified PSA
    // barangay source is ingested -- not a transient failure.
    barangayStatus: "reference_unavailable" as LocationResolutionStatus,
    resolverVersion: RESOLVER_VERSION,
    candidates: [] as ResolvedPlace[],
    cityMunicipality: null as ResolvedPlace | null,
    provinceCode: null as string | null,
    regionCode: null as string | null,
    confidence: null as number | null,
  };

  if (options.referenceAvailable === false) {
    return {
      ...base,
      status: "reference_unavailable",
      explanation:
        "No geographic reference data is loaded, so this address cannot be matched to an official location yet.",
    };
  }

  const haystack = ` ${normalizeAddress(raw).replace(/,/g, " ")} `;
  const names = options.namesByCode ?? new Map<string, string>();

  const contextFor = (entry: PsgcEntry): string => {
    const chain: string[] = [];
    let parent = entry.parentCode;
    let guard = 0;
    while (parent && guard < 5) {
      const name = names.get(parent);
      if (!name) break;
      chain.push(name);
      parent = null; // one level is enough for a disambiguating label
      guard += 1;
    }
    return chain.join(", ");
  };

  const toPlace = (entry: PsgcEntry): ResolvedPlace => ({
    code: entry.code,
    name: entry.name,
    level: entry.level,
    context: contextFor(entry),
    parentCode: entry.parentCode,
  });

  // --- provinces and regions mentioned in the text ------------------------
  // Collected first, because they are what disambiguates a repeated city name.
  const matchedProvinces = options.entries.filter(
    (e) => e.level === "province" && haystack.includes(` ${canonicalPlaceName(e.name)} `),
  );
  const matchedRegions = options.entries.filter(
    (e) => e.level === "region" && haystack.includes(` ${canonicalPlaceName(e.name)} `),
  );

  // --- city / municipality ------------------------------------------------
  const cityLevels = new Set(["city", "municipality", "sub_municipality"]);
  let matchedCities = options.entries.filter((e) => {
    if (!cityLevels.has(e.level)) return false;
    const canonical = canonicalPlaceName(e.name);
    return canonical.length >= 3 && haystack.includes(` ${canonical} `);
  });

  if (matchedCities.length === 0) {
    return {
      ...base,
      provinceCode: matchedProvinces[0]?.code ?? null,
      regionCode: matchedRegions[0]?.code ?? null,
      status: "unresolved",
      explanation:
        "No city or municipality in the official list matched this address. Please pick it from the list instead.",
    };
  }

  // A longer name is a more specific match: "San Jose del Monte" beats
  // "San Jose" when the address contains the full name.
  const longest = Math.max(...matchedCities.map((c) => canonicalPlaceName(c.name).length));
  matchedCities = matchedCities.filter((c) => canonicalPlaceName(c.name).length === longest);

  // Narrow a repeated name using a province or region the owner also wrote.
  if (matchedCities.length > 1 && matchedProvinces.length > 0) {
    const provinceCodes = new Set(matchedProvinces.map((p) => p.code));
    const narrowed = matchedCities.filter((c) => c.parentCode && provinceCodes.has(c.parentCode));
    if (narrowed.length > 0) matchedCities = narrowed;
  }

  if (matchedCities.length > 1 && matchedRegions.length > 0) {
    const regionCodes = new Set(matchedRegions.map((r) => r.code));
    const narrowed = matchedCities.filter((c) => c.parentCode && regionCodes.has(c.parentCode));
    if (narrowed.length > 0) matchedCities = narrowed;
  }

  if (matchedCities.length > 1) {
    return {
      ...base,
      candidates: matchedCities.map(toPlace),
      provinceCode: matchedProvinces[0]?.code ?? null,
      regionCode: matchedRegions[0]?.code ?? null,
      status: "ambiguous",
      explanation: `"${matchedCities[0]?.name}" exists in more than one place. Please choose which one is correct.`,
    };
  }

  const city = matchedCities[0];
  if (!city) {
    // Unreachable given the length check above, but the type must be closed
    // without a non-null assertion.
    return { ...base, status: "unresolved", explanation: "No match." };
  }

  // The parent of a highly urbanised city is a region, not a province, so
  // the chain is read from the entry rather than assumed.
  const parentIsProvince = options.entries.some(
    (e) => e.code === city.parentCode && e.level === "province",
  );

  return {
    ...base,
    status: "resolved",
    cityMunicipality: toPlace(city),
    provinceCode: parentIsProvince ? city.parentCode : (matchedProvinces[0]?.code ?? null),
    regionCode: parentIsProvince
      ? (matchedRegions[0]?.code ?? null)
      : (city.parentCode ?? matchedRegions[0]?.code ?? null),
    // Deliberately not 1.0. The match is on a name in a partial, unverified
    // dataset, and the owner still has to confirm it.
    confidence: 0.8,
    explanation: barangayText
      ? `Matched ${city.name}. The barangay you wrote ("${barangayText}") is kept as you typed it -- official barangay data is not loaded yet, so it has not been matched to a code.`
      : `Matched ${city.name}. No barangay was found in the address; you can add it later.`,
  };
}
