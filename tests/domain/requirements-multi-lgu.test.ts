import { describe, expect, it } from "vitest";

import { applicableRequirements } from "@/domain/requirements/graph";
import { describeRequirementFee } from "@/domain/requirements/actions";
import type { Requirement, RequirementDependencyEdge } from "@/domain/requirements/types";

/**
 * M2 extension: does the requirement graph architecture generalise across
 * LGUs without changes, or does adding real Makati/Mandaluyong/QC data
 * expose a gap?
 *
 * These tests build a fixture that mirrors the real seeded catalogue --
 * DTI plus three requirements per LGU, forming four independent chains that
 * all share DTI as their one common root -- and assert the SAME pure
 * functions used for Pasig (tests/domain/requirements.test.ts) behave
 * correctly for Makati and Mandaluyong too, with no LGU-specific branches
 * anywhere in src/domain/requirements.
 */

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

const DTI = requirement({ code: "dti_business_name_registration" });

const PASIG_CODE = "1381200000";
const MAKATI_CODE = "1380300000";
const MANDALUYONG_CODE = "1380500000";
const QC_CODE = "1381300000";
const FOOD_CATEGORIES = ["carinderia_eatery", "restaurant_cafe", "catering", "food_home_based", "food_processing"];

function lguChain(prefix: string, municipalityCode: string) {
  return [
    requirement({
      code: `${prefix}_barangay_clearance`,
      appliesMunicipalityCodes: [municipalityCode],
      feeStatus: "research_required",
      feePhp: null,
    }),
    requirement({
      code: `${prefix}_mayors_business_permit`,
      appliesMunicipalityCodes: [municipalityCode],
      feeStatus: "research_required",
      feePhp: null,
    }),
    requirement({
      code: `${prefix}_sanitary_health_permit`,
      appliesActivityCategories: FOOD_CATEGORIES,
      appliesMunicipalityCodes: [municipalityCode],
      feeStatus: "research_required",
      feePhp: null,
    }),
  ];
}

const PASIG = lguChain("pasig", PASIG_CODE);
const MAKATI = lguChain("makati", MAKATI_CODE);
const MANDALUYONG = lguChain("mandaluyong", MANDALUYONG_CODE);
const QC = lguChain("qc", QC_CODE);

const ALL_REQUIREMENTS = [DTI, ...PASIG, ...MAKATI, ...MANDALUYONG, ...QC];

function chainDependencies(prefix: string): RequirementDependencyEdge[] {
  return [
    { requirementCode: `${prefix}_barangay_clearance`, dependsOnCode: "dti_business_name_registration" },
    { requirementCode: `${prefix}_mayors_business_permit`, dependsOnCode: `${prefix}_barangay_clearance` },
    { requirementCode: `${prefix}_sanitary_health_permit`, dependsOnCode: `${prefix}_mayors_business_permit` },
  ];
}

const ALL_DEPENDENCIES = [
  ...chainDependencies("pasig"),
  ...chainDependencies("makati"),
  ...chainDependencies("mandaluyong"),
  ...chainDependencies("qc"),
];

describe("applicableRequirements — Makati", () => {
  it("returns DTI + exactly the 3 Makati-coded requirements for a Makati food business", () => {
    const result = applicableRequirements(
      { categoryCode: "restaurant_cafe", cityMunicipalityCode: MAKATI_CODE },
      ALL_REQUIREMENTS,
      ALL_DEPENDENCIES,
    );
    expect(result.map((r) => r.code)).toEqual([
      "dti_business_name_registration",
      "makati_barangay_clearance",
      "makati_mayors_business_permit",
      "makati_sanitary_health_permit",
    ]);
  });

  it("never returns a Pasig, Mandaluyong, or QC code for a Makati business", () => {
    const result = applicableRequirements(
      { categoryCode: "restaurant_cafe", cityMunicipalityCode: MAKATI_CODE },
      ALL_REQUIREMENTS,
      ALL_DEPENDENCIES,
    );
    const codes = result.map((r) => r.code);
    expect(codes.some((c) => c.startsWith("pasig_"))).toBe(false);
    expect(codes.some((c) => c.startsWith("mandaluyong_"))).toBe(false);
    expect(codes.some((c) => c.startsWith("qc_"))).toBe(false);
  });

  it("drops Makati's sanitary permit for a non-food Makati business, keeps the rest", () => {
    const result = applicableRequirements(
      { categoryCode: "retail_store", cityMunicipalityCode: MAKATI_CODE },
      ALL_REQUIREMENTS,
      ALL_DEPENDENCIES,
    );
    expect(result.map((r) => r.code)).toEqual([
      "dti_business_name_registration",
      "makati_barangay_clearance",
      "makati_mayors_business_permit",
    ]);
  });
});

