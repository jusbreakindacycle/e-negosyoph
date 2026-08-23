import { describe, expect, it } from "vitest";

import {
  applicableRequirements,
  attachRequirementStatus,
  requirementApplies,
} from "@/domain/requirements/graph";
import { buildRequirementActions, describeRequirementFee } from "@/domain/requirements/actions";
import { assessReadiness } from "@/domain/readiness/readiness";
import type {
  Requirement,
  RequirementDependencyEdge,
  RequirementStatusRecord,
} from "@/domain/requirements/types";
import type { BusinessFacts } from "@/domain/types";

/**
 * These tests guard the three promises the requirement graph makes:
 *
 *   1. applicability is a plain filter over two dimensions, and a missing
 *      fact never accidentally matches a scoped requirement;
 *   2. dependency ordering is real -- nothing appears before what it
 *      depends on, and a corrupted (cyclic) catalogue fails loudly rather
 *      than picking an arbitrary order;
 *   3. a RESEARCH_REQUIRED fee is described in words and never rendered as
 *      if it were a confirmed number.
 */

function statusRecord(
  overrides: Partial<RequirementStatusRecord> & Pick<RequirementStatusRecord, "requirementCode" | "status">,
): RequirementStatusRecord {
  return {
    completedAt: null,
    identifierNumber: null,
    issuedAt: null,
    expirationDate: null,
    evidenceSource: "user_entered",
    ...overrides,
  };
}

function requirement(overrides: Partial<Requirement> & { code: string }): Requirement {
  return {
    title: overrides.code,
    whyMatters: "Because the rules say so.",
    appliesActivityCategories: null,
    appliesMunicipalityCodes: null,
    requiredDocuments: [],
    requiredInformation: [],
    submittedToAgency: "Some Agency",
    authorizedActors: ["business_owner"],
    feeStatus: "known_fixed",
    feePhp: 100,
    feeNotes: null,
    validityDays: null,
    sourceUrl: "https://example.gov.ph/",
    sourceAgency: "Some Agency",
    effectiveFrom: null,
    ruleVersion: "test",
    lastReviewed: "2026-08-22",
    reviewStatus: "current",
    ...overrides,
  };
}

const DTI = requirement({
  code: "dti_business_name_registration",
  title: "Register your business name with DTI",
  appliesActivityCategories: null,
  appliesMunicipalityCodes: null,
  feeStatus: "known_by_scope",
  feePhp: null,
  feeNotes: "PHP 200-2000 depending on scope.",
});

const PASIG_BARANGAY = requirement({
  code: "pasig_barangay_clearance",
  title: "Get a barangay clearance (Pasig)",
  appliesMunicipalityCodes: ["1381200000"],
  feeStatus: "research_required",
  feePhp: null,
  feeNotes: "Pending the official Citizen's Charter.",
});

const PASIG_MAYORS = requirement({
  code: "pasig_mayors_business_permit",
  title: "Apply for a Mayor's / business permit (Pasig BPLO)",
  appliesMunicipalityCodes: ["1381200000"],
  feeStatus: "research_required",
  feePhp: null,
});

const PASIG_SANITARY = requirement({
  code: "pasig_sanitary_health_permit",
  title: "Get a sanitary / health permit (food businesses, Pasig)",
  appliesActivityCategories: ["carinderia_eatery", "restaurant_cafe"],
  appliesMunicipalityCodes: ["1381200000"],
  feeStatus: "research_required",
  feePhp: null,
});

const ALL_REQUIREMENTS = [DTI, PASIG_BARANGAY, PASIG_MAYORS, PASIG_SANITARY];

const ALL_DEPENDENCIES: RequirementDependencyEdge[] = [
  { requirementCode: "pasig_barangay_clearance", dependsOnCode: "dti_business_name_registration" },
  { requirementCode: "pasig_mayors_business_permit", dependsOnCode: "pasig_barangay_clearance" },
  { requirementCode: "pasig_sanitary_health_permit", dependsOnCode: "pasig_mayors_business_permit" },
];

