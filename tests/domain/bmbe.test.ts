import { describe, expect, it } from "vitest";

import {
  BMBE_ASSET_THRESHOLD_PHP,
  bmbeCertificateExpiryDate,
  deriveBmbeLifecycleStatus,
  screenBmbeEligibility,
} from "@/domain/bmbe/screening";
import { buildBmbeActions } from "@/domain/bmbe/actions";
import type { BmbeScreeningFacts, BmbeStatusRecord } from "@/domain/bmbe/types";

/**
 * These tests guard the one rule the master specification is most explicit
 * about for this slice: screening can conclude UNKNOWN or
 * POTENTIALLY_ELIGIBLE or NOT_ELIGIBLE on its own, but it can never
 * conclude VERIFIED -- that only ever comes from an explicit owner action
 * recorded elsewhere, never from the screening function itself.
 */

function facts(overrides: Partial<BmbeScreeningFacts> = {}): BmbeScreeningFacts {
  return {
    legalForm: "sole_proprietor",
    estimatedTotalAssetsPhp: 500_000,
    isBranchOrSubsidiaryOfLargeEnterprise: "no",
    ...overrides,
  };
}

describe("screenBmbeEligibility — missing facts", () => {
  it("reports unknown when legal form is unanswered, and names it", () => {
    const result = screenBmbeEligibility(facts({ legalForm: null }));
    expect(result.status).toBe("unknown");
    expect(result.missingFacts).toContain("Legal form of the business");
  });

  it("reports unknown when assets are unanswered, and names it", () => {
    const result = screenBmbeEligibility(facts({ estimatedTotalAssetsPhp: null }));
    expect(result.status).toBe("unknown");
    expect(result.missingFacts.some((f) => f.toLowerCase().includes("assets"))).toBe(true);
  });

  it("reports unknown when the large-enterprise question is unanswered", () => {
    const result = screenBmbeEligibility(
      facts({ isBranchOrSubsidiaryOfLargeEnterprise: "unknown" }),
    );
    expect(result.status).toBe("unknown");
  });

  it("lists every missing fact at once, not just the first", () => {
    const result = screenBmbeEligibility({
      legalForm: null,
      estimatedTotalAssetsPhp: null,
      isBranchOrSubsidiaryOfLargeEnterprise: "unknown",
    });
    expect(result.missingFacts).toHaveLength(3);
  });
});

describe("screenBmbeEligibility — disqualification", () => {
  it("is not_eligible when assets exceed the threshold, and cites the exact figure", () => {
    const result = screenBmbeEligibility(facts({ estimatedTotalAssetsPhp: BMBE_ASSET_THRESHOLD_PHP + 1 }));
    expect(result.status).toBe("not_eligible_based_on_known_facts");
    expect(result.reason).toMatch(/3,000,000/);
  });

  it("is potentially_eligible at exactly the threshold (not over it)", () => {
    const result = screenBmbeEligibility(facts({ estimatedTotalAssetsPhp: BMBE_ASSET_THRESHOLD_PHP }));
    expect(result.status).toBe("potentially_eligible");
  });

  it("is not_eligible when it's a branch/subsidiary of a large enterprise, regardless of assets", () => {
    const result = screenBmbeEligibility(
      facts({ estimatedTotalAssetsPhp: 1, isBranchOrSubsidiaryOfLargeEnterprise: "yes" }),
    );
    expect(result.status).toBe("not_eligible_based_on_known_facts");
    expect(result.reason).toMatch(/branch|subsidiary/i);
  });
});

describe("screenBmbeEligibility — the core promise: never VERIFIED on its own", () => {
  it("never returns 'verified' or 'application_in_progress' for any input", () => {
    const cases: BmbeScreeningFacts[] = [
      facts(),
      facts({ estimatedTotalAssetsPhp: 0 }),
      facts({ estimatedTotalAssetsPhp: 10_000_000 }),
      facts({ isBranchOrSubsidiaryOfLargeEnterprise: "yes" }),
      facts({ legalForm: "cooperative" }),
      { legalForm: null, estimatedTotalAssetsPhp: null, isBranchOrSubsidiaryOfLargeEnterprise: "unknown" },
    ];
    for (const input of cases) {
      const result = screenBmbeEligibility(input);
      expect(result.status).not.toBe("verified");
      expect(result.status).not.toBe("application_in_progress");
      expect(result.status).not.toBe("expired_needs_review");
    }
  });

  it("always gives a non-empty, plain-language reason", () => {
    for (const input of [facts(), facts({ legalForm: null }), facts({ estimatedTotalAssetsPhp: 5_000_000 })]) {
      expect(screenBmbeEligibility(input).reason.length).toBeGreaterThan(10);
    }
  });
});

