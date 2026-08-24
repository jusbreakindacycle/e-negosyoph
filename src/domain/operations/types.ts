/**
 * Stocks & Operations domain types.
 *
 * M4's smallest useful vertical slice: one priority item's owner-recorded
 * stock facts, not an inventory system. Same discipline as
 * src/domain/bmbe/types.ts -- reference facts the owner enters and the
 * derived state computed from them are kept as distinct interfaces, never
 * the same shape, because a derived conclusion goes stale the moment the
 * underlying facts change.
 *
 * Kept in its own domain, separate from Taxes & Records: this module
 * describes observable operational facts only. Nothing here is consumed
 * directly by tax/compliance logic -- see the master specification's
 * domain-boundary principle.
 */

export type StockAttentionLevel = "unknown" | "ok" | "low";

/** The owner's own recorded facts about one stock item. Any may be unanswered. */
export interface StockItemFacts {
  currentQuantity: number | null;
  /** The minimum the owner wants on hand, or their estimate of expected need. */
  minimumQuantity: number | null;
  /** Optional context. Never used to compute a reorder quantity in this slice. */
  supplierName: string | null;
  supplierLeadTimeDays: number | null;
}

export interface StockItemRecord extends StockItemFacts {
  businessId: string;
  itemName: string;
  version: number;
}

export interface StockAttentionAssessment {
  level: StockAttentionLevel;
  /** Plain-language reason. Always present, always names the deciding facts. */
  reason: string;
  /** Which facts are still needed, if level is 'unknown'. */
  missingFacts: string[];
}