const PASIG_FOOD_FACTS = { categoryCode: "carinderia_eatery", cityMunicipalityCode: "1381200000" };
const PASIG_NON_FOOD_FACTS = { categoryCode: "retail_store", cityMunicipalityCode: "1381200000" };
const OTHER_CITY_FACTS = { categoryCode: "carinderia_eatery", cityMunicipalityCode: "9999999999" };

describe("requirementApplies", () => {
  it("a requirement with both dimensions null applies to any facts", () => {
    expect(requirementApplies(DTI, PASIG_FOOD_FACTS)).toBe(true);
    expect(requirementApplies(DTI, OTHER_CITY_FACTS)).toBe(true);
    expect(requirementApplies(DTI, { categoryCode: null, cityMunicipalityCode: null })).toBe(true);
  });

  it("a municipality-scoped requirement does not apply outside that municipality", () => {
    expect(requirementApplies(PASIG_BARANGAY, OTHER_CITY_FACTS)).toBe(false);
  });

  it("a null location fact never accidentally matches a scoped requirement", () => {
    expect(
      requirementApplies(PASIG_BARANGAY, { categoryCode: "carinderia_eatery", cityMunicipalityCode: null }),
    ).toBe(false);
  });

  it("an activity-scoped requirement does not apply to a different category", () => {
    expect(requirementApplies(PASIG_SANITARY, PASIG_NON_FOOD_FACTS)).toBe(false);
  });

  it("a null activity fact never accidentally matches a scoped requirement", () => {
    expect(
      requirementApplies(PASIG_SANITARY, { categoryCode: null, cityMunicipalityCode: "1381200000" }),
    ).toBe(false);
  });
});

describe("applicableRequirements — the Pasig + food scenario", () => {
  it("returns all four requirements, in dependency order, for a Pasig food business", () => {
    const result = applicableRequirements(PASIG_FOOD_FACTS, ALL_REQUIREMENTS, ALL_DEPENDENCIES);
    expect(result.map((r) => r.code)).toEqual([
      "dti_business_name_registration",
      "pasig_barangay_clearance",
      "pasig_mayors_business_permit",
      "pasig_sanitary_health_permit",
    ]);
  });

  it("drops the sanitary permit, but keeps DTI and the general local chain, for a non-food Pasig business", () => {
    const result = applicableRequirements(PASIG_NON_FOOD_FACTS, ALL_REQUIREMENTS, ALL_DEPENDENCIES);
    expect(result.map((r) => r.code)).toEqual([
      "dti_business_name_registration",
      "pasig_barangay_clearance",
      "pasig_mayors_business_permit",
    ]);
  });

  it("keeps ONLY the nationally-applicable DTI item for a business outside Pasig -- not an empty list", () => {
    // DTI applies nationally, so "unsupported jurisdiction" is never a fully
    // empty result; it is the absence of the Pasig-specific codes.
    const result = applicableRequirements(OTHER_CITY_FACTS, ALL_REQUIREMENTS, ALL_DEPENDENCIES);
    expect(result.map((r) => r.code)).toEqual(["dti_business_name_registration"]);
  });

  it("returns nothing scoped when neither category nor location is confirmed yet, without crashing", () => {
    const result = applicableRequirements(
      { categoryCode: null, cityMunicipalityCode: null },
      ALL_REQUIREMENTS,
      ALL_DEPENDENCIES,
    );
    // DTI still applies -- it depends on neither fact -- everything else does not.
    expect(result.map((r) => r.code)).toEqual(["dti_business_name_registration"]);
  });
});