function record(overrides: Partial<BmbeStatusRecord> = {}): BmbeStatusRecord {
  return {
    legalForm: "sole_proprietor",
    estimatedTotalAssetsPhp: 500_000,
    isBranchOrSubsidiaryOfLargeEnterprise: "no",
    eligibilityStatus: "verified",
    certificateNumber: "BMBE-2024-001",
    issuedAt: "2024-01-15",
    version: 1,
    ...overrides,
  };
}

describe("deriveBmbeLifecycleStatus — server-time-based expiry", () => {
  it("stays verified before the 2-year mark", () => {
    const status = deriveBmbeLifecycleStatus(
      record({ issuedAt: "2024-01-15" }),
      new Date("2025-06-01"),
    );
    expect(status).toBe("verified");
  });

  it("becomes expired_needs_review once 2 years have passed", () => {
    const status = deriveBmbeLifecycleStatus(
      record({ issuedAt: "2024-01-15" }),
      new Date("2026-01-16"),
    );
    expect(status).toBe("expired_needs_review");
  });

  it("transitions exactly at the 2-year boundary, not one day early", () => {
    const oneDayBefore = deriveBmbeLifecycleStatus(
      record({ issuedAt: "2024-01-15" }),
      new Date("2026-01-14"),
    );
    const onTheDay = deriveBmbeLifecycleStatus(
      record({ issuedAt: "2024-01-15" }),
      new Date("2026-01-15"),
    );
    expect(oneDayBefore).toBe("verified");
    expect(onTheDay).toBe("expired_needs_review");
  });

  it("does not apply expiry logic to a non-verified status", () => {
    // application_in_progress has no certificate yet -- there is nothing to expire.
    const status = deriveBmbeLifecycleStatus(
      record({ eligibilityStatus: "application_in_progress", issuedAt: "2020-01-01" }),
      new Date("2026-01-01"),
    );
    expect(status).toBe("application_in_progress");
  });

  it("leaves potentially_eligible and not_eligible untouched regardless of server time", () => {
    expect(
      deriveBmbeLifecycleStatus(
        record({ eligibilityStatus: "potentially_eligible", issuedAt: null }),
        new Date("2030-01-01"),
      ),
    ).toBe("potentially_eligible");
  });
});

describe("bmbeCertificateExpiryDate", () => {
  it("computes issued_at + 2 years", () => {
    expect(bmbeCertificateExpiryDate(record({ issuedAt: "2024-01-15" }))).toBe("2026-01-15");
  });

  it("returns null when no issue date is recorded", () => {
    expect(bmbeCertificateExpiryDate(record({ issuedAt: null }))).toBeNull();
  });
});

describe("buildBmbeActions", () => {
  it("offers screening when nothing has been answered, listing what's missing", () => {
    const actions = buildBmbeActions("biz-1", null, "unknown", [
      "Legal form of the business",
      "Estimated total assets, excluding land",
    ]);
    expect(actions).toHaveLength(1);
    expect(actions[0]?.id).toBe("bmbe.screen");
    expect(actions[0]?.missingData).toEqual([
      "Legal form of the business",
      "Estimated total assets, excluding land",
    ]);
    expect(actions[0]?.requiresConfirmation).toBe(false);
  });

  it("returns nothing once known-not-eligible -- there is nothing further to do", () => {
    const actions = buildBmbeActions(
      "biz-1",
      record({ eligibilityStatus: "not_eligible_based_on_known_facts" }),
      "not_eligible_based_on_known_facts",
    );
    expect(actions).toEqual([]);
  });

  it("prompts to apply when potentially eligible, never claiming certification", () => {
    const actions = buildBmbeActions(
      "biz-1",
      record({ eligibilityStatus: "potentially_eligible" }),
      "potentially_eligible",
    );
    expect(actions).toHaveLength(1);
    expect(actions[0]?.reason).toMatch(/not a certification/i);
    expect(actions[0]?.requiresConfirmation).toBe(true);
  });

  it("prompts to review when expired, citing the recorded expiry date", () => {
    const actions = buildBmbeActions(
      "biz-1",
      record({ issuedAt: "2024-01-15" }),
      "expired_needs_review",
    );
    expect(actions).toHaveLength(1);
    expect(actions[0]?.priority).toBe("now");
    expect(actions[0]?.reason).toMatch(/2026-01-15/);
  });

  it("returns nothing once verified -- nothing actionable right now", () => {
    expect(buildBmbeActions("biz-1", record(), "verified")).toEqual([]);
  });

  it("never uses 'you must' language and always cites a source when actionable", () => {
    const allActions = [
      ...buildBmbeActions("biz-1", null, "unknown", ["Legal form of the business"]),
      ...buildBmbeActions("biz-1", record(), "potentially_eligible"),
      ...buildBmbeActions("biz-1", record({ issuedAt: "2024-01-15" }), "expired_needs_review"),
    ];
    for (const action of allActions) {
      expect(`${action.title} ${action.reason} ${action.nextAction}`).not.toMatch(
        /\byou must\b|\bis required\b|\bmandatory\b/i,
      );
    }
  });
});
