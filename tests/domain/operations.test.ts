import { describe, expect, it } from "vitest";

import { assessStockAttention } from "@/domain/operations/stock";
import type { StockItemFacts } from "@/domain/operations/types";

/**
 * These tests guard the two promises src/domain/operations/stock.ts makes:
 *
 *   1. a missing current quantity or minimum always yields 'unknown', with
 *      the specific missing fact(s) named -- never a guess;
 *   2. 'low' vs 'ok' is decided by current vs. minimum ONLY -- supplier
 *      facts are carried through untouched and never influence the level,
 *      because this slice has no basis to compute a reorder quantity.
 */

function facts(overrides: Partial<StockItemFacts> = {}): StockItemFacts {
  return {
    currentQuantity: null,
    minimumQuantity: null,
    supplierName: null,
    supplierLeadTimeDays: null,
    ...overrides,
  };
}

describe("assessStockAttention — missing facts", () => {
  it("is unknown with both facts missing, naming both", () => {
    const result = assessStockAttention(facts());
    expect(result.level).toBe("unknown");
    expect(result.missingFacts).toEqual([
      "Current quantity on hand",
      "Minimum quantity you want to keep on hand (or your expected need)",
    ]);
  });

  it("is unknown when only current quantity is missing", () => {
    const result = assessStockAttention(facts({ minimumQuantity: 10 }));
    expect(result.level).toBe("unknown");
    expect(result.missingFacts).toEqual(["Current quantity on hand"]);
  });

  it("is unknown when only minimum quantity is missing", () => {
    const result = assessStockAttention(facts({ currentQuantity: 10 }));
    expect(result.level).toBe("unknown");
    expect(result.missingFacts).toEqual([
      "Minimum quantity you want to keep on hand (or your expected need)",
    ]);
  });

  it("never mentions a reorder quantity or days-until-stockout anywhere", () => {
    const result = assessStockAttention(facts({ currentQuantity: 2, minimumQuantity: 10 }));
    expect(JSON.stringify(result)).not.toMatch(/reorder|stockout|days until/i);
  });
});

describe("assessStockAttention — current vs. minimum", () => {
  it("is low when current is below the minimum", () => {
    const result = assessStockAttention(facts({ currentQuantity: 3, minimumQuantity: 10 }));
    expect(result.level).toBe("low");
    expect(result.reason).toMatch(/3.*10|at or below/i);
  });

  it("is low at the exact boundary (current equals minimum)", () => {
    const result = assessStockAttention(facts({ currentQuantity: 10, minimumQuantity: 10 }));
    expect(result.level).toBe("low");
  });

  it("is ok when current is above the minimum", () => {
    const result = assessStockAttention(facts({ currentQuantity: 25, minimumQuantity: 10 }));
    expect(result.level).toBe("ok");
  });

  it("ignores supplier facts entirely when deciding the level", () => {
    const withSupplier = assessStockAttention(
      facts({ currentQuantity: 3, minimumQuantity: 10, supplierName: "Acme", supplierLeadTimeDays: 30 }),
    );
    const withoutSupplier = assessStockAttention(facts({ currentQuantity: 3, minimumQuantity: 10 }));
    expect(withSupplier.level).toBe(withoutSupplier.level);
  });

  it("treats zero as a legitimate quantity, not a missing fact", () => {
    const result = assessStockAttention(facts({ currentQuantity: 0, minimumQuantity: 5 }));
    expect(result.level).toBe("low");
    expect(result.missingFacts).toEqual([]);
  });
});
