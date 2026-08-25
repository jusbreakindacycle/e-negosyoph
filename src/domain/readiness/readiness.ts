/**
 * Business readiness.
 *
 * Pure. Facts in, readiness out.
 *
 * ---------------------------------------------------------------------------
 * WHY THERE IS NO PERCENTAGE
 * ---------------------------------------------------------------------------
 * A "62% compliant" badge is the single most dishonest thing this product
 * could show. It implies the system has surveyed every obligation and scored
 * the gap, when in reality it has asked six questions. The master
 * specification (section 18) bans it outright.
 *
 * So readiness is a set of named dimensions, each with a level and a plain
 * reason, and a dimension the product has no evidence for reports UNKNOWN.
 * UNKNOWN is a real answer here, not a failure -- it tells the owner exactly
 * which fact is missing, which is the thing they can actually act on.
 */

import type {
  BusinessFacts,
  BusinessReadiness,
  ReadinessDimension,
  ReadinessLevel,
} from "../types";
import type { RequirementWithStatus } from "../requirements/types";
import type { BmbeEligibilityStatus } from "../bmbe/types";
import type { StockItemRecord } from "../operations/types";
import { assessStockAttention } from "../operations/stock";

export const READINESS_VERSION = "readiness@1.3.0";

export interface BmbeReadinessInput {
  status: BmbeEligibilityStatus;
  /** From screenBmbeEligibility(facts).missingFacts -- only meaningful when status is 'unknown'. */
  missingFacts: readonly string[];
}

export interface StockReadinessInput {
  items: readonly StockItemRecord[];
}

function dimension(
  key: ReadinessDimension["key"],
  level: ReadinessLevel,
  detail: string,
  missing: string[] = [],
): ReadinessDimension {
  return { key, level, detail, missing };
}

/**
 * `requirementsWithStatus` is optional and defaults to empty, which
 * preserves the exact M1 behaviour (local_requirements always UNKNOWN) for
 * any caller that has not been updated to pass M2 requirement data — an
 * additive change, not a breaking one.
 */
