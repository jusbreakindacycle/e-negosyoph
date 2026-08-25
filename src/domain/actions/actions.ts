/**
 * Next-action generation.
 *
 * Pure. The home screen renders exactly what this returns, in the order it
 * returns it, and has no rule of its own (master specification section 17).
 *
 * ---------------------------------------------------------------------------
 * SCOPE DISCIPLINE FOR SLICE M1, AND WHAT M2 CHANGED
 * ---------------------------------------------------------------------------
 * The generic pointer actions below (registration.business_name,
 * registration.local_permit, registration.bir) are about COMPLETING AND
 * CONFIRMING THE PICTURE, not a compliance determination. Telling an owner
 * "you need a Mayor's Permit" is a regulatory claim that depends on their
 * LGU, their activity, their legal form, and their size -- and until M2,
 * e-NegosyoPH carried no verified requirement data for any LGU to back that
 * claim with.
 *
 * M2 added exactly one sourced, dependency-ordered workflow (DTI Business
 * Name Registration, then Pasig City's local permit chain -- see
 * src/domain/requirements). Where that concrete data applies to a business,
 * it supersedes the matching generic pointer here (see the
 * hasTrackedDti/hasTrackedLocalPermit checks below); everyone else still
 * gets the honest, unsourced-agency-pointer fallback. BIR has no concrete
 * workflow yet and keeps its generic pointer regardless.
 *
 * So where an agency is named below without concrete backing, it is named
 * as "the office that handles this", with its official URL as the source
 * for that navigational fact only -- every such action still carries
 * requiresConfirmation and says out loud that whether it applies has not
 * been determined.
 *
 * The rule, restated: the product would rather say UNKNOWN than be
 * confidently wrong about someone's legal obligations.
 */

import type { ActionCandidate, BusinessFacts } from "../types";
import type { RequirementWithStatus } from "../requirements/types";
import { buildRequirementActions } from "../requirements/actions";
import type { BmbeEligibilityStatus, BmbeStatusRecord } from "../bmbe/types";
import { buildBmbeActions } from "../bmbe/actions";
import type { StockItemRecord } from "../operations/types";
import { buildStockActions } from "../operations/actions";

export const ACTIONS_VERSION = "actions@1.3.0";

/**
 * Navigational references only. Each is the official site of the office that
 * administers the process named, not a claim that the process applies.
 */
const SOURCES = {
  dtiBnrs: "https://bnrs.dti.gov.ph/ — DTI Business Name Registration System",
  bir: "https://www.bir.gov.ph/ — Bureau of Internal Revenue",
  lguNote: "Your city or municipal Business Permits and Licensing Office (BPLO)",
} as const;

/**
 * `requirementsWithStatus` is optional and defaults to empty, preserving
 * exact M1 behaviour for any caller not yet updated for M2 -- additive, not
 * breaking.
 *
 * When it is non-empty, the concrete, sourced M2 requirement flow SUPERSEDES
 * the matching M1 generic pointer for the one business/jurisdiction
 * combination that now has real data:
 *
 *   - a tracked "dti_business_name_registration" requirement replaces the
 *     generic "registration.business_name" pointer;
 *   - any tracked requirement scoped to a specific municipality (i.e. an
 *     LGU-specific one, not the national DTI item) replaces the generic
 *     "registration.local_permit" pointer.
 *
 * "registration.bir" is untouched: BIR is out of M2's scope and keeps
 * pointing at the generic BIR source until its own concrete workflow exists.
 */
export interface BmbeActionsInput {
  record: BmbeStatusRecord | null;
  lifecycleStatus: BmbeEligibilityStatus;
  missingFacts: readonly string[];
}

