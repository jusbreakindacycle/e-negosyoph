/**
 * Requirement graph data access.
 *
 * Mirrors src/features/reference/api.ts and src/features/businesses/api.ts:
 * thin typed wrappers, timeout policy applied, failures converted to
 * DomainError. The rules live in src/domain/requirements; this layer only
 * moves rows between the database and that pure layer.
 */

import { supabase } from "@/lib/supabase/client";
import { toDomainError } from "@/lib/errors";
import { TIMEOUTS, withRetry, withTimeout } from "@/lib/net";
import type { AuthorizedActor } from "@/domain/types";
import type {
  Requirement,
  RequirementDependencyEdge,
  RequirementProgress,
  RequirementStatusRecord,
} from "@/domain/requirements/types";

interface RequirementRow {
  code: string;
  title: string;
  why_matters: string;
  applies_activity_categories: string[] | null;
  applies_municipality_codes: string[] | null;
  required_documents: string[];
  required_information: string[];
  submitted_to_agency: string;
  authorized_actors: string[];
  fee_status: Requirement["feeStatus"];
  fee_php: number | string | null; // Postgres numeric arrives as string over PostgREST
  fee_notes: string | null;
  validity_days: number | null;
  source_url: string;
  source_agency: string;
  effective_from: string | null;
  rule_version: string;
  last_reviewed: string;
  review_status: Requirement["reviewStatus"];
}

function toRequirement(row: RequirementRow): Requirement {
  return {
    code: row.code,
    title: row.title,
    whyMatters: row.why_matters,
    appliesActivityCategories: row.applies_activity_categories,
    appliesMunicipalityCodes: row.applies_municipality_codes,
    requiredDocuments: row.required_documents,
    requiredInformation: row.required_information,
    submittedToAgency: row.submitted_to_agency,
    // The database enforces this array is a subset of the known actor
    // values (requirements_authorized_actors_known); the cast documents
    // that invariant lives there, not here.
    authorizedActors: row.authorized_actors as AuthorizedActor[],
    feeStatus: row.fee_status,
    feePhp: row.fee_php === null ? null : Number(row.fee_php),
    feeNotes: row.fee_notes,
    validityDays: row.validity_days,
    sourceUrl: row.source_url,
    sourceAgency: row.source_agency,
    effectiveFrom: row.effective_from,
    ruleVersion: row.rule_version,
    lastReviewed: row.last_reviewed,
    reviewStatus: row.review_status,
  };
}

export async function listRequirements(): Promise<Requirement[]> {
  return withRetry(
    () =>
      withTimeout(async () => {
        const { data, error } = await supabase
          .from("requirements")
          .select(
            "code, title, why_matters, applies_activity_categories, applies_municipality_codes, required_documents, required_information, submitted_to_agency, authorized_actors, fee_status, fee_php, fee_notes, validity_days, source_url, source_agency, effective_from, rule_version, last_reviewed, review_status",
          );

        if (error) throw toDomainError(error);
        return (data ?? []).map(toRequirement);
      }, TIMEOUTS.read),
    { idempotent: true },
  );
}

export async function listRequirementDependencies(): Promise<RequirementDependencyEdge[]> {
  return withRetry(
    () =>
      withTimeout(async () => {
        const { data, error } = await supabase
          .from("requirement_dependencies")
          .select("requirement_code, depends_on_code");

        if (error) throw toDomainError(error);
        return (data ?? []).map((row) => ({
          requirementCode: row.requirement_code,
          dependsOnCode: row.depends_on_code,
        }));
      }, TIMEOUTS.read),
    { idempotent: true },
  );
}

function toStatusRecord(row: {
  requirement_code: string;
  status: RequirementProgress;
  completed_at: string | null;
  identifier_number: string | null;
  issued_date: string | null;
  expiration_date: string | null;
}): RequirementStatusRecord {
  return {
    requirementCode: row.requirement_code,
    status: row.status,
    completedAt: row.completed_at,
    identifierNumber: row.identifier_number,
    issuedAt: row.issued_date,
    expirationDate: row.expiration_date,
    evidenceSource: "user_entered",
  };
}

export async function listRequirementStatuses(
  businessId: string,
): Promise<RequirementStatusRecord[]> {
  return withRetry(
    () =>
      withTimeout(async () => {
        const { data, error } = await supabase
          .from("requirement_status")
          .select("requirement_code, status, completed_at, identifier_number, issued_date, expiration_date")
          .eq("business_id", businessId);

        if (error) throw toDomainError(error);
        return (data ?? []).map(toStatusRecord);
      }, TIMEOUTS.read),
    { idempotent: true },
  );
}

/**
 * Not wrapped in withRetry: a duplicate "mark completed" submission after a
 * lost response is safe to retry ONLY because the RPC upserts — but a retry
 * that happens to land after the owner has since changed the status to
 * something else would stomp that later change. Simplest correct rule:
 * treat it like save_business_state and let the caller decide whether to
 * retry (it should not, by default).
 */
export async function updateRequirementStatus(
  businessId: string,
  requirementCode: string,
  status: RequirementProgress,
  ownerNotes: string | null = null,
): Promise<RequirementStatusRecord> {
  return withTimeout(async () => {
    const { data, error } = await supabase.rpc("update_requirement_status", {
      p_business_id: businessId,
      p_requirement_code: requirementCode,
      p_status: status,
      p_owner_notes: ownerNotes,
    });

    if (error) throw toDomainError(error);
    return toStatusRecord(
      data as {
        requirement_code: string;
        status: RequirementProgress;
        completed_at: string | null;
        identifier_number: string | null;
        issued_date: string | null;
        expiration_date: string | null;
      },
    );
  }, TIMEOUTS.write);
}

/**
 * Records an owner-entered identifier and lifecycle dates for a requirement
 * already being tracked (i.e., a requirement_status row must already exist
 * -- see the migration's own reasoning). Never verified against the issuing
 * agency; evidenceSource stays 'user_entered'.
 */
export async function recordRequirementEvidence(
  businessId: string,
  requirementCode: string,
  identifierNumber: string | null,
  issuedAt: string | null,
  expirationDate: string | null,
): Promise<RequirementStatusRecord> {
  return withTimeout(async () => {
    const { data, error } = await supabase.rpc("record_requirement_evidence", {
      p_business_id: businessId,
      p_requirement_code: requirementCode,
      p_identifier_number: identifierNumber,
      p_issued_date: issuedAt,
      p_expiration_date: expirationDate,
    });

    if (error) throw toDomainError(error);
    return toStatusRecord(
      data as {
        requirement_code: string;
        status: RequirementProgress;
        completed_at: string | null;
        identifier_number: string | null;
        issued_date: string | null;
        expiration_date: string | null;
      },
    );
  }, TIMEOUTS.write);
}
