/**
 * BMBE eligibility screening and lifecycle derivation.
 *
 * Pure. Facts in, a status and an honest reason out. Nothing here calls a
 * model or a network -- the ₱3M/2-year figures are the deterministic rule
 * this product's AI explanation layer sits on top of, per the master
 * specification's AI boundary (section 31): rules and evidence determine,
 * AI only explains.
 *
 * ---------------------------------------------------------------------------
 * WHAT THIS FUNCTION WILL NEVER DO
 * ---------------------------------------------------------------------------
 * Return 'verified' or 'application_in_progress' on its own. Those are the
 * owner's own claims about a real government action, recorded through a
 * separate, explicit path (record_bmbe_progress at the database layer).
 * Screening can only ever conclude 'unknown', 'potentially_eligible', or
 * 'not_eligible_based_on_known_facts' -- exactly the master specification's
 * instruction not to equate potential eligibility with certification.
 */

import type {
  BmbeEligibilityStatus,
  BmbeScreeningFacts,
  BmbeScreeningResult,
  BmbeStatusRecord,
} from "./types";

export const BMBE_SCREENING_VERSION = "bmbe-screening@1.0.0";

/**
 * ₱3,000,000, excluding land. Corroborated across 6+ independent secondary
 * sources with matching figures (a DTI-referencing guide, multiple legal
 * commentaries, a Scribd-hosted Certificate of Authority). The primary
 * source (DTI Administrative Order 01 s.2003, the IRR of RA 9178) could not
 * be read in this environment -- see the module doc comment. Treated as
 * reliable given the convergence, not primary-verified.
 */
export const BMBE_ASSET_THRESHOLD_PHP = 3_000_000;

/**
 * 2 years from issuance, renewable for 2-year periods. The single most
 * consistently corroborated figure found in either this or the M2 LGU
 * research -- multiple independent sources with exact matching wording,
 * including a source describing an actual issued certificate.
 */
export const BMBE_CERTIFICATE_VALIDITY_YEARS = 2;

export function screenBmbeEligibility(facts: BmbeScreeningFacts): BmbeScreeningResult {
  const missingFacts: string[] = [];
  if (facts.legalForm === null) missingFacts.push("Legal form of the business");
  if (facts.estimatedTotalAssetsPhp === null) {
    missingFacts.push("Estimated total assets, excluding land");
  }
  if (facts.isBranchOrSubsidiaryOfLargeEnterprise === "unknown") {
    missingFacts.push("Whether the business is a branch or subsidiary of a large enterprise");
  }

  if (missingFacts.length > 0) {
    return {
      status: "unknown",
      reason: "We still need a few facts before we can screen this business for BMBE eligibility.",
      missingFacts,
    };
  }

  // TypeScript can't see it, but missingFacts.length === 0 above guarantees
  // these are non-null/non-'unknown' from here on.
  const assets = facts.estimatedTotalAssetsPhp as number;
  const isBranch = facts.isBranchOrSubsidiaryOfLargeEnterprise === "yes";

  if (isBranch) {
    return {
      status: "not_eligible_based_on_known_facts",
      reason:
        "BMBE registration excludes a branch, subsidiary, or division of a large-scale enterprise, or one whose policies are set by a large enterprise. You told us this business is one.",
      missingFacts: [],
    };
  }

  if (assets > BMBE_ASSET_THRESHOLD_PHP) {
    return {
      status: "not_eligible_based_on_known_facts",
      reason: `BMBE registration requires total assets of no more than PHP ${BMBE_ASSET_THRESHOLD_PHP.toLocaleString("en-PH")}, excluding land. You estimated PHP ${assets.toLocaleString("en-PH")}.`,
      missingFacts: [],
    };
  }

  return {
    status: "potentially_eligible",
    reason:
      "Based on what you've told us, this business may qualify for BMBE registration. This is not a certification -- only the DTI can confirm it.",
    missingFacts: [],
  };
}

/**
 * Layers the owner's own recorded progress, and a server-time-based
 * expiry check, on top of the screening result.
 *
 * `serverNow` must come from the database clock (public.current_server_time()),
 * never `new Date()` on the device -- master specification section 113:
 * server time is authoritative for expiry. Accepting it as a parameter
 * keeps this function pure and testable without smuggling in an implicit
 * clock dependency.
 */
export function deriveBmbeLifecycleStatus(
  record: BmbeStatusRecord,
  serverNow: Date,
): BmbeEligibilityStatus {
  if (record.eligibilityStatus === "verified" && record.issuedAt) {
    const issued = new Date(record.issuedAt);
    const expiry = new Date(issued);
    expiry.setFullYear(expiry.getFullYear() + BMBE_CERTIFICATE_VALIDITY_YEARS);

    if (serverNow.getTime() >= expiry.getTime()) {
      return "expired_needs_review";
    }
  }

  return record.eligibilityStatus;
}

/** ISO date (yyyy-mm-dd) the current Certificate of Authority expires, if verified with a known issue date. */
export function bmbeCertificateExpiryDate(record: BmbeStatusRecord): string | null {
  if (!record.issuedAt) return null;
  const issued = new Date(record.issuedAt);
  const expiry = new Date(issued);
  expiry.setFullYear(expiry.getFullYear() + BMBE_CERTIFICATE_VALIDITY_YEARS);
  return expiry.toISOString().slice(0, 10);
}
