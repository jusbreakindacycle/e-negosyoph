/**
 * BMBE screening types.
 *
 * Same discipline as src/domain/requirements/types.ts: reference facts and
 * derived state are kept distinct. The eligibility rule implements the
 * Barangay Micro Business Enterprises Act (RA 9178) as its Implementing
 * Rules and Regulations define it in DTI Administrative Order No. 01,
 * s. 2003. The ₱3M asset threshold (Section 4(a)) and the 2-year
 * Certificate of Authority validity (Section 6(d)) are VERIFIED against
 * this primary source. Registration authority itself is routed through
 * Negosyo Centers per DTI Department Administrative Order No. 16-01,
 * s. 2016, which supersedes AO 01 s.2003's Section 5 ("Place of
 * Registration") -- the original City/Municipal Treasurer's Office is no
 * longer the point of registration.
 *
 * Left RESEARCH_REQUIRED: AO 01 s.2003 Section 7 authorized LGUs to charge
 * a registration-processing fee of up to ₱1,000. Likely moot now that
 * registration routes through Negosyo Centers rather than an LGU
 * Treasurer's Office, but that has not been independently confirmed --
 * this app does not model or assert a BMBE registration fee.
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
