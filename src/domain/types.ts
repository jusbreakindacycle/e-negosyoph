/**
 * Shared domain vocabulary.
 *
 * Everything in src/domain is pure: no network, no Supabase client, no React
 * Native imports. Given the same business facts it returns the same result,
 * which is what makes it testable in plain Node and what makes the product's
 * answers reproducible and explainable.
 *
 * The boundary this file guards is the one from the master specification:
 *
 *     RULES AND EVIDENCE DETERMINE. AI EXPLAINS. THE OWNER DECIDES.
 *
 * Nothing here calls a model. A model may later render these results into
 * friendlier prose, but it may not produce them and it may not alter them.
 */

// ---------------------------------------------------------------------------
// Reference data provenance
// ---------------------------------------------------------------------------

export type ReferenceCoverage = "none" | "partial" | "complete";
export type ReferenceVerification = "unverified" | "spot_checked" | "verified";

export interface ReferenceDataset {
  id: string;
  key: string;
  revision: string;
  title: string;
  authority: string;
  sourceUrl: string;
  coverage: ReferenceCoverage;
  verification: ReferenceVerification;
  knownGaps: string | null;
}

/**
 * True only when a dataset may be presented to the owner as settled fact.
 * A partial or unverified dataset can still be *used* -- it is better than
 * nothing -- but every result drawn from it must be labelled.
 */
export function isAuthoritative(dataset: ReferenceDataset | null): boolean {
  return dataset?.coverage === "complete" && dataset.verification === "verified";
}

// ---------------------------------------------------------------------------
// Business facts, as persisted
// ---------------------------------------------------------------------------

export type FactAnswer = "unknown" | "yes" | "no";

export type BusinessLifecycle =
  | "idea"
  | "preparing"
  | "registering"
  | "operating"
  | "inactive"
  | "closed";

export type RegistrationStatus = "unknown" | "not_registered" | "in_progress" | "registered";

export type ClassificationSource = "rule_suggested" | "ai_suggested" | "owner_selected";

export type PsicStatus =
  | "not_attempted"
  | "awaiting_reference_data"
  | "suggested"
  | "owner_confirmed"
  | "needs_clarification";

export type LocationResolutionStatus =
  | "not_attempted"
  | "resolved"
  | "ambiguous"
  | "unresolved"
  | "reference_unavailable"
  | "owner_selected";

export interface BusinessFacts {
  businessId: string;
  name: string;

  activity: {
    description: string;
    detectedLanguage: "en" | "fil" | "taglish" | "unknown";
  } | null;

  classification: {
    categoryCode: string | null;
    categorySource: ClassificationSource | null;
    categoryConfirmedAt: string | null;
    psicStatus: PsicStatus;
    psicCode: string | null;
    psicConfirmedAt: string | null;
  } | null;

  location: {
    rawInput: string;
    regionCode: string | null;
    provinceCode: string | null;
    cityMunicipalityCode: string | null;
    barangayCode: string | null;
    barangayText: string | null;
    resolutionStatus: LocationResolutionStatus;
    barangayResolutionStatus: LocationResolutionStatus;
    confirmedAt: string | null;
  } | null;

  state: {
    lifecycle: BusinessLifecycle;
    registration: RegistrationStatus;
    hasDtiOrSecRegistration: FactAnswer;
    hasMayorsPermit: FactAnswer;
    hasBirRegistration: FactAnswer;
    hasEmployees: FactAnswer;
    version: number;
    onboardingCompletedAt: string | null;
  };
}

// ---------------------------------------------------------------------------
// Readiness
// ---------------------------------------------------------------------------

/**
 * The master specification (section 18) bans fake compliance percentages.
 * A dimension the product has no evidence for reports UNKNOWN; it does not
 * report zero, and it does not quietly drag an average down.
 */
export type ReadinessLevel =
  | "not_started"
  | "in_progress"
  | "needs_attention"
  | "almost_ready"
  | "ready"
  | "needs_review"
  | "unknown";

export type ReadinessDimensionKey =
  | "identity"
  | "activity"
  | "classification"
  | "location"
  | "registration"
  | "local_requirements"
  | "tax_setup"
  | "bmbe"
  | "operations";

export interface ReadinessDimension {
  key: ReadinessDimensionKey;
  level: ReadinessLevel;
  /** Plain-language reason. Rendered to the owner as-is. */
  detail: string;
  /** Facts that would move this dimension forward, if any are missing. */
  missing: string[];
}

export interface BusinessReadiness {
  dimensions: ReadinessDimension[];
  /**
   * Deliberately not a score. A headline sentence the owner can read in one
   * glance, derived from the dimensions rather than averaged from them.
   */
  headline: string;
}

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------

export type ActionPriority = "now" | "soon" | "later";

export type EvidenceStatus =
  | "no_evidence_required"
  | "evidence_missing"
  | "evidence_held"
  | "unknown";

export type AuthorizedActor =
  | "business_owner"
  | "business_owner_or_authorized_representative"
  | "e_negosyoph";

/**
 * The single shape the home screen renders. The dashboard has no logic of
 * its own: if an action is not in this list, it is not shown, and the
 * dashboard never invents one (master specification section 17).
 */
export interface ActionCandidate {
  id: string;
  businessId: string;
  domain: "onboarding" | "classification" | "location" | "registration" | "compliance" | "operations";
  title: string;
  /** WHY this matters, in the owner's terms. Never omitted. */
  reason: string;
  /** Citations for any regulatory claim. Empty when the action makes none. */
  sourceRefs: string[];
  missingData: string[];
  evidenceStatus: EvidenceStatus;
  /** Null when the rule is categorical rather than inferred. */
  confidence: number | null;
  nextAction: string;
  priority: ActionPriority;
  dueAt: string | null;
  authorizedActors: AuthorizedActor[];
  requiresConfirmation: boolean;
  /** Route to send the owner to. Null when the action happens off-app. */
  route: string | null;
}

// ---------------------------------------------------------------------------
// Unknown, as a first-class result
// ---------------------------------------------------------------------------

/**
 * The master specification requires that a missing answer says WHY it is
 * missing and WHAT FACT would resolve it. Returning null loses both, so
 * domain functions that can fail to know something return this instead.
 */
export interface UnknownResult {
  kind: "unknown";
  why: string;
  factNeeded: string;
}

export function unknown(why: string, factNeeded: string): UnknownResult {
  return { kind: "unknown", why, factNeeded };
}