describe("applicableRequirements — Mandaluyong", () => {
  it("returns DTI + exactly the 3 Mandaluyong-coded requirements for a Mandaluyong food business", () => {
    const result = applicableRequirements(
      { categoryCode: "carinderia_eatery", cityMunicipalityCode: MANDALUYONG_CODE },
      ALL_REQUIREMENTS,
      ALL_DEPENDENCIES,
    );
    expect(result.map((r) => r.code)).toEqual([
      "dti_business_name_registration",
      "mandaluyong_barangay_clearance",
      "mandaluyong_mayors_business_permit",
      "mandaluyong_sanitary_health_permit",
    ]);
  });

  it("never returns another LGU's code for a Mandaluyong business", () => {
    const result = applicableRequirements(
      { categoryCode: "carinderia_eatery", cityMunicipalityCode: MANDALUYONG_CODE },
      ALL_REQUIREMENTS,
      ALL_DEPENDENCIES,
    );
    const codes = result.map((r) => r.code);
    expect(codes.some((c) => c.startsWith("pasig_") || c.startsWith("makati_") || c.startsWith("qc_"))).toBe(
      false,
    );
  });
});

describe("applicableRequirements — Quezon City (stretch)", () => {
  it("returns DTI + exactly the 3 QC-coded requirements for a QC food business", () => {
    const result = applicableRequirements(
      { categoryCode: "food_home_based", cityMunicipalityCode: QC_CODE },
      ALL_REQUIREMENTS,
      ALL_DEPENDENCIES,
    );
    expect(result.map((r) => r.code)).toEqual([
      "dti_business_name_registration",
      "qc_barangay_clearance",
      "qc_mayors_business_permit",
      "qc_sanitary_health_permit",
    ]);
  });
});

describe("applicableRequirements — an LGU with no seeded data at all", () => {
  it("still returns the nationally-applicable DTI item, never a crash, never a bare empty list mistaken for 'nothing needed'", () => {
    // Taguig has no requirements seeded anywhere in this fixture.
    const result = applicableRequirements(
      { categoryCode: "restaurant_cafe", cityMunicipalityCode: "1381600000" },
      ALL_REQUIREMENTS,
      ALL_DEPENDENCIES,
    );
    expect(result.map((r) => r.code)).toEqual(["dti_business_name_registration"]);
  });
});

describe("cross-LGU structural integrity", () => {
  it("no dependency edge crosses between two different LGUs' chains", () => {
    const lguPrefixOf = (code: string): string | null => {
      const match = /^(pasig|makati|mandaluyong|qc)_/.exec(code);
      return match ? match[1]! : null;
    };

    for (const edge of ALL_DEPENDENCIES) {
      const fromLgu = lguPrefixOf(edge.requirementCode);
      const toLgu = lguPrefixOf(edge.dependsOnCode);
      // DTI (toLgu === null) is the one legitimate shared root; any edge
      // between two DIFFERENT non-null LGU prefixes would be a data bug.
      if (fromLgu !== null && toLgu !== null) {
        expect(fromLgu).toBe(toLgu);
      }
    }
  });

  it("running all four LGUs through the same ordering function never throws (no accidental cross-chain cycle)", () => {
    for (const code of [PASIG_CODE, MAKATI_CODE, MANDALUYONG_CODE, QC_CODE]) {
      expect(() =>
        applicableRequirements(
          { categoryCode: "restaurant_cafe", cityMunicipalityCode: code },
          ALL_REQUIREMENTS,
          ALL_DEPENDENCIES,
        ),
      ).not.toThrow();
    }
  });

  it("every non-DTI requirement in the fixture is scoped to exactly one municipality", () => {
    // A structural sanity check mirroring the database test's source_url
    // check: nothing here should have accidentally been seeded as
    // multi-city or nationwide when it was meant to be LGU-specific.
    for (const req of [...PASIG, ...MAKATI, ...MANDALUYONG, ...QC]) {
      expect(req.appliesMunicipalityCodes).toHaveLength(1);
    }
  });
});

describe("describeRequirementFee — honesty holds across all LGUs", () => {
  it("never renders a bare number for any research_required LGU requirement", () => {
    for (const req of [...MAKATI, ...MANDALUYONG, ...QC]) {
      const described = describeRequirementFee(req);
      expect(described).toMatch(/not yet confirmed/i);
      expect(described).not.toMatch(/PHP\s*\d/);
    }
  });
});
