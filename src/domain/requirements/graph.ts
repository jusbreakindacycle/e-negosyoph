/**
 * Requirement applicability and dependency ordering.
 *
 * Pure. Given business facts, the full requirement catalogue, its
 * dependency edges, and the business's current progress, this module
 * decides which requirements apply and in what order to show them.
 *
 * Nothing here calls a model or a network. The applicability rule is a
 * plain filter over `applies_activity_categories` / `applies_municipality_codes`;
 * the ordering is a topological sort. Both are the kind of deterministic
 * logic the master specification requires sit beneath any AI explanation,
 * not inside one.
 */

import type {
  Requirement,
  RequirementApplicabilityFacts,
  RequirementDependencyEdge,
  RequirementProgress,
  RequirementStatusRecord,
  RequirementWithStatus,
} from "./types";

export const REQUIREMENT_GRAPH_VERSION = "requirement-graph@1.0.0";

/** True when `requirement` applies to a business with these facts. */
export function requirementApplies(
  requirement: Requirement,
  facts: RequirementApplicabilityFacts,
): boolean {
  const activityMatches =
    requirement.appliesActivityCategories === null ||
    (facts.categoryCode !== null &&
      requirement.appliesActivityCategories.includes(facts.categoryCode));

  const locationMatches =
    requirement.appliesMunicipalityCodes === null ||
    (facts.cityMunicipalityCode !== null &&
      requirement.appliesMunicipalityCodes.includes(facts.cityMunicipalityCode));

  return activityMatches && locationMatches;
}

/**
 * The subset of `requirements` applicable to `facts`, in dependency order.
 *
 * "Dependency order" means: if A depends on B, B appears before A in the
 * returned array, whenever both are in the applicable subset. A dependency
 * that itself is not applicable to this business (a case the current seed
 * data never produces, but the graph shape does not forbid) is simply not
 * ordered against, since there is nothing to wait for.
 *
 * Throws if the dependency edges among the applicable subset contain a
 * cycle. That can only happen from corrupted reference data -- a seeding
 * mistake, never a real user's facts -- so a loud failure here is correct:
 * silently picking *some* order for a cyclic graph would hide a data bug
 * behind an arbitrary-looking requirement list.
 */
export function applicableRequirements(
  facts: RequirementApplicabilityFacts,
  requirements: readonly Requirement[],
  dependencies: readonly RequirementDependencyEdge[],
): Requirement[] {
  const applicable = requirements.filter((r) => requirementApplies(r, facts));
  const applicableCodes = new Set(applicable.map((r) => r.code));

  const edges = dependencies.filter(
    (d) => applicableCodes.has(d.requirementCode) && applicableCodes.has(d.dependsOnCode),
  );

  const dependents = new Map<string, string[]>(); // dependsOnCode -> [requirementCode, ...]
  const inDegree = new Map<string, number>();
  for (const code of applicableCodes) inDegree.set(code, 0);

  for (const edge of edges) {
    dependents.set(edge.dependsOnCode, [...(dependents.get(edge.dependsOnCode) ?? []), edge.requirementCode]);
    inDegree.set(edge.requirementCode, (inDegree.get(edge.requirementCode) ?? 0) + 1);
  }

  const byCode = new Map(applicable.map((r) => [r.code, r]));

  // Stable starting order: the catalogue's own order, not Map iteration
  // order, so output does not depend on insertion order of `requirements`.
  const queue = applicable.filter((r) => inDegree.get(r.code) === 0).map((r) => r.code);
  const ordered: Requirement[] = [];

  while (queue.length > 0) {
    const code = queue.shift();
    if (code === undefined) break;
    const requirement = byCode.get(code);
    if (requirement) ordered.push(requirement);

    for (const dependent of dependents.get(code) ?? []) {
      const remaining = (inDegree.get(dependent) ?? 0) - 1;
      inDegree.set(dependent, remaining);
      if (remaining === 0) queue.push(dependent);
    }
  }

  if (ordered.length !== applicable.length) {
    const stuck = applicable.filter((r) => !ordered.includes(r)).map((r) => r.code);
    throw new Error(
      `Requirement graph has a cycle among: ${stuck.join(", ")}. This is a data bug in the seeded requirements, not a fact about any business.`,
    );
  }

  return ordered;
}

/**
 * Attaches per-business progress and lock state to each applicable
 * requirement, in the order `applicableRequirements` produced.
 *
 * "Locked" is computed against ALL of a requirement's dependencies (not
 * only the ones that happen to also be applicable), because a dependency
 * that is inapplicable to this business cannot be completed and must not
 * silently unlock the requirement that names it.
 */
export function attachRequirementStatus(
  ordered: readonly Requirement[],
  allDependencies: readonly RequirementDependencyEdge[],
  statuses: readonly RequirementStatusRecord[],
): RequirementWithStatus[] {
  const statusByCode = new Map(statuses.map((s) => [s.requirementCode, s]));
  const dependenciesByCode = new Map<string, string[]>();
  for (const edge of allDependencies) {
    dependenciesByCode.set(edge.requirementCode, [
      ...(dependenciesByCode.get(edge.requirementCode) ?? []),
      edge.dependsOnCode,
    ]);
  }

  const progressOf = (code: string): RequirementProgress =>
    statusByCode.get(code)?.status ?? "not_started";

  return ordered.map((requirement) => {
    const dependsOn = dependenciesByCode.get(requirement.code) ?? [];
    const blockedBy = dependsOn.filter((code) => progressOf(code) !== "completed");

    return {
      requirement,
      status: progressOf(requirement.code),
      locked: blockedBy.length > 0,
      blockedBy,
      completedAt: statusByCode.get(requirement.code)?.completedAt ?? null,
      identifierNumber: statusByCode.get(requirement.code)?.identifierNumber ?? null,
      issuedAt: statusByCode.get(requirement.code)?.issuedAt ?? null,
      expirationDate: statusByCode.get(requirement.code)?.expirationDate ?? null,
      evidenceSource: "user_entered",
    };
  });
}