describe("applicableRequirements — ordering guarantees", () => {
  it("never places a requirement before something it depends on, regardless of catalogue order", () => {
    const shuffled = [PASIG_SANITARY, DTI, PASIG_MAYORS, PASIG_BARANGAY];
    const result = applicableRequirements(PASIG_FOOD_FACTS, shuffled, ALL_DEPENDENCIES);
    const indexOf = (code: string) => result.findIndex((r) => r.code === code);

    expect(indexOf("dti_business_name_registration")).toBeLessThan(indexOf("pasig_barangay_clearance"));
    expect(indexOf("pasig_barangay_clearance")).toBeLessThan(indexOf("pasig_mayors_business_permit"));
    expect(indexOf("pasig_mayors_business_permit")).toBeLessThan(indexOf("pasig_sanitary_health_permit"));
  });

  it("throws on a cyclic dependency graph rather than silently picking an order", () => {
    const a = requirement({ code: "cycle_a" });
    const b = requirement({ code: "cycle_b" });
    const cyclicDeps: RequirementDependencyEdge[] = [
      { requirementCode: "cycle_a", dependsOnCode: "cycle_b" },
      { requirementCode: "cycle_b", dependsOnCode: "cycle_a" },
    ];

    expect(() =>
      applicableRequirements(
        { categoryCode: null, cityMunicipalityCode: null },
        [a, b],
        cyclicDeps,
      ),
    ).toThrow(/cycle/i);
  });

  it("does not order against a dependency that is not itself applicable", () => {
    // A requirement whose dependency isn't applicable to this business
    // should not crash or hang -- there's simply nothing to order it after.
    const orphanDep: RequirementDependencyEdge[] = [
      { requirementCode: "dti_business_name_registration", dependsOnCode: "pasig_barangay_clearance" },
    ];
    const result = applicableRequirements(OTHER_CITY_FACTS, ALL_REQUIREMENTS, orphanDep);
    expect(result.map((r) => r.code)).toEqual(["dti_business_name_registration"]);
  });
});

describe("applicableRequirements / attachRequirementStatus — multi-parent convergence", () => {
  // M2 closure follow-up: every seeded LGU chain so far is single-parent
  // linear (A -> B -> C). Nothing in the seeded data exercises a
  // requirement with more than one incoming dependency edge. This fixture
  // is synthetic -- modeled on a real shape (a Fire Safety Certificate and
  // a Sanitary Permit both feeding an Occupancy Permit) -- to prove the
  // graph *implementation* already handles fan-in correctly, independent
  // of whether any seeded LGU happens to need it yet.
  const FIRE_SAFETY = requirement({ code: "fire_safety_certificate" });
  const SANITARY = requirement({ code: "sanitary_permit" });
  const OCCUPANCY = requirement({ code: "occupancy_permit" });

  const CONVERGING_DEPENDENCIES: RequirementDependencyEdge[] = [
    { requirementCode: "occupancy_permit", dependsOnCode: "fire_safety_certificate" },
    { requirementCode: "occupancy_permit", dependsOnCode: "sanitary_permit" },
  ];

  it("orders the convergent requirement after BOTH of its parents, regardless of catalogue order", () => {
    const shuffled = [OCCUPANCY, SANITARY, FIRE_SAFETY];
    const result = applicableRequirements(
      { categoryCode: null, cityMunicipalityCode: null },
      shuffled,
      CONVERGING_DEPENDENCIES,
    );
    const indexOf = (code: string) => result.findIndex((r) => r.code === code);

    expect(indexOf("fire_safety_certificate")).toBeLessThan(indexOf("occupancy_permit"));
    expect(indexOf("sanitary_permit")).toBeLessThan(indexOf("occupancy_permit"));
  });

  it("stays locked until BOTH parents are completed, listing only the outstanding one", () => {
    const ordered = applicableRequirements(
      { categoryCode: null, cityMunicipalityCode: null },
      [FIRE_SAFETY, SANITARY, OCCUPANCY],
      CONVERGING_DEPENDENCIES,
    );
    const statuses: RequirementStatusRecord[] = [
      statusRecord({ requirementCode: "fire_safety_certificate", status: "completed", completedAt: "2026-08-01" }),
    ];
    const withStatus = attachRequirementStatus(ordered, CONVERGING_DEPENDENCIES, statuses);

    const occupancy = withStatus.find((r) => r.requirement.code === "occupancy_permit");
    expect(occupancy?.locked).toBe(true);
    expect(occupancy?.blockedBy).toEqual(["sanitary_permit"]);
  });

  it("unlocks only once every parent is completed", () => {
    const ordered = applicableRequirements(
      { categoryCode: null, cityMunicipalityCode: null },
      [FIRE_SAFETY, SANITARY, OCCUPANCY],
      CONVERGING_DEPENDENCIES,
    );
    const statuses: RequirementStatusRecord[] = [
      statusRecord({ requirementCode: "fire_safety_certificate", status: "completed", completedAt: "2026-08-01" }),
      statusRecord({ requirementCode: "sanitary_permit", status: "completed", completedAt: "2026-08-02" }),
    ];
    const withStatus = attachRequirementStatus(ordered, CONVERGING_DEPENDENCIES, statuses);

    const occupancy = withStatus.find((r) => r.requirement.code === "occupancy_permit");
    expect(occupancy?.locked).toBe(false);
    expect(occupancy?.blockedBy).toEqual([]);
  });
});

