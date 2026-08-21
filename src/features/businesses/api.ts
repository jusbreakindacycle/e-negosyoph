/**
 * Business data access.
 *
 * Every function here is a thin, typed wrapper over one Supabase call. The
 * rules live in src/domain; the writes live in the database. This layer only
 * moves data between them, applies the timeout policy, and converts failures
 * into DomainError.
 */

import { supabase } from "@/lib/supabase/client";
import { toDomainError, DomainError } from "@/lib/errors";
import { TIMEOUTS, withRetry, withTimeout, newIdempotencyKey } from "@/lib/net";
import type {
  BusinessActivityRow,
  BusinessClassificationRow,
  BusinessLocationRow,
  BusinessRow,
  BusinessStateRow,
  ClassificationSourceDb,
  FactAnswerDb,
  BusinessLifecycleDb,
  LocationResolutionStatusDb,
  RegistrationStatusDb,
} from "@/types/database";
import type { BusinessFacts } from "@/domain/types";

/**
 * The one query that hydrates the whole home screen.
 *
 * PostgREST resource embedding pulls the four 1:1 fact tables in the same
 * round trip. Doing this as five separate selects would be the exact N+1
 * pattern section 50 prohibits, and on a 3G connection it is the difference
 * between one 300ms wait and five of them.
 *
 * RLS still applies to every embedded table independently, so a caller who
 * is not a member gets no rows rather than a partially filtered object.
 */
const FACTS_SELECT = `
  id,
  name,
  business_activity ( description, detected_language ),
  business_classification (
    category_code, category_source, category_confirmed_at,
    psic_status, psic_code, psic_confirmed_at
  ),
  business_location (
    raw_input, region_code, province_code, city_municipality_code,
    barangay_code, barangay_text, resolution_status,
    barangay_resolution_status, confirmed_at
  ),
  business_state (
    lifecycle, registration, has_dti_or_sec_registration, has_mayors_permit,
    has_bir_registration, has_employees, version, onboarding_completed_at
  )
`;

/**
 * PostgREST returns an embedded 1:1 relation as either an object or a
 * single-element array depending on how it infers cardinality. Normalising
 * here keeps that quirk out of the domain layer.
 */
