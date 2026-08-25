import { describe, expect, it } from "vitest";

import { buildActions } from "@/domain/actions/actions";
import { assessReadiness } from "@/domain/readiness/readiness";
import type { BusinessFacts } from "@/domain/types";
import type { StockItemRecord } from "@/domain/operations/types";

/**
 * Readiness and next actions are what the owner actually reads. These tests
 * guard three promises the product makes:
 *
 *   1. UNKNOWN is reported as UNKNOWN, never as zero and never as "compliant";
 *   2. no action appears that the domain layer did not produce;
 *   3. no action asserts a regulatory requirement in slice M1.
 */

function facts(overrides: Partial<BusinessFacts> = {}): BusinessFacts {
  return {
    businessId: "11111111-1111-1111-1111-111111111111",
    name: "Juan's Lugawan",
    activity: null,
    classification: null,
    location: null,
    state: {
      lifecycle: "preparing",
      registration: "unknown",
      hasDtiOrSecRegistration: "unknown",
      hasMayorsPermit: "unknown",
      hasBirRegistration: "unknown",
      hasEmployees: "unknown",
      version: 1,
      onboardingCompletedAt: null,
    },
    ...overrides,
  };
}

const COMPLETE: BusinessFacts = facts({
  activity: { description: "Karinderya sa kanto", detectedLanguage: "fil" },
  classification: {
    categoryCode: "carinderia_eatery",
    categorySource: "rule_suggested",
    categoryConfirmedAt: "2026-08-21T00:00:00Z",
    psicStatus: "awaiting_reference_data",
    psicCode: null,
    psicConfirmedAt: null,
  },
  location: {
    rawInput: "Cabanatuan City",
    regionCode: "0300000000",
    provinceCode: "0304900000",
    cityMunicipalityCode: "0304905000",
    barangayCode: null,
    barangayText: "San Isidro",
    resolutionStatus: "resolved",
    barangayResolutionStatus: "reference_unavailable",
    confirmedAt: "2026-08-21T00:00:00Z",
  },
  state: {
    lifecycle: "operating",
    registration: "not_registered",
    hasDtiOrSecRegistration: "no",
    hasMayorsPermit: "no",
    hasBirRegistration: "no",
    hasEmployees: "no",
    version: 2,
    onboardingCompletedAt: "2026-08-21T00:00:00Z",
  },
});

describe("assessReadiness — no invented certainty", () => {
  it("reports UNKNOWN for registration when nothing has been answered", () => {
    const readiness = assessReadiness(facts());
    const registration = readiness.dimensions.find((d) => d.key === "registration");
    expect(registration?.level).toBe("unknown");
    // The missing facts must be named, not merely implied.
    expect(registration?.missing.length).toBeGreaterThan(0);
  });

  it("never produces a numeric score anywhere in its output", () => {
    // A percentage would imply the product had surveyed every obligation.
    const readiness = assessReadiness(COMPLETE);
    const serialized = JSON.stringify(readiness);
    expect(serialized).not.toMatch(/"score"|"percent"|"percentage"/i);
    expect(readiness.headline).not.toMatch(/\d+\s?%/);
  });

  it("keeps local_requirements UNKNOWN even with a confirmed location", () => {
    // The product carries no verified LGU requirement data. Reporting
    // "ready" or an empty checklist would read as "nothing is required".
    const readiness = assessReadiness(COMPLETE);
    const local = readiness.dimensions.find((d) => d.key === "local_requirements");
    expect(local?.level).toBe("unknown");
  });

  it("reports location as almost_ready while the barangay is unmatched", () => {
    const readiness = assessReadiness(COMPLETE);
    const location = readiness.dimensions.find((d) => d.key === "location");
    expect(location?.level).toBe("almost_ready");
    expect(location?.missing).toContain("Official barangay code");
  });

  it("treats an owner's claim of registration as needs_review, not ready", () => {
    const claimed = facts({
      ...COMPLETE,
      state: {
        ...COMPLETE.state,
        registration: "registered",
        hasDtiOrSecRegistration: "yes",
        hasMayorsPermit: "yes",
        hasBirRegistration: "yes",
      },
    });

    const registration = assessReadiness(claimed).dimensions.find(
      (d) => d.key === "registration",
    );
    // e-NegosyoPH has seen no documents. "Ready" would be a verification
    // claim it has no basis for.
    expect(registration?.level).toBe("needs_review");
    expect(registration?.detail).toMatch(/not a verification|your statement/i);
  });

  it("gives every dimension a plain-language detail", () => {
    for (const dimension of assessReadiness(facts()).dimensions) {
      expect(dimension.detail.length).toBeGreaterThan(10);
    }
  });
});

describe("buildActions — completing the picture first", () => {
  it("asks for the activity before anything else on a brand-new business", () => {
    const actions = buildActions(facts());
    expect(actions[0]?.id).toBe("activity.describe");
  });

  it("orders actions by priority and keeps that order stable", () => {
    const actions = buildActions(COMPLETE);
    const rank = { now: 0, soon: 1, later: 2 } as const;
    const ranks = actions.map((a) => rank[a.priority]);
    expect([...ranks]).toEqual([...ranks].sort((a, b) => a - b));
    expect(buildActions(COMPLETE)).toEqual(actions);
  });

  it("gives every action a reason, a next step, and an actor", () => {
    for (const action of [...buildActions(facts()), ...buildActions(COMPLETE)]) {
      expect(action.reason.length).toBeGreaterThan(10);
      expect(action.nextAction.length).toBeGreaterThan(0);
      expect(action.authorizedActors.length).toBeGreaterThan(0);
    }
  });

  it("carries the business id on every action", () => {
    for (const action of buildActions(COMPLETE)) {
      expect(action.businessId).toBe(COMPLETE.businessId);
    }
  });
});