export function assessReadiness(
  facts: BusinessFacts,
  requirementsWithStatus: readonly RequirementWithStatus[] = [],
  bmbe: BmbeReadinessInput | null = null,
  stock: StockReadinessInput | null = null,
): BusinessReadiness {
  const dimensions: ReadinessDimension[] = [];

  // --- identity -----------------------------------------------------------
  dimensions.push(
    facts.name.trim().length >= 2
      ? dimension("identity", "ready", `The business is named "${facts.name}".`)
      : dimension("identity", "not_started", "The business has no name yet.", ["Business name"]),
  );

  // --- activity -----------------------------------------------------------
  dimensions.push(
    facts.activity
      ? dimension("activity", "ready", "You have described what the business does.")
      : dimension(
          "activity",
          "not_started",
          "The business has not described what it sells or does.",
          ["What the business does"],
        ),
  );

  // --- classification -----------------------------------------------------
  const classification = facts.classification;
  if (classification?.categoryConfirmedAt) {
    // The category is settled. PSIC is reported separately and honestly:
    // the product does not pretend the PSA classification is done when the
    // reference dataset only covers section level.
    const psicDone = classification.psicStatus === "owner_confirmed";
    dimensions.push(
      dimension(
        "classification",
        psicDone ? "ready" : "almost_ready",
        psicDone
          ? "Your business category and PSA classification are both confirmed."
          : "Your business category is confirmed. The detailed PSA (PSIC) classification is not available yet — the official Revision 5 dataset has not been loaded into the app.",
        psicDone ? [] : ["Official PSIC classification (waiting on PSA reference data)"],
      ),
    );
  } else if (facts.activity) {
    dimensions.push(
      dimension(
        "classification",
        "in_progress",
        "We have a suggestion for your business category, but you have not confirmed it yet.",
        ["Your confirmation of the business category"],
      ),
    );
  } else {
    dimensions.push(
      dimension("classification", "not_started", "Nothing to classify yet.", [
        "What the business does",
      ]),
    );
  }

  // --- location -----------------------------------------------------------
  const location = facts.location;
  if (location?.confirmedAt && location.cityMunicipalityCode) {
    const hasBarangay = Boolean(location.barangayCode);
    dimensions.push(
      dimension(
        "location",
        hasBarangay ? "ready" : "almost_ready",
        hasBarangay
          ? "Your business location is confirmed down to the barangay."
          : "Your city or municipality is confirmed. The barangay is not matched to official data yet, so barangay-level requirements cannot be worked out.",
        hasBarangay ? [] : ["Official barangay code"],
      ),
    );
  } else if (location) {
    dimensions.push(
      dimension(
        "location",
        "in_progress",
        "You entered an address but the location is not confirmed yet.",
        ["Your confirmation of the city or municipality"],
      ),
    );
  } else {
    dimensions.push(
      dimension("location", "not_started", "The business has no address yet.", [
        "Business address",
      ]),
    );
  }

  // --- registration -------------------------------------------------------
  const state = facts.state;
  const registrationFacts = [
    state.hasDtiOrSecRegistration,
    state.hasMayorsPermit,
    state.hasBirRegistration,
  ];
  const anyUnknown = registrationFacts.includes("unknown");
  const allYes = registrationFacts.every((f) => f === "yes");
  const anyNo = registrationFacts.includes("no");

  if (state.registration === "unknown" || (anyUnknown && state.registration !== "not_registered")) {
    dimensions.push(
      dimension(
        "registration",
        "unknown",
        "We do not know yet which registrations this business already has.",
        [
          state.hasDtiOrSecRegistration === "unknown" ? "DTI or SEC registration status" : null,
          state.hasMayorsPermit === "unknown" ? "Mayor's / business permit status" : null,
          state.hasBirRegistration === "unknown" ? "BIR registration status" : null,
        ].filter((v): v is string => v !== null),
      ),
    );
  } else if (allYes) {
    dimensions.push(
      dimension(
        "registration",
        "needs_review",
        "You have told us all three registrations are in place. e-NegosyoPH has not seen the documents, so this is your statement, not a verification.",
        [],
      ),
    );
  } else if (state.registration === "in_progress") {
    dimensions.push(
      dimension("registration", "in_progress", "Registration is under way.", []),
    );
  } else if (anyNo) {
    dimensions.push(
      dimension("registration", "needs_attention", "Some registrations are still missing.", [
        state.hasDtiOrSecRegistration === "no" ? "DTI or SEC registration" : null,
        state.hasMayorsPermit === "no" ? "Mayor's / business permit" : null,
        state.hasBirRegistration === "no" ? "BIR registration" : null,
      ].filter((v): v is string => v !== null)),
    );
  } else {
    dimensions.push(dimension("registration", "not_started", "Registration has not begun.", []));
  }

  // --- local requirements -------------------------------------------------
  // Honest by construction. Three distinct states, not two:
  //   * location unconfirmed -> can't even ask the question yet;
  //   * location confirmed but the requirement catalogue has nothing for
  //     this business's city/activity -> genuinely UNKNOWN, not "ready";
  //   * requirements loaded -> real progress, derived from actual statuses,
  //     never a percentage (section 18).
  if (!location?.confirmedAt) {
    dimensions.push(
      dimension(
        "local_requirements",
        "unknown",
        "Local requirements depend on your city or municipality, which is not confirmed yet.",
        ["Confirmed business location"],
      ),
    );
  } else {
    // Scoped to LOCAL requirements only -- a requirement with
    // appliesMunicipalityCodes === null (e.g. the national DTI business-name
    // registration) is a real, nationally-applicable step, but it is not a
    // fact about this business's LGU, so it must not be counted toward a
    // dimension named "local requirements". It still appears in the
    // dashboard's next-action prompt and the full checklist screen -- both
    // work from the unfiltered list -- just not in this specific count.
    const localOnly = requirementsWithStatus.filter(
      (r) => r.requirement.appliesMunicipalityCodes !== null,
    );

    if (localOnly.length === 0) {
      dimensions.push(
        dimension(
          "local_requirements",
          "unknown",
          "e-NegosyoPH does not yet carry verified requirement data for your LGU. It will not guess what your city requires.",
          ["Verified LGU requirement data for your city or municipality"],
        ),
      );
    } else {
      const completed = localOnly.filter((r) => r.status === "completed");
      const started = localOnly.filter((r) => r.status !== "not_started");
      const outstanding = localOnly.filter((r) => r.status !== "completed").map((r) => r.requirement.title);

      if (completed.length === localOnly.length) {
        dimensions.push(
          dimension(
            "local_requirements",
            "ready",
            `All ${localOnly.length} known local requirements are marked complete.`,
          ),
        );
      } else if (started.length === 0) {
        dimensions.push(
          dimension(
            "local_requirements",
            "not_started",
            `${localOnly.length} local requirement${localOnly.length === 1 ? "" : "s"} apply to your business. None have been started yet.`,
            outstanding,
          ),
        );
      } else {
        dimensions.push(
          dimension(
            "local_requirements",
            "in_progress",
            `${completed.length} of ${localOnly.length} local requirements completed.`,
            outstanding,
          ),
        );
      }
    }
  }

  // --- tax setup ----------------------------------------------------------
  if (state.hasBirRegistration === "unknown") {
    dimensions.push(
      dimension("tax_setup", "unknown", "We do not know your BIR registration status yet.", [
        "BIR registration status",
      ]),
    );
  } else if (state.hasBirRegistration === "yes") {
    dimensions.push(
      dimension(
        "tax_setup",
        "needs_review",
        "You told us the business is registered with the BIR. Tax obligations themselves are not calculated by e-NegosyoPH yet.",
        [],
      ),
    );
  } else {
    dimensions.push(
      dimension("tax_setup", "needs_attention", "The business is not registered with the BIR.", [
        "BIR registration",
      ]),
    );
  }

  // --- BMBE -----------------------------------------------------------
  // Opt-in and free-standing: a business that has never touched BMBE
  // screening is UNKNOWN, not "not_started" -- there is no onboarding step
  // that requires it, unlike identity/activity/location.
  if (!bmbe || bmbe.status === "unknown") {
    dimensions.push(
      dimension(
        "bmbe",
        "unknown",
        "We haven't screened this business for BMBE eligibility yet. It's optional and free to check.",
        bmbe ? [...bmbe.missingFacts] : [],
      ),
    );
  } else {
    const bmbeDetailByStatus: Record<Exclude<BmbeEligibilityStatus, "unknown">, [ReadinessLevel, string]> = {
      potentially_eligible: [
        "almost_ready",
        "Based on what you told us, this business may qualify for BMBE. Only the DTI can confirm it.",
      ],
      not_eligible_based_on_known_facts: [
        "ready",
        "Not currently eligible for BMBE based on what you told us. Nothing further to do here unless your facts change.",
      ],
      application_in_progress: ["in_progress", "Your BMBE application is in progress."],
      verified: ["ready", "Your BMBE Certificate of Authority is on record and current."],
      expired_needs_review: [
        "needs_attention",
        "Your recorded BMBE Certificate of Authority has passed its 2-year validity period and needs review.",
      ],
    };
    const [level, detail] = bmbeDetailByStatus[bmbe.status];
    dimensions.push(dimension("bmbe", level, detail));
  }

  // --- operations (stock) --------------------------------------------
  // Opt-in and free-standing, same reasoning as BMBE above: a business that
  // has never tracked a stock item is UNKNOWN, not "not_started" -- there
  // is no onboarding step that requires it.
  if (!stock || stock.items.length === 0) {
    dimensions.push(
      dimension(
        "operations",
        "unknown",
        "You haven't tracked any stock items yet. It's optional -- tracking one lets the app tell you when it's running low.",
        [],
      ),
    );
  } else {
    const levels = stock.items.map((item) => assessStockAttention(item).level);
    const total = levels.length;
    const low = levels.filter((level) => level === "low").length;
    const needsFacts = levels.filter((level) => level === "unknown").length;

    if (low > 0) {
      dimensions.push(
        dimension(
          "operations",
          "needs_attention",
          `${low} of ${total} tracked stock item${total === 1 ? "" : "s"} ${low === 1 ? "is" : "are"} running low.`,
        ),
      );
    } else if (needsFacts > 0) {
      dimensions.push(
        dimension(
          "operations",
          "in_progress",
          `${needsFacts} of ${total} tracked stock item${total === 1 ? "" : "s"} still need${needsFacts === 1 ? "s" : ""} a current quantity and minimum before the app can tell whether it needs attention.`,
        ),
      );
    } else {
      dimensions.push(
        dimension(
          "operations",
          "ready",
          `All ${total} tracked stock item${total === 1 ? "" : "s"} are above the minimum you set.`,
        ),
      );
    }
  }

  return { dimensions, headline: buildHeadline(dimensions) };
}

/**
 * One sentence for the top of the home screen. Derived from the dimensions
 * by counting them, never by averaging them into a score.
 */
function buildHeadline(dimensions: ReadinessDimension[]): string {
  const needsAttention = dimensions.filter((d) => d.level === "needs_attention").length;
  // BMBE and operations (stock) are both opt-in and unscreened/untracked by
  // default for every business; that default UNKNOWN must not read as
  // "something you still need to answer" the way an unconfirmed location
  // does. Their needs_attention cases (an expired certificate, low stock)
  // are genuine actionable items and still count.
  const unknowns = dimensions.filter(
    (d) => d.level === "unknown" && d.key !== "bmbe" && d.key !== "operations",
  ).length;
  const notStarted = dimensions.filter((d) => d.level === "not_started").length;

  if (notStarted > 0) {
    return "Let's finish setting up your business profile.";
  }
  if (needsAttention > 0) {
    return `${needsAttention} ${needsAttention === 1 ? "area needs" : "areas need"} your attention.`;
  }
  if (unknowns > 0) {
    return `We still need ${unknowns} ${unknowns === 1 ? "answer" : "answers"} before we can tell you what applies to your business.`;
  }
  return "Your business profile is complete. Here is what to review next.";
}
