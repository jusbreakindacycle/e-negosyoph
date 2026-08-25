import { describe, expect, it } from "vitest";

import { assessStockAttention } from "@/domain/operations/stock";
import { buildStockActions } from "@/domain/operations/actions";
import type { StockItemFacts, StockItemRecord } from "@/domain/operations/types";

const BUSINESS_ID = "11111111-1111-1111-1111-111111111111";

function item(overrides: Partial<StockItemRecord> = {}): StockItemRecord {
  return {
    businessId: BUSINESS_ID,
    itemName: "Cooking oil",
    currentQuantity: null,
    minimumQuantity: null,
    supplierName: null,
    supplierLeadTimeDays: null,
    version: 1,
    ...overrides,
  };
}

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

describe("buildStockActions — surfacing attention state as a next-action", () => {
  it("invites tracking an item when nothing is tracked yet, and stays reachable", () => {
    const actions = buildStockActions(BUSINESS_ID, []);
    expect(actions).toHaveLength(1);
    expect(actions[0]?.id).toBe("stock.track_item");
    expect(actions[0]?.route).toBe("/business/stock");
    expect(actions[0]?.domain).toBe("operations");
  });

  it("surfaces a single low item by name", () => {
    const actions = buildStockActions(BUSINESS_ID, [
      item({ itemName: "Cooking oil", currentQuantity: 2, minimumQuantity: 10 }),
    ]);
    expect(actions).toHaveLength(1);
    expect(actions[0]?.id).toBe("stock.attention");
    expect(actions[0]?.title).toMatch(/"Cooking oil" is running low/);
    expect(actions[0]?.route).toBe("/business/stock");
  });

  it("counts multiple low items instead of naming each one", () => {
    const actions = buildStockActions(BUSINESS_ID, [
      item({ itemName: "Cooking oil", currentQuantity: 2, minimumQuantity: 10 }),
      item({ itemName: "Rice", currentQuantity: 1, minimumQuantity: 20 }),
      item({ itemName: "Sugar", currentQuantity: 5, minimumQuantity: 5 }),
    ]);
    expect(actions).toHaveLength(1);
    expect(actions[0]?.title).toBe("3 items are running low");
  });

  it("prioritises low stock over items still needing facts", () => {
    const actions = buildStockActions(BUSINESS_ID, [
      item({ itemName: "Cooking oil", currentQuantity: 2, minimumQuantity: 10 }),
      item({ itemName: "Rice" }),
    ]);
    expect(actions).toHaveLength(1);
    expect(actions[0]?.id).toBe("stock.attention");
  });

  it("asks to finish setup when items are tracked but incomplete", () => {
    const actions = buildStockActions(BUSINESS_ID, [item({ itemName: "Rice", currentQuantity: 10 })]);
    expect(actions).toHaveLength(1);
    expect(actions[0]?.id).toBe("stock.needs_facts");
    expect(actions[0]?.missingData).toContain(
      "Minimum quantity you want to keep on hand (or your expected need)",
    );
  });

  it("has nothing to say when every tracked item is above its minimum", () => {
    const actions = buildStockActions(BUSINESS_ID, [
      item({ itemName: "Cooking oil", currentQuantity: 25, minimumQuantity: 10 }),
    ]);
    expect(actions).toEqual([]);
  });

  it("never mentions a reorder quantity or days-until-stockout anywhere", () => {
    const actions = buildStockActions(BUSINESS_ID, [
      item({ itemName: "Cooking oil", currentQuantity: 2, minimumQuantity: 10 }),
    ]);
    expect(JSON.stringify(actions)).not.toMatch(/reorder|stockout|days until/i);
  });
});