export function buildActions(
  facts: BusinessFacts,
  requirementsWithStatus: readonly RequirementWithStatus[] = [],
  bmbe: BmbeActionsInput | null = null,
  stockItems: readonly StockItemRecord[] | null = null,
): ActionCandidate[] {
  const actions: ActionCandidate[] = [];
  const { businessId, state } = facts;

  const hasTrackedDti = requirementsWithStatus.some(
    (r) => r.requirement.code === "dti_business_name_registration",
  );
  const hasTrackedLocalPermit = requirementsWithStatus.some(
    (r) => r.requirement.appliesMunicipalityCodes !== null,
  );

  const add = (action: Omit<ActionCandidate, "businessId">) =>
    actions.push({ ...action, businessId });

  // ---------------------------------------------------------------------
  // Finish the profile. These come first because everything else is
  // unanswerable without them.
  // ---------------------------------------------------------------------

  if (!facts.activity) {
    add({
      id: "activity.describe",
      domain: "onboarding",
      title: "Tell us what your business does",
      reason:
        "Almost everything else — your category, which permits matter, what to do next — depends on this one answer.",
      sourceRefs: [],
      missingData: ["Business activity description"],
      evidenceStatus: "no_evidence_required",
      confidence: null,
      nextAction: "Describe your business in your own words.",
      priority: "now",
      dueAt: null,
      authorizedActors: ["business_owner"],
      requiresConfirmation: false,
      route: "/onboarding/activity",
    });
  }

  if (facts.activity && !facts.classification?.categoryConfirmedAt) {
    add({
      id: "classification.confirm",
      domain: "classification",
      title: "Confirm your business category",
      reason:
        "We made a suggestion from your description. Only you can say whether it is right, and the app will not treat a guess as fact.",
      sourceRefs: [],
      missingData: ["Confirmed business category"],
      evidenceStatus: "no_evidence_required",
      confidence: null,
      nextAction: "Review the suggested category and confirm or change it.",
      priority: "now",
      dueAt: null,
      authorizedActors: ["business_owner"],
      requiresConfirmation: true,
      route: "/onboarding/category",
    });
  }

  if (!facts.location) {
    add({
      id: "location.enter",
      domain: "location",
      title: "Add your business address",
      reason:
        "Business permits are handled by the city or municipality where you operate. Without the location, the app cannot tell which office applies to you.",
      sourceRefs: [],
      missingData: ["Business address"],
      evidenceStatus: "no_evidence_required",
      confidence: null,
      nextAction: "Enter the address where the business operates.",
      priority: "now",
      dueAt: null,
      authorizedActors: ["business_owner"],
      requiresConfirmation: false,
      route: "/onboarding/location",
    });
  } else if (!facts.location.confirmedAt) {
    add({
      id: "location.confirm",
      domain: "location",
      title: "Confirm your city or municipality",
      reason:
        "Several places in the Philippines share the same name. Confirming yours makes sure the app is looking at the right LGU.",
      sourceRefs: [],
      missingData: ["Confirmed city or municipality"],
      evidenceStatus: "no_evidence_required",
      confidence: null,
      nextAction: "Check the matched location and confirm it.",
      priority: "now",
      dueAt: null,
      authorizedActors: ["business_owner"],
      requiresConfirmation: true,
      route: "/onboarding/location",
    });
  }

  const unknownStateFacts = [
    state.hasDtiOrSecRegistration === "unknown" ? "DTI or SEC registration" : null,
    state.hasMayorsPermit === "unknown" ? "Mayor's / business permit" : null,
    state.hasBirRegistration === "unknown" ? "BIR registration" : null,
  ].filter((v): v is string => v !== null);

  if (unknownStateFacts.length > 0) {
    add({
      id: "state.answer_questions",
      domain: "onboarding",
      title: "Tell us where your business is in its journey",
      reason:
        "The app will not assume you are unregistered, and it will not assume you are registered either. Your answers decide what it shows you.",
      sourceRefs: [],
      missingData: unknownStateFacts,
      evidenceStatus: "unknown",
      confidence: null,
      nextAction: "Answer a few short questions about your current status.",
      priority: "now",
      dueAt: null,
      authorizedActors: ["business_owner"],
      requiresConfirmation: false,
      route: "/onboarding/state",
    });
  }

  // ---------------------------------------------------------------------
  // Once the picture is complete, point at the offices that handle each
  // process the owner has told us is missing. Still not a determination.
  // ---------------------------------------------------------------------

  const profileComplete =
    Boolean(facts.activity) &&
    Boolean(facts.classification?.categoryConfirmedAt) &&
    Boolean(facts.location?.confirmedAt) &&
    unknownStateFacts.length === 0;

  if (profileComplete) {
    if (state.hasDtiOrSecRegistration === "no" && !hasTrackedDti) {
      add({
        id: "registration.business_name",
        domain: "registration",
        title: "Look into registering your business name",
        reason:
          "You told us the business has no DTI or SEC registration. For a sole proprietor, business name registration is handled by the DTI; for a corporation or partnership it is the SEC. Which one applies to you depends on your legal form, which the app has not asked about yet.",
        sourceRefs: [SOURCES.dtiBnrs],
        missingData: ["Legal form of the business (sole proprietor, partnership, corporation)"],
        evidenceStatus: "evidence_missing",
        confidence: null,
        nextAction:
          "Check the DTI Business Name Registration System to see what applies to your situation.",
        priority: "soon",
        dueAt: null,
        authorizedActors: ["business_owner_or_authorized_representative"],
        requiresConfirmation: true,
        route: null,
      });
    }

    if (state.hasMayorsPermit === "no" && !hasTrackedLocalPermit) {
      add({
        id: "registration.local_permit",
        domain: "registration",
        title: "Ask your LGU about a business permit",
        reason:
          "You told us you do not have a Mayor's or business permit. Local requirements, fees, and steps differ between cities and municipalities, and e-NegosyoPH does not yet carry verified requirement data for yours — so it will not tell you what your LGU requires.",
        sourceRefs: [SOURCES.lguNote],
        missingData: ["Verified LGU requirement data for your city or municipality"],
        evidenceStatus: "evidence_missing",
        confidence: null,
        nextAction:
          "Contact your city or municipal Business Permits and Licensing Office to ask what applies to your business.",
        priority: "soon",
        dueAt: null,
        authorizedActors: ["business_owner_or_authorized_representative"],
        requiresConfirmation: true,
        route: null,
      });
    }

    if (state.hasBirRegistration === "no") {
      add({
        id: "registration.bir",
        domain: "registration",
        title: "Look into registering with the BIR",
        reason:
          "You told us the business is not registered with the BIR. Tax registration is separate from business name registration and from your local permit. e-NegosyoPH does not compute tax liability and cannot tell you what you will owe.",
        sourceRefs: [SOURCES.bir],
        missingData: ["BIR registration details"],
        evidenceStatus: "evidence_missing",
        confidence: null,
        nextAction: "Review the BIR registration requirements for your type of business.",
        priority: "soon",
        dueAt: null,
        authorizedActors: ["business_owner_or_authorized_representative"],
        requiresConfirmation: true,
        route: null,
      });
    }

    // The concrete M2 next-step prompt, if this business has any tracked
    // requirements at all -- added here, before the review.profile
    // fallback below, so its presence correctly prevents that fallback
    // from firing when there is real work to point at.
    for (const action of buildRequirementActions(businessId, requirementsWithStatus)) {
      actions.push(action);
    }

    // BMBE is opt-in, so it never blocks profileComplete and never
    // suppresses review.profile below on its own -- an untouched BMBE
    // screening (missingFacts) is deliberately low priority, not treated
    // as "real work outstanding" the way an incomplete requirement is.
    if (bmbe) {
      for (const action of buildBmbeActions(
        businessId,
        bmbe.record,
        bmbe.lifecycleStatus,
        bmbe.missingFacts,
      )) {
        actions.push(action);
      }
    }

    // Stock tracking is opt-in, same as BMBE, and never blocks
    // profileComplete or suppresses review.profile below on its own. Null
    // (not yet loaded) is distinct from an empty array (loaded, nothing
    // tracked) -- only the latter produces the track-an-item invite.
    if (stockItems) {
      for (const action of buildStockActions(businessId, stockItems)) {
        actions.push(action);
      }
    }

    if (actions.length === 0) {
      add({
        id: "review.profile",
        domain: "onboarding",
        title: "Review your business profile",
        reason:
          "Your profile is complete for now. Requirement discovery for your specific LGU is not built yet, so there is nothing further the app can honestly tell you to do.",
        sourceRefs: [],
        missingData: ["Verified LGU requirement data", "Official PSIC Revision 5 dataset"],
        evidenceStatus: "unknown",
        confidence: null,
        nextAction: "Check that everything you entered is still accurate.",
        priority: "later",
        dueAt: null,
        authorizedActors: ["business_owner"],
        requiresConfirmation: false,
        route: "/business/profile",
      });
    }
  }

  // Stable ordering: urgency first, then insertion order within a band, so
  // the list does not reshuffle between renders.
  const rank = { now: 0, soon: 1, later: 2 } as const;
  return actions
    .map((action, index) => ({ action, index }))
    .sort((a, b) => rank[a.action.priority] - rank[b.action.priority] || a.index - b.index)
    .map(({ action }) => action);
}
