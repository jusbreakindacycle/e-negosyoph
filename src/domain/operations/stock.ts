/**
 * Stock attention derivation.
 *
 * Pure. Facts in, a qualitative attention state and an honest reason out.
 * Same shape as src/domain/bmbe/screening.ts: no numeric score, and no
 * reorder quantity is ever invented. This slice has no consumption-rate or
 * demand-model data to compute one honestly -- supplierName and
 * supplierLeadTimeDays are carried through for the owner's own reference
 * only and never feed this function's decision.
 *
 * ---------------------------------------------------------------------------
 * WHAT THIS FUNCTION WILL NEVER DO
 * ---------------------------------------------------------------------------
 * Return a suggested reorder quantity, a days-until-stockout estimate, or
 * any other number this slice does not have grounds to compute. When
 * enough is not known, the level is 'unknown' and the reason says what is
 * missing -- never a guess dressed up as a fact.
 */

import type { StockAttentionAssessment, StockItemFacts } from "./types";

export const STOCK_ATTENTION_VERSION = "stock-attention@1.0.0";

export function assessStockAttention(facts: StockItemFacts): StockAttentionAssessment {
  const missingFacts: string[] = [];
  if (facts.currentQuantity === null) missingFacts.push("Current quantity on hand");
  if (facts.minimumQuantity === null) {
    missingFacts.push("Minimum quantity you want to keep on hand (or your expected need)");
  }

  if (missingFacts.length > 0) {
    return {
      level: "unknown",
      reason: "We still need a current quantity and a minimum before we can tell you whether this item needs attention.",
      missingFacts,
    };
  }

  // TypeScript can't see it, but missingFacts.length === 0 above guarantees
  // these are non-null from here on.
  const current = facts.currentQuantity as number;
  const minimum = facts.minimumQuantity as number;

  if (current <= minimum) {
    return {
      level: "low",
      reason: `Current stock (${current}) is at or below the minimum you set (${minimum}).`,
      missingFacts: [],
    };
  }

  return {
    level: "ok",
    reason: `Current stock (${current}) is above the minimum you set (${minimum}).`,
    missingFacts: [],
  };
}
