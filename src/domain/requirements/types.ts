/**
 * Requirement graph types.
 *
 * Same discipline as src/domain/types.ts: these describe REFERENCE DATA plus
 * DERIVED STATE. A requirement's applicability, its dependency ordering, and
 * its lock state are all computed by pure functions in this module from
 * these facts -- never stored as a conclusion, because a conclusion goes
 * stale the moment the underlying facts or rules change.
 */

import type { AuthorizedActor } from "../types";

export type RequirementReviewStatus = "current" | "outdated" | "research_required";

/**
 * Three states, not two. "known_fixed" and "known_by_scope" are both
 * confirmed facts -- the difference is whether the number depends on a
 * choice the owner makes (DTI's territorial scope) -- while
 * "research_required" means the product has not verified this against a
 * primary source. Collapsing the three into "amount or null" would make a
 * verified "it's free" indistinguishable from "we don't know".
 */
export type RequirementFeeStatus = "known_fixed" | "known_by_scope" | "research_required";

export type RequirementProgress = "not_started" | "in_progress" | "completed" | "archived";

export interface Requirement {
  code: string;
  title: string;
  whyMatters: string;

  /** business_categories.code values this applies to, or null for any activity. */
  appliesActivityCategories: string[] | null;
  /** psgc_entries.code (city/municipality level) this applies to, or null for any location. */
  appliesMunicipalityCodes: string[] | null;

  requiredDocuments: string[];
  requiredInformation: string[];

  submittedToAgency: string;
  authorizedActors: AuthorizedActor[];

  feeStatus: RequirementFeeStatus;
  feePhp: number | null;
  feeNotes: string | null;

  validityDays: number | null;

  sourceUrl: string;
  sourceAgency: string;
  effectiveFrom: string | null;
  ruleVersion: string;
  lastReviewed: string;
  reviewStatus: RequirementReviewStatus;
}

/** A directed edge: `requirementCode` cannot be completed until `dependsOnCode` is. */
export interface RequirementDependencyEdge {
  requirementCode: string;
  dependsOnCode: string;
}

/**
 * Phase C.1 (M2 closure follow-up): identifiers and lifecycle dates the
 * owner may optionally record once a requirement is being tracked. Every
 * field is nullable by design -- a requirement may legitimately have no
 * useful reference number, and none of this is ever auto-calculated (see
 * the migration's own reasoning: unlike BMBE's single well-sourced 2-year
 * rule, this catalogue spans many requirements with mostly unverified
 * validity periods).
 */
export interface RequirementEvidence {
  identifierNumber: string | null;
  issuedAt: string | null;
  expirationDate: string | null;
  /** Always 'user_entered' for now -- see the evidence_source CHECK constraint. */
  evidenceSource: "user_entered";
}

export interface RequirementStatusRecord extends RequirementEvidence {
  requirementCode: string;
  status: RequirementProgress;
  completedAt: string | null;
}

export interface RequirementWithStatus extends RequirementEvidence {
  requirement: Requirement;
  status: RequirementProgress;
  /** True when at least one dependency is not yet completed. */
  locked: boolean;
  /** The specific dependency codes still blocking this one, if locked. */
  blockedBy: string[];
  completedAt: string | null;
}

/** Minimal business facts the graph needs. A subset of BusinessFacts. */
export interface RequirementApplicabilityFacts {
  categoryCode: string | null;
  cityMunicipalityCode: string | null;
}