describe("buildActions — the AI/authority boundary", () => {
  it("never claims a requirement applies", () => {
    // Slice M1 has no verified requirement data. Any wording that asserts
    // an obligation would be a regulatory claim the product cannot support.
    const forbidden = /\byou must\b|\bis required\b|\byou are required\b|\bmandatory\b/i;
    for (const action of buildActions(COMPLETE)) {
      expect(`${action.title} ${action.reason} ${action.nextAction}`).not.toMatch(forbidden);
    }
  });

  it("marks registration pointers as requiring confirmation", () => {
    const registrationActions = buildActions(COMPLETE).filter(
      (a) => a.domain === "registration",
    );
    expect(registrationActions.length).toBeGreaterThan(0);
    for (const action of registrationActions) {
      expect(action.requiresConfirmation).toBe(true);
      // Naming an agency requires citing where that came from.
      expect(action.sourceRefs.length).toBeGreaterThan(0);
    }
  });

  it("says out loud that LGU requirements are not known", () => {
    const permit = buildActions(COMPLETE).find((a) => a.id === "registration.local_permit");
    expect(permit?.reason).toMatch(/does not yet carry verified requirement data/i);
    expect(permit?.missingData.join(" ")).toMatch(/verified LGU requirement data/i);
  });

  it("does not emit registration pointers before the profile is complete", () => {
    // Pointing someone at the BIR before knowing what they do or where they
    // are would be noise, not guidance.
    const ids = buildActions(facts()).map((a) => a.id);
    expect(ids).not.toContain("registration.bir");
    expect(ids).not.toContain("registration.local_permit");
  });
});

describe("buildActions — adaptive to answers", () => {
  it("stops asking the journey questions once they are answered", () => {
    const ids = buildActions(COMPLETE).map((a) => a.id);
    expect(ids).not.toContain("state.answer_questions");
  });

  it("emits no registration pointer for facts answered yes", () => {
    const registered = facts({
      ...COMPLETE,
      state: {
        ...COMPLETE.state,
        registration: "registered",
        hasDtiOrSecRegistration: "yes",
        hasMayorsPermit: "yes",
        hasBirRegistration: "yes",
      },
    });

    const ids = buildActions(registered).map((a) => a.id);
    expect(ids).not.toContain("registration.bir");
    expect(ids).not.toContain("registration.business_name");
    // Something must still be offered rather than an empty screen.
    expect(ids).toContain("review.profile");
  });
});

function stockItem(overrides: Partial<StockItemRecord> = {}): StockItemRecord {
  return {
    businessId: COMPLETE.businessId,
    itemName: "Cooking oil",
    currentQuantity: null,
    minimumQuantity: null,
    supplierName: null,
    supplierLeadTimeDays: null,
    version: 1,
    ...overrides,
  };
}

describe("assessReadiness — operations (stock)", () => {
  it("reports UNKNOWN, not not_started, when stock has never been loaded", () => {
    const readiness = assessReadiness(COMPLETE);
    const operations = readiness.dimensions.find((d) => d.key === "operations");
    expect(operations?.level).toBe("unknown");
  });

  it("does not let an untouched stock dimension count toward the headline's unknown tally", () => {
    const readiness = assessReadiness(COMPLETE, [], null, { items: [] });
    expect(readiness.headline).not.toMatch(/we still need/i);
  });

  it("reports needs_attention when a tracked item is low", () => {
    const readiness = assessReadiness(COMPLETE, [], null, {
      items: [stockItem({ currentQuantity: 2, minimumQuantity: 10 })],
    });
    const operations = readiness.dimensions.find((d) => d.key === "operations");
    expect(operations?.level).toBe("needs_attention");
  });

  it("reports ready when every tracked item is above its minimum", () => {
    const readiness = assessReadiness(COMPLETE, [], null, {
      items: [stockItem({ currentQuantity: 25, minimumQuantity: 10 })],
    });
    const operations = readiness.dimensions.find((d) => d.key === "operations");
    expect(operations?.level).toBe("ready");
  });
});

describe("buildActions — operations (stock)", () => {
  it("does not add a stock action when stockItems was never passed (not yet loaded)", () => {
    const ids = buildActions(COMPLETE).map((a) => a.id);
    expect(ids).not.toContain("stock.track_item");
  });

  it("surfaces '<n> items are running low' as a next-action once stock is loaded", () => {
    const items = [
      stockItem({ itemName: "Cooking oil", currentQuantity: 1, minimumQuantity: 10 }),
      stockItem({ itemName: "Rice", currentQuantity: 2, minimumQuantity: 20 }),
      stockItem({ itemName: "Sugar", currentQuantity: 1, minimumQuantity: 5 }),
    ];
    const actions = buildActions(COMPLETE, [], null, items);
    const stockAction = actions.find((a) => a.id === "stock.attention");
    expect(stockAction?.title).toBe("3 items are running low");
    expect(stockAction?.domain).toBe("operations");
  });

  it("carries the business id and route on the stock action", () => {
    const actions = buildActions(
      COMPLETE,
      [],
      null,
      [stockItem({ currentQuantity: 1, minimumQuantity: 10 })],
    );
    const stockAction = actions.find((a) => a.id === "stock.attention");
    expect(stockAction?.businessId).toBe(COMPLETE.businessId);
    expect(stockAction?.route).toBe("/business/stock");
  });
});
