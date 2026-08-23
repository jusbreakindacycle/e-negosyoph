/**
 * BMBE data access.
 *
 * Same discipline as src/features/requirements/api.ts: thin typed wrappers,
 * timeout policy applied, failures converted to DomainError. The rule
 * (never guess a fee, never invent eligibility) lives in
 * src/domain/bmbe; this layer only moves rows.
 */

import { supabase } from "@/lib/supabase/client";
import { toDomainError } from "@/lib/errors";
import { TIMEOUTS, withRetry, withTimeout } from "@/lib/net";
import type {
  BmbeEligibilityStatus,
  BmbeLegalForm,
  BmbeStatusRecord,
} from "@/domain/bmbe/types";
import type { FactAnswerDb } from "@/types/database";

interface BmbeStatusRow {
  legal_form: BmbeLegalForm | null;
  estimated_total_assets_php: number | string | null; // numeric arrives as string over PostgREST
  is_branch_or_subsidiary_of_large_enterprise: FactAnswerDb;
  eligibility_status: BmbeEligibilityStatus;
  certificate_number: string | null;
  issued_at: string | null;
  version: number;
}

function toRecord(row: BmbeStatusRow): BmbeStatusRecord {
  return {
    legalForm: row.legal_form,
    estimatedTotalAssetsPhp:
      row.estimated_total_assets_php === null ? null : Number(row.estimated_total_assets_php),
    isBranchOrSubsidiaryOfLargeEnterprise: row.is_branch_or_subsidiary_of_large_enterprise,
    eligibilityStatus: row.eligibility_status,
    certificateNumber: row.certificate_number,
    issuedAt: row.issued_at,
    version: row.version,
  };
}

export async function loadBmbeStatus(businessId: string): Promise<BmbeStatusRecord | null> {
  return withRetry(
    () =>
      withTimeout(async () => {
        const { data, error } = await supabase
          .from("business_bmbe_status")
          .select(
            "legal_form, estimated_total_assets_php, is_branch_or_subsidiary_of_large_enterprise, eligibility_status, certificate_number, issued_at, version",
          )
          .eq("business_id", businessId)
          .maybeSingle();

        if (error) throw toDomainError(error);
        return data ? toRecord(data as BmbeStatusRow) : null;
      }, TIMEOUTS.read),
    { idempotent: true },
  );
}

/**
 * The authoritative clock for expiry calculations. Master specification
 * section 113: never substitute a device clock for this.
 */
export async function loadServerTime(): Promise<Date> {
  return withRetry(
    () =>
      withTimeout(async () => {
        const { data, error } = await supabase.rpc("current_server_time");
        if (error) throw toDomainError(error);
        return new Date(data as string);
      }, TIMEOUTS.read),
    { idempotent: true },
  );
}

export interface SaveBmbeFactsInput {
  businessId: string;
  expectedVersion: number;
  legalForm: BmbeLegalForm | null;
  estimatedTotalAssetsPhp: number | null;
  isBranchOrSubsidiaryOfLargeEnterprise: FactAnswerDb;
  eligibilityStatus: Extract<
    BmbeEligibilityStatus,
    "unknown" | "potentially_eligible" | "not_eligible_based_on_known_facts"
  >;
}

/**
 * Not wrapped in withRetry: same reasoning as save_business_state -- the
 * expected-version check means a retry after a lost response would fail
 * with stale_state correctly, rather than silently double-applying.
 */
export async function saveBmbeFacts(input: SaveBmbeFactsInput): Promise<BmbeStatusRecord> {
  return withTimeout(async () => {
    const { data, error } = await supabase.rpc("save_bmbe_facts", {
      p_business_id: input.businessId,
      p_expected_version: input.expectedVersion,
      p_legal_form: input.legalForm,
      p_estimated_total_assets_php: input.estimatedTotalAssetsPhp,
      p_is_branch_or_subsidiary_of_large_enterprise: input.isBranchOrSubsidiaryOfLargeEnterprise,
      p_eligibility_status: input.eligibilityStatus,
    });

    if (error) throw toDomainError(error);
    return toRecord(data as BmbeStatusRow);
  }, TIMEOUTS.write);
}

export interface RecordBmbeProgressInput {
  businessId: string;
  expectedVersion: number;
  eligibilityStatus: Extract<BmbeEligibilityStatus, "application_in_progress" | "verified">;
  certificateNumber: string | null;
  issuedAt: string | null;
}

export async function recordBmbeProgress(
  input: RecordBmbeProgressInput,
): Promise<BmbeStatusRecord> {
  return withTimeout(async () => {
    const { data, error } = await supabase.rpc("record_bmbe_progress", {
      p_business_id: input.businessId,
      p_expected_version: input.expectedVersion,
      p_eligibility_status: input.eligibilityStatus,
      p_certificate_number: input.certificateNumber,
      p_issued_at: input.issuedAt,
    });

    if (error) throw toDomainError(error);
    return toRecord(data as BmbeStatusRow);
  }, TIMEOUTS.write);
}