function firstOrNull<T>(value: T | T[] | null | undefined): T | null {
  if (value == null) return null;
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

/**
 * The embedded shape is asserted rather than inferred. src/types/database.ts
 * is hand-written and carries no Relationships metadata, which is what
 * supabase-js uses to type embeds. The assertion is contained to this one
 * function, and the shape is pinned by tests/domain fixtures.
 */
interface RawFactsRow {
  id: string;
  name: string;
  business_activity: Pick<BusinessActivityRow, "description" | "detected_language">[] | null;
  business_classification:
    | Pick<
        BusinessClassificationRow,
        | "category_code"
        | "category_source"
        | "category_confirmed_at"
        | "psic_status"
        | "psic_code"
        | "psic_confirmed_at"
      >[]
    | null;
  business_location:
    | Pick<
        BusinessLocationRow,
        | "raw_input"
        | "region_code"
        | "province_code"
        | "city_municipality_code"
        | "barangay_code"
        | "barangay_text"
        | "resolution_status"
        | "barangay_resolution_status"
        | "confirmed_at"
      >[]
    | null;
  business_state:
    | Pick<
        BusinessStateRow,
        | "lifecycle"
        | "registration"
        | "has_dti_or_sec_registration"
        | "has_mayors_permit"
        | "has_bir_registration"
        | "has_employees"
        | "version"
        | "onboarding_completed_at"
      >[]
    | null;
}

export async function listBusinesses(): Promise<BusinessRow[]> {
  return withRetry(
    () =>
      withTimeout(async () => {
        const { data, error } = await supabase
          .from("businesses")
          .select("id, name, created_by, is_active, created_at, updated_at")
          .eq("is_active", true)
          .order("created_at", { ascending: true });

        if (error) throw toDomainError(error);
        return data ?? [];
      }, TIMEOUTS.read),
    { idempotent: true },
  );
}

export async function loadBusinessFacts(businessId: string): Promise<BusinessFacts | null> {
  return withRetry(
    () =>
      withTimeout(async () => {
        const { data, error } = await supabase
          .from("businesses")
          .select(FACTS_SELECT)
          .eq("id", businessId)
          .maybeSingle();

        if (error) throw toDomainError(error);
        if (!data) return null;

        const row = data as unknown as RawFactsRow;

        const activity = firstOrNull(row.business_activity);
        const classification = firstOrNull(row.business_classification);
        const location = firstOrNull(row.business_location);
        const state = firstOrNull(row.business_state);

        if (!state) {
          // create_business always inserts a state row in the same
          // transaction, so this is unreachable through the product's own
          // write path. If it ever happens, the data is wrong in a way the
          // UI must not paper over with defaults.
          throw new DomainError(
            "unknown",
            "This business is missing its state record. Please contact support.",
            false,
          );
        }

        return {
          businessId: row.id,
          name: row.name,
          activity: activity
            ? {
                description: activity.description,
                detectedLanguage: activity.detected_language,
              }
            : null,
          classification: classification
            ? {
                categoryCode: classification.category_code,
                categorySource: classification.category_source,
                categoryConfirmedAt: classification.category_confirmed_at,
                psicStatus: classification.psic_status,
                psicCode: classification.psic_code,
                psicConfirmedAt: classification.psic_confirmed_at,
              }
            : null,
          location: location
            ? {
                rawInput: location.raw_input,
                regionCode: location.region_code,
                provinceCode: location.province_code,
                cityMunicipalityCode: location.city_municipality_code,
                barangayCode: location.barangay_code,
                barangayText: location.barangay_text,
                resolutionStatus: location.resolution_status,
                barangayResolutionStatus: location.barangay_resolution_status,
                confirmedAt: location.confirmed_at,
              }
            : null,
          state: {
            lifecycle: state.lifecycle,
            registration: state.registration,
            hasDtiOrSecRegistration: state.has_dti_or_sec_registration,
            hasMayorsPermit: state.has_mayors_permit,
            hasBirRegistration: state.has_bir_registration,
            hasEmployees: state.has_employees,
            version: state.version,
            onboardingCompletedAt: state.onboarding_completed_at,
          },
        } satisfies BusinessFacts;
      }, TIMEOUTS.read),
    { idempotent: true },
  );
}

// ---------------------------------------------------------------------------
// Commands
// ---------------------------------------------------------------------------

/**
 * Creating a business is retryable ONLY because of the idempotency key.
 *
 * The key is generated once by the caller and reused across every retry of
 * that attempt, so a lost response cannot produce a second business. Without
 * it this call would be `idempotent: false` and a timeout would leave the
 * owner unsure whether to tap again.
 */
export async function createBusiness(
  name: string,
  idempotencyKey: string = newIdempotencyKey(),
): Promise<BusinessRow> {
  return withRetry(
    () =>
      withTimeout(async () => {
        const { data, error } = await supabase.rpc("create_business", {
          p_name: name,
          p_idempotency_key: idempotencyKey,
        });

        if (error) throw toDomainError(error);
        return data as BusinessRow;
      }, TIMEOUTS.write),
    { idempotent: true },
  );
}

export async function saveActivity(
  businessId: string,
  description: string,
  detectedLanguage: string,
): Promise<BusinessActivityRow> {
  return withTimeout(async () => {
    const { data, error } = await supabase.rpc("save_business_activity", {
      p_business_id: businessId,
      p_description: description,
      p_detected_language: detectedLanguage,
    });

    if (error) throw toDomainError(error);
    return data as BusinessActivityRow;
  }, TIMEOUTS.write);
}

export async function confirmCategory(
  businessId: string,
  categoryCode: string,
  source: ClassificationSourceDb,
  confidence: number | null,
  classifierVersion: string | null,
): Promise<BusinessClassificationRow> {
  return withTimeout(async () => {
    const { data, error } = await supabase.rpc("confirm_business_category", {
      p_business_id: businessId,
      p_category_code: categoryCode,
      p_source: source,
      p_confidence: confidence,
      p_classifier_version: classifierVersion,
    });

    if (error) throw toDomainError(error);
    return data as BusinessClassificationRow;
  }, TIMEOUTS.write);
}

export interface SaveLocationInput {
  businessId: string;
  rawInput: string;
  normalizedAddress: string | null;
  regionCode: string | null;
  provinceCode: string | null;
  cityMunicipalityCode: string | null;
  barangayText: string | null;
  resolutionStatus: LocationResolutionStatusDb;
  resolutionSource: string | null;
  confidence: number | null;
  confirm: boolean;
}

export async function saveLocation(input: SaveLocationInput): Promise<BusinessLocationRow> {
  return withTimeout(async () => {
    const { data, error } = await supabase.rpc("save_business_location", {
      p_business_id: input.businessId,
      p_raw_input: input.rawInput,
      p_normalized_address: input.normalizedAddress,
      p_region_code: input.regionCode,
      p_province_code: input.provinceCode,
      p_city_municipality_code: input.cityMunicipalityCode,
      p_barangay_text: input.barangayText,
      p_resolution_status: input.resolutionStatus,
      p_resolution_source: input.resolutionSource,
      p_confidence: input.confidence,
      p_confirm: input.confirm,
    });

    if (error) throw toDomainError(error);
    return data as BusinessLocationRow;
  }, TIMEOUTS.write);
}

export interface SaveStateInput {
  businessId: string;
  expectedVersion: number;
  lifecycle?: BusinessLifecycleDb | null;
  registration?: RegistrationStatusDb | null;
  hasDtiOrSecRegistration?: FactAnswerDb | null;
  hasMayorsPermit?: FactAnswerDb | null;
  hasBirRegistration?: FactAnswerDb | null;
  hasEmployees?: FactAnswerDb | null;
  completeOnboarding?: boolean;
}

/**
 * Not retryable. The expected-version check means a retry after a lost
 * response would fail with stale_state — correctly, since the first attempt
 * may well have committed. The UI reloads and asks the owner to confirm
 * rather than guessing.
 */
export async function saveState(input: SaveStateInput): Promise<BusinessStateRow> {
  return withTimeout(async () => {
    const { data, error } = await supabase.rpc("save_business_state", {
      p_business_id: input.businessId,
      p_expected_version: input.expectedVersion,
      p_lifecycle: input.lifecycle ?? null,
      p_registration: input.registration ?? null,
      p_has_dti_or_sec_registration: input.hasDtiOrSecRegistration ?? null,
      p_has_mayors_permit: input.hasMayorsPermit ?? null,
      p_has_bir_registration: input.hasBirRegistration ?? null,
      p_has_employees: input.hasEmployees ?? null,
      p_complete_onboarding: input.completeOnboarding ?? false,
    });

    if (error) throw toDomainError(error);
    return data as BusinessStateRow;
  }, TIMEOUTS.write);
}