describe("attachRequirementStatus — locking", () => {
  it("the first requirement in a fresh checklist is never locked", () => {
    const ordered = applicableRequirements(PASIG_FOOD_FACTS, ALL_REQUIREMENTS, ALL_DEPENDENCIES);
    const withStatus = attachRequirementStatus(ordered, ALL_DEPENDENCIES, []);
    expect(withStatus[0]?.locked).toBe(false);
    expect(withStatus[0]?.requirement.code).toBe("dti_business_name_registration");
  });

  it("a requirement is locked until every dependency is completed", () => {
    const ordered = applicableRequirements(PASIG_FOOD_FACTS, ALL_REQUIREMENTS, ALL_DEPENDENCIES);
    const statuses: RequirementStatusRecord[] = [
      statusRecord({ requirementCode: "dti_business_name_registration", status: "completed", completedAt: "2026-08-01" }),
    ];
    const withStatus = attachRequirementStatus(ordered, ALL_DEPENDENCIES, statuses);

    const barangay = withStatus.find((r) => r.requirement.code === "pasig_barangay_clearance");
    expect(barangay?.locked).toBe(false); // its only dependency (DTI) is completed

    const mayors = withStatus.find((r) => r.requirement.code === "pasig_mayors_business_permit");
    expect(mayors?.locked).toBe(true);
    expect(mayors?.blockedBy).toEqual(["pasig_barangay_clearance"]);
  });

  it("reports completedAt only for a completed requirement", () => {
    const ordered = applicableRequirements(PASIG_FOOD_FACTS, ALL_REQUIREMENTS, ALL_DEPENDENCIES);
    const statuses: RequirementStatusRecord[] = [
      statusRecord({ requirementCode: "dti_business_name_registration", status: "completed", completedAt: "2026-08-01" }),
    ];
    const withStatus = attachRequirementStatus(ordered, ALL_DEPENDENCIES, statuses);
    expect(withStatus[0]?.completedAt).toBe("2026-08-01");
    expect(withStatus[1]?.completedAt).toBeNull();
  });
});

describe("describeRequirementFee — never a guessed number", () => {
  it("states a research_required fee in words, never as an amount", () => {
    const described = describeRequirementFee(PASIG_BARANGAY);
    expect(described).toMatch(/not yet confirmed/i);
    expect(described).not.toMatch(/PHP\s*\d/);
  });

  it("states a known_by_scope fee using its notes, not a bare number", () => {
    expect(describeRequirementFee(DTI)).toMatch(/depending on scope|PHP 200/);
  });

  it("states a known_fixed fee as a plain amount", () => {
    const fixed = requirement({ code: "fixed_fee_example", feeStatus: "known_fixed", feePhp: 250 });
    expect(describeRequirementFee(fixed)).toBe("PHP 250.00.");
  });
});

