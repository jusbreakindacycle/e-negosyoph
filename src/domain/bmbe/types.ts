/**
 * BMBE screening types.
 *
 * Same discipline as src/domain/requirements/types.ts: reference facts and
 * derived state are kept distinct. The eligibility rule here is drawn from
 * strong convergent secondary-source corroboration on the Barangay Micro
 * Business Enterprises Act (RA 9178) -- every primary source (the DOH-
 * adjacent DTI Administrative Order 01 s.2003 IRR, DTI's own guide PDFs)
 * hit the same PDF-extraction wall every LGU source did in M2. The ₱3M
 * asset threshold and the 2-year Certificate of Authority validity are
 * corroborated across 6+ independent sources with matching figures; the
 * exact wording of the land exclusion is not yet primary-verified.
 */

export type BmbeLegalForm = "sole_proprietor" | "corporation" | "partnership" | "cooperative";

/**
 * Mirrors the master specification's own BMBE state list verbatim (section
 * 24). `verified` and `expired_needs_review` can only be reached through an
 * explicit owner action recorded via recordBmbeProgress-shaped input --
 * never as an automatic consequence of screening alone.
 */
export type BmbeEligibilityStatus =
  | "unknown"
  | "potentially_eligible"
  | "not_eligible_based_on_known_facts"
  | "application_in_progress"
  | "verified"
  | "expired_needs_review";

/** The screening inputs the owner has answered so far. Any may be unanswered. */
export interface BmbeScreeningFacts {
  legalForm: BmbeLegalForm | null;
  /** Owner's own estimate, excluding land. Null = not yet answered. */
  estimatedTotalAssetsPhp: number | null;
  isBranchOrSubsidiaryOfLargeEnterprise: "unknown" | "yes" | "no";
}

/** The full persisted record, including the owner's own recorded progress. */
export interface BmbeStatusRecord extends BmbeScreeningFacts {
  eligibilityStatus: BmbeEligibilityStatus;
  certificateNumber: string | null;
  /** ISO date string (yyyy-mm-dd), owner-entered. */
  issuedAt: string | null;
  version: number;
}

export interface BmbeScreeningResult {
  status: BmbeEligibilityStatus;
  /** Plain-language reason. Always present, always names the deciding fact. */
  reason: string;
  /** Which facts are still needed, if status is 'unknown'. */
  missingFacts: string[];
}
