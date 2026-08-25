/**
 * Turns tracked stock items' attention state into dashboard next-actions.
 *
 * Same shape as src/domain/bmbe/actions.ts's buildBmbeActions: produces
 * src/domain/types.ts's existing ActionCandidate, so app/home.tsx needs no
 * new rendering logic. Domain is "operations" -- observable stock facts,
 * not a compliance or registration question.
 *
 * Never invents anything assessStockAttention did not already say: no
 * reorder quantity, no days-until-stockout. This module only decides which
 * of the already-derived per-item attention levels is worth surfacing, and
 * how to word that as one action.
 */

import type { ActionCandidate } from "../types";
import type { StockItemRecord } from "./types";
import { assessStockAttention } from "./stock";

export const STOCK_ACTIONS_VERSION = "stock-actions@1.0.0";

export function buildStockActions(
  businessId: string,
  items: readonly StockItemRecord[],
): ActionCandidate[] {
  // Opt-in, same as BMBE screening: nothing forces an owner to track stock,
  // but the screen must stay reachable, so an untouched business still gets
  // one low-priority invite.
  if (items.length === 0) {
    return [
      {
        id: "stock.track_item",
        businessId,
        domain: "operations",
        title: "Track a stock item you don't want to run out of",
        reason:
          "Recording what you have on hand and the minimum you want to keep lets the app tell you when it's running low. Nothing is tracked until you add an item.",
        sourceRefs: [],
        missingData: [],
        evidenceStatus: "no_evidence_required",
        confidence: null,
        nextAction: "Add a stock item.",
        priority: "later",
        dueAt: null,
        authorizedActors: ["business_owner"],
        requiresConfirmation: false,
        route: "/business/stock",
      },
    ];
  }

  const assessed = items.map((item) => ({ item, assessment: assessStockAttention(item) }));
  const low = assessed.filter((a) => a.assessment.level === "low");
  const needsFacts = assessed.filter((a) => a.assessment.level === "unknown");

  // Low stock is the one thing here that is genuinely time-sensitive, so it
  // takes priority over -- and suppresses -- the "finish setting these up"
  // prompt below.
  if (low.length > 0) {
    const [first] = low;
    return [
      {
        id: "stock.attention",
        businessId,
        domain: "operations",
        title:
          low.length === 1 && first
            ? `"${first.item.itemName}" is running low`
            : `${low.length} items are running low`,
        reason: low.map((a) => a.assessment.reason).join(" "),
        sourceRefs: [],
        missingData: [],
        evidenceStatus: "no_evidence_required",
        confidence: null,
        nextAction: "Review your stock items.",
        priority: "soon",
        dueAt: null,
        authorizedActors: ["business_owner"],
        requiresConfirmation: false,
        route: "/business/stock",
      },
    ];
  }

  if (needsFacts.length > 0) {
    const [first] = needsFacts;
    return [
      {
        id: "stock.needs_facts",
        businessId,
        domain: "operations",
        title:
          needsFacts.length === 1 && first
            ? `Finish setting up "${first.item.itemName}"`
            : `Finish setting up ${needsFacts.length} stock items`,
        reason:
          "We can't tell you whether these items need attention until you record a current quantity and a minimum for each.",
        sourceRefs: [],
        missingData: [...new Set(needsFacts.flatMap((a) => a.assessment.missingFacts))],
        evidenceStatus: "unknown",
        confidence: null,
        nextAction: "Finish recording these items.",
        priority: "later",
        dueAt: null,
        authorizedActors: ["business_owner"],
        requiresConfirmation: false,
        route: "/business/stock",
      },
    ];
  }

  // Every tracked item is above its minimum -- nothing to do.
  return [];
}