describe("buildRequirementActions", () => {
  it("returns the single earliest incomplete, unlocked requirement", () => {
    const ordered = applicableRequirements(PASIG_FOOD_FACTS, ALL_REQUIREMENTS, ALL_DEPENDENCIES);
    const withStatus = attachRequirementStatus(ordered, ALL_DEPENDENCIES, []);
    const actions = buildRequirementActions("biz-1", withStatus);

    expect(actions).toHaveLength(1);
    expect(actions[0]?.id).toBe("requirement.dti_business_name_registration");
    expect(actions[0]?.priority).toBe("now");
  });

  it("returns nothing once every applicable requirement is completed", () => {
    const ordered = applicableRequirements(OTHER_CITY_FACTS, ALL_REQUIREMENTS, ALL_DEPENDENCIES);
    const statuses: RequirementStatusRecord[] = [
      statusRecord({ requirementCode: "dti_business_name_registration", status: "completed", completedAt: "2026-08-01" }),
    ];
    const withStatus = attachRequirementStatus(ordered, ALL_DEPENDENCIES, statuses);
    expect(buildRequirementActions("biz-1", withStatus)).toEqual([]);
  });

  it("returns nothing when no requirements were passed at all", () => {
    expect(buildRequirementActions("biz-1", [])).toEqual([]);
  });

  it("never states a requirement as mandatory ('you must'), and always cites a source", () => {
    const ordered = applicableRequirements(PASIG_FOOD_FACTS, ALL_REQUIREMENTS, ALL_DEPENDENCIES);
    const withStatus = attachRequirementStatus(ordered, ALL_DEPENDENCIES, []);
    const [action] = buildRequirementActions("biz-1", withStatus);

    expect(action).toBeDefined();
    expect(`${action!.title} ${action!.reason} ${action!.nextAction}`).not.toMatch(
      /\byou must\b|\bis required\b|\bmandatory\b/i,
    );
    expect(action!.sourceRefs.length).toBeGreaterThan(0);
    expect(action!.requiresConfirmation).toBe(true);
  });

  it("carries a research_required fee honestly into the dashboard reason text", () => {
    // DTI is first from a blank slate, so complete it to surface the
    // barangay clearance (a research_required fee) as the next action.
    const ordered = applicableRequirements(PASIG_FOOD_FACTS, ALL_REQUIREMENTS, ALL_DEPENDENCIES);
    const statuses: RequirementStatusRecord[] = [
      statusRecord({ requirementCode: "dti_business_name_registration", status: "completed", completedAt: "2026-08-01" }),
    ];
    const withStatus = attachRequirementStatus(ordered, ALL_DEPENDENCIES, statuses);
    const [action] = buildRequirementActions("biz-1", withStatus);

    expect(action?.id).toBe("requirement.pasig_barangay_clearance");
    expect(action?.reason).toMatch(/not yet confirmed/i);
    expect(action?.reason).not.toMatch(/PHP\s*\d/);
  });
});

