/**
 * Turns the requirement graph into the ONE next dashboard action.
 *
 * The full ordered checklist (including locked, upcoming steps) is rendered
 * directly from attachRequirementStatus() by app/business/requirements.tsx.
 * This module is narrower on purpose: it answers the home screen's single
 * question -- "what is the next thing I should do?" -- which the master
 * specification says should not overwhelm the owner with the whole roadmap
 * at once (section 33: progressive disclosure).
 *
 * Produces src/domain/types.ts's existing ActionCandidate shape, so
 * app/home.tsx needs no new rendering logic: this is a second SOURCE of
 * action candidates, not a new kind of one.
 */

import type { ActionCandidate } from "../types";
import type { Requirement, RequirementWithStatus } from "./types";

export const REQUIREMENT_ACTIONS_VERSION = "requirement-actions@1.0.0";

/**
 * The one place that decides how a requirement's fee is described.
 *
 * Exported so app/business/requirements.tsx renders the identical wording
 * this module uses for the home-screen prompt, rather than a second,
 * possibly-diverging copy of the same honesty rule: a `research_required`
 * fee is described in words and never as a number, regardless of what
 * `feePhp` happens to hold.
 */
export function describeRequirementFee(item: Requirement): string {
  switch (item.feeStatus) {
    case "known_fixed":
      // feePhp is guaranteed non-null for this status by the seeding
      // convention (see the migration comments); a defensive fallback
      // keeps this function total rather than trusting that convention.
      return item.feePhp !== null
        ? `PHP ${item.feePhp.toFixed(2)}.`
        : (item.feeNotes ?? "Amount not recorded.");
    case "known_by_scope":
      return item.feeNotes ?? "Depends on your situation — see the source below.";
    case "research_required":
      // Never a number here, regardless of what feePhp happens to hold --
      // this branch is the one the "never render a guessed fee" guarantee
      // depends on, so it deliberately does not read item.feePhp at all.
      return `Not yet confirmed. ${item.feeNotes ?? "See the official source below once available."}`;
    default: {
      const exhaustive: never = item.feeStatus;
      return exhaustive;
    }
  }
}

/**
 * Returns at most one ActionCandidate: the earliest, not-yet-completed
 * requirement in dependency order. Returns an empty array once every
 * applicable requirement is completed, or when none apply to this business
 * at all (an empty `requirementsWithStatus` input already means that, since
 * the caller only ever passes the applicable subset).
 */
export function buildRequirementActions(
  businessId: string,
  requirementsWithStatus: readonly RequirementWithStatus[],
): ActionCandidate[] {
  const next = requirementsWithStatus.find(
    (item) => item.status !== "completed" && item.status !== "archived",
  );
  if (!next) return [];

  const { requirement, locked, blockedBy } = next;

  const reason = `${requirement.whyMatters} Fee: ${describeRequirementFee(requirement)}`;

  const nextAction = locked
    ? `Complete ${blockedBy.length === 1 ? "this first" : "these first"}: ${blockedBy.join(", ")}.`
    : "Review what's needed and mark it started when you begin.";

  return [
    {
      id: `requirement.${requirement.code}`,
      businessId,
      domain: "registration",
      title: requirement.title,
      reason,
      sourceRefs: [`${requirement.sourceUrl} — ${requirement.sourceAgency}`],
      missingData: [...requirement.requiredInformation, ...requirement.requiredDocuments],
      evidenceStatus: "evidence_missing",
      confidence: null,
      nextAction,
      // Locked means something else has to happen first; this is not
      // urgent right now precisely because it cannot be acted on yet.
      priority: locked ? "later" : "now",
      dueAt: null,
      authorizedActors: requirement.authorizedActors,
      requiresConfirmation: true,
      route: "/business/requirements",
    },
  ];
}
