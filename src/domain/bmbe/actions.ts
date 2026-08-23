/**
 * Turns BMBE screening/lifecycle state into dashboard next-actions.
 *
 * Same shape as src/domain/requirements/actions.ts's buildRequirementActions:
 * produces src/domain/types.ts's existing ActionCandidate, so app/home.tsx
 * needs no new rendering logic. Domain is "compliance" -- BMBE eligibility
 * is a compliance question distinct from the registration-office pointers
 * M1/M2 already use "registration" for.
 */

import type { ActionCandidate } from "../types";
import type { BmbeEligibilityStatus, BmbeStatusRecord } from "./types";
import { bmbeCertificateExpiryDate } from "./screening";

export const BMBE_ACTIONS_VERSION = "bmbe-actions@1.0.0";

// Split in two: the eligibility rule (asset threshold, certificate
// validity) and where to actually register are governed by two different
// DTI issuances -- the 2016 order supersedes only the 2003 order's place-of-
// registration section, not its eligibility rule. Collapsing these into one
// citation would misattribute which order says what.
const BMBE_ELIGIBILITY_SOURCE =
  "DTI Administrative Order No. 01, s. 2003, §§4(a) & 6(d) (RA 9178 IRR) — asset threshold and Certificate of Authority validity";
const BMBE_REGISTRATION_SOURCE =
  "DTI Department Administrative Order No. 16-01, s. 2016 — BMBE registration via Negosyo Centers (supersedes AO 01 s.2003 §5)";
const DTI_BMBE_SOURCES = [BMBE_ELIGIBILITY_SOURCE, BMBE_REGISTRATION_SOURCE];

export function buildBmbeActions(
  businessId: string,
  record: BmbeStatusRecord | null,
  lifecycleStatus: BmbeEligibilityStatus,
  /** From screenBmbeEligibility(facts).missingFacts -- only meaningful when lifecycleStatus is 'unknown'. */
  missingFacts: readonly string[] = [],
): ActionCandidate[] {
  // No screening started at all, or started but incomplete: offer it, but
  // gently -- this is an opt-in, free program, not something every
  // business needs to think about immediately (unlike M1's
  // onboarding-completion actions).
  if (!record || lifecycleStatus === "unknown") {
    return [
      {
        id: "bmbe.screen",
        businessId,
        domain: "compliance",
        title: "See if your business may qualify for BMBE",
        reason:
          "BMBE registration is free and can exempt a small business from income tax and the minimum wage law, if it qualifies. A few questions about your business size can tell you whether it's worth looking into.",
        sourceRefs: DTI_BMBE_SOURCES,
        missingData: [...missingFacts],
        evidenceStatus: "no_evidence_required",
        confidence: null,
        nextAction: "Answer a few short questions to check.",
        priority: "later",
        dueAt: null,
        authorizedActors: ["business_owner"],
        requiresConfirmation: false,
        route: "/business/bmbe",
      },
    ];
  }

  if (lifecycleStatus === "not_eligible_based_on_known_facts") {
    // Nothing further to do -- but say so honestly rather than showing
    // nothing, per the M2 "review.profile" precedent.
    return [];
  }

  if (lifecycleStatus === "potentially_eligible") {
    return [
      {
        id: "bmbe.apply",
        businessId,
        domain: "compliance",
        title: "Look into BMBE registration",
        reason:
          "Based on what you've told us, this business may qualify for BMBE registration -- this is not a certification, only the DTI can confirm it. Registration is free.",
        sourceRefs: DTI_BMBE_SOURCES,
        missingData: [],
        evidenceStatus: "evidence_missing",
        confidence: null,
        nextAction: "Visit a DTI Negosyo Center to apply, then record your result here.",
        priority: "soon",
        dueAt: null,
        authorizedActors: ["business_owner", "business_owner_or_authorized_representative"],
        requiresConfirmation: true,
        route: "/business/bmbe",
      },
    ];
  }

  if (lifecycleStatus === "application_in_progress") {
    return [
      {
        id: "bmbe.track_application",
        businessId,
        domain: "compliance",
        title: "Track your BMBE application",
        reason: "You told us your BMBE application is in progress. Once DTI issues a Certificate of Authority, record it here.",
        sourceRefs: DTI_BMBE_SOURCES,
        missingData: [],
        evidenceStatus: "evidence_missing",
        confidence: null,
        nextAction: "Record your Certificate of Authority once issued.",
        priority: "later",
        dueAt: null,
        authorizedActors: ["business_owner"],
        requiresConfirmation: false,
        route: "/business/bmbe",
      },
    ];
  }

  if (lifecycleStatus === "expired_needs_review") {
    const expiry = record ? bmbeCertificateExpiryDate(record) : null;
    return [
      {
        id: "bmbe.renew",
        businessId,
        domain: "compliance",
        title: "Review your BMBE certificate -- it may have expired",
        reason: `A BMBE Certificate of Authority is valid for 2 years from issuance. ${
          expiry ? `Yours was recorded as expiring ${expiry}.` : "Yours appears to have reached its validity period."
        } Renewal is a separate step DTI must confirm -- e-NegosyoPH cannot renew it for you.`,
        sourceRefs: DTI_BMBE_SOURCES,
        missingData: [],
        evidenceStatus: "evidence_missing",
        confidence: null,
        nextAction: "Check with DTI about renewing your Certificate of Authority.",
        priority: "now",
        dueAt: null,
        authorizedActors: ["business_owner", "business_owner_or_authorized_representative"],
        requiresConfirmation: true,
        route: "/business/bmbe",
      },
    ];
  }

  // 'verified': nothing actionable right now.
  return [];
}