describe("assessReadiness — local_requirements integrates the graph", () => {
  function facts(requirementFacts: { categoryCode: string; cityMunicipalityCode: string }): BusinessFacts {
    return {
      businessId: "biz-1",
      name: "Juan's Lugawan",
      activity: { description: "karinderya", detectedLanguage: "fil" },
      classification: {
        categoryCode: requirementFacts.categoryCode,
        categorySource: "rule_suggested",
        categoryConfirmedAt: "2026-08-20T00:00:00Z",
        psicStatus: "awaiting_reference_data",
        psicCode: null,
        psicConfirmedAt: null,
      },
      location: {
        rawInput: "Pasig City",
        regionCode: "1300000000",
        provinceCode: null,
        cityMunicipalityCode: requirementFacts.cityMunicipalityCode,
        barangayCode: null,
        barangayText: null,
        resolutionStatus: "resolved",
        barangayResolutionStatus: "reference_unavailable",
        confirmedAt: "2026-08-20T00:00:00Z",
      },
      state: {
        lifecycle: "operating",
        registration: "not_registered",
        hasDtiOrSecRegistration: "no",
        hasMayorsPermit: "no",
        hasBirRegistration: "no",
        hasEmployees: "no",
        version: 1,
        onboardingCompletedAt: "2026-08-20T00:00:00Z",
      },
    };
  }

  it("stays UNKNOWN when only the national DTI item applies (no local requirements)", () => {
    const ordered = applicableRequirements(OTHER_CITY_FACTS, ALL_REQUIREMENTS, ALL_DEPENDENCIES);
    const withStatus = attachRequirementStatus(ordered, ALL_DEPENDENCIES, []);
    const readiness = assessReadiness(facts(OTHER_CITY_FACTS), withStatus);
    const local = readiness.dimensions.find((d) => d.key === "local_requirements");
    expect(local?.level).toBe("unknown");
  });

  it("reports not_started when local requirements apply but nothing has begun", () => {
    const ordered = applicableRequirements(PASIG_FOOD_FACTS, ALL_REQUIREMENTS, ALL_DEPENDENCIES);
    const withStatus = attachRequirementStatus(ordered, ALL_DEPENDENCIES, []);
    const readiness = assessReadiness(facts(PASIG_FOOD_FACTS), withStatus);
    const local = readiness.dimensions.find((d) => d.key === "local_requirements");
    expect(local?.level).toBe("not_started");
  });

  it("reports in_progress once at least one local requirement is completed but not all", () => {
    const ordered = applicableRequirements(PASIG_FOOD_FACTS, ALL_REQUIREMENTS, ALL_DEPENDENCIES);
    const statuses: RequirementStatusRecord[] = [
      statusRecord({ requirementCode: "dti_business_name_registration", status: "completed", completedAt: "2026-08-01" }),
      statusRecord({ requirementCode: "pasig_barangay_clearance", status: "completed", completedAt: "2026-08-02" }),
    ];
    const withStatus = attachRequirementStatus(ordered, ALL_DEPENDENCIES, statuses);
    const readiness = assessReadiness(facts(PASIG_FOOD_FACTS), withStatus);
    const local = readiness.dimensions.find((d) => d.key === "local_requirements");
    // DTI is national and excluded from this count; only 1 of 3 local items
    // (barangay, mayor's, sanitary) is done.
    expect(local?.level).toBe("in_progress");
    expect(local?.detail).toMatch(/1 of 3/);
  });

  it("reports ready when every local requirement is completed", () => {
    const ordered = applicableRequirements(PASIG_FOOD_FACTS, ALL_REQUIREMENTS, ALL_DEPENDENCIES);
    const statuses: RequirementStatusRecord[] = ALL_REQUIREMENTS.map((r) =>
      statusRecord({ requirementCode: r.code, status: "completed", completedAt: "2026-08-01" }),
    );
    const withStatus = attachRequirementStatus(ordered, ALL_DEPENDENCIES, statuses);
    const readiness = assessReadiness(facts(PASIG_FOOD_FACTS), withStatus);
    const local = readiness.dimensions.find((d) => d.key === "local_requirements");
    expect(local?.level).toBe("ready");
  });

  it("never introduces a numeric score anywhere in the output", () => {
    const ordered = applicableRequirements(PASIG_FOOD_FACTS, ALL_REQUIREMENTS, ALL_DEPENDENCIES);
    const withStatus = attachRequirementStatus(ordered, ALL_DEPENDENCIES, []);
    const readiness = assessReadiness(facts(PASIG_FOOD_FACTS), withStatus);
    expect(JSON.stringify(readiness)).not.toMatch(/"score"|"percent"|"percentage"/i);
  });
});
