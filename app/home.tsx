import { useEffect, useMemo, useState } from "react";
import { View } from "react-native";
import { router } from "expo-router";

import { buildActions } from "@/domain/actions/actions";
import type { BmbeActionsInput } from "@/domain/actions/actions";
import { assessReadiness } from "@/domain/readiness/readiness";
import type { BmbeReadinessInput, StockReadinessInput } from "@/domain/readiness/readiness";
import { applicableRequirements, attachRequirementStatus } from "@/domain/requirements/graph";
import { screenBmbeEligibility, deriveBmbeLifecycleStatus } from "@/domain/bmbe/screening";
import type { ActionCandidate, ReadinessDimension, ReadinessLevel } from "@/domain/types";
import type { RequirementWithStatus } from "@/domain/requirements/types";
import type { StockItemRecord } from "@/domain/operations/types";
import { useAuth } from "@/features/auth/AuthProvider";
import { useBusiness } from "@/features/businesses/BusinessProvider";
import {
  listRequirementDependencies,
  listRequirements,
  listRequirementStatuses,
} from "@/features/requirements/api";
import { loadBmbeStatus, loadServerTime } from "@/features/bmbe/api";
import { listStockItems } from "@/features/operations/api";
import {
  Banner,
  Body,
  Button,
  Caption,
  Card,
  Display,
  Loading,
  Screen,
  Stack,
  StatusPill,
  Subtitle,
  Title,
} from "@/ui/components";
import { COLORS, SPACE } from "@/ui/theme";

/**
 * The home screen.
 *
 * It answers exactly one question: ANO ANG DAPAT KONG GAWIN NEXT?
 *
 * Everything rendered here comes from src/domain. This file contains no rule
 * of its own — it maps domain output to components and nothing else. If an
 * action is not in buildActions(), it does not appear; the dashboard never
 * invents one (master specification section 17).
 */
export default function Home() {
  const { signOut } = useAuth();
  const { facts, loading, error, refresh } = useBusiness();
  const [signingOut, setSigningOut] = useState(false);

  // Loaded separately from `facts`: the requirement catalogue is shared
  // reference data, not per-business state, so it does not belong in
  // BusinessProvider. A failure here must not break the rest of the
  // dashboard -- it just falls back to M1's generic pointer actions, which
  // is exactly the behaviour buildActions()/assessReadiness() already have
  // for a business with no tracked requirements.
  const [requirementsWithStatus, setRequirementsWithStatus] = useState<RequirementWithStatus[]>([]);

  useEffect(() => {
    if (!facts) {
      // Deferred: see the queueMicrotask note on BusinessProvider's own
      // mount effect for why a state update is never called synchronously
      // from inside an effect body here.
      queueMicrotask(() => setRequirementsWithStatus([]));
      return;
    }

    let active = true;

    Promise.all([listRequirements(), listRequirementDependencies(), listRequirementStatuses(facts.businessId)])
      .then(([requirements, dependencies, statuses]) => {
        if (!active) return;
        const applicable = applicableRequirements(
          {
            categoryCode: facts.classification?.categoryCode ?? null,
            cityMunicipalityCode: facts.location?.cityMunicipalityCode ?? null,
          },
          requirements,
          dependencies,
        );
        setRequirementsWithStatus(attachRequirementStatus(applicable, dependencies, statuses));
      })
      .catch(() => {
        if (active) setRequirementsWithStatus([]);
      });

    return () => {
      active = false;
    };
  }, [facts]);

  // Same reasoning as the requirement catalogue above: loaded separately,
  // failure falls back to null (screening simply appears as "not started
  // yet" rather than breaking the dashboard).
  const [bmbe, setBmbe] = useState<BmbeActionsInput | null>(null);
  const [bmbeReadiness, setBmbeReadiness] = useState<BmbeReadinessInput | null>(null);

  useEffect(() => {
    if (!facts) {
      queueMicrotask(() => {
        setBmbe(null);
        setBmbeReadiness(null);
      });
      return;
    }

    let active = true;

    Promise.all([loadBmbeStatus(facts.businessId), loadServerTime()])
      .then(([record, serverNow]) => {
        if (!active) return;

        const screeningFacts = {
          legalForm: record?.legalForm ?? null,
          estimatedTotalAssetsPhp: record?.estimatedTotalAssetsPhp ?? null,
          isBranchOrSubsidiaryOfLargeEnterprise: record?.isBranchOrSubsidiaryOfLargeEnterprise ?? "unknown",
        };
        const screened = screenBmbeEligibility(screeningFacts);
        // A saved record's own eligibility_status is authoritative once an
        // owner action (application_in_progress/verified) has moved past
        // screening -- re-running screenBmbeEligibility would otherwise
        // report only unknown/potentially_eligible/not_eligible and
        // silently erase that owner-recorded progress.
        const baseStatus = record?.eligibilityStatus ?? screened.status;
        const lifecycleStatus = record
          ? deriveBmbeLifecycleStatus({ ...record, eligibilityStatus: baseStatus }, serverNow)
          : "unknown";

        setBmbe({ record, lifecycleStatus, missingFacts: screened.missingFacts });
        setBmbeReadiness({ status: lifecycleStatus, missingFacts: screened.missingFacts });
      })
      .catch(() => {
        if (active) {
          setBmbe(null);
          setBmbeReadiness(null);
        }
      });

    return () => {
      active = false;
    };
  }, [facts]);

  // Same reasoning as the requirement catalogue and BMBE above: loaded
  // separately, null while loading (or on failure) so buildActions/
  // assessReadiness can tell "not loaded yet" apart from "loaded, nothing
  // tracked" -- only the latter should offer the track-an-item invite.
  const [stockItems, setStockItems] = useState<StockItemRecord[] | null>(null);

  useEffect(() => {
    if (!facts) {
      queueMicrotask(() => setStockItems(null));
      return;
    }

    let active = true;

    listStockItems(facts.businessId)
      .then((items) => {
        if (active) setStockItems(items);
      })
      .catch(() => {
        if (active) setStockItems(null);
      });

    return () => {
      active = false;
    };
  }, [facts]);

  const derived = useMemo(() => {
    if (!facts) return null;
    const stockReadiness: StockReadinessInput | null = stockItems ? { items: stockItems } : null;
    return {
      readiness: assessReadiness(facts, requirementsWithStatus, bmbeReadiness, stockReadiness),
      actions: buildActions(facts, requirementsWithStatus, bmbe, stockItems),
    };
  }, [facts, requirementsWithStatus, bmbe, bmbeReadiness, stockItems]);

  if (loading && !facts) {
    return (
      <Screen scroll={false}>
        <Loading label="Loading your business..." />
      </Screen>
    );
  }

  if (error && !facts) {
    return (
      <Screen>
        <Banner tone="danger" title="Could not load your business">
          {error.message}
        </Banner>
        <Button label="Try again" onPress={() => void refresh()} />
      </Screen>
    );
  }

  if (!facts || !derived) {
    return (
      <Screen>
        <Banner tone="warning" title="No business yet">
          Create a business to get started.
        </Banner>
        <Button label="Create a business" onPress={() => router.push("/business/new")} />
      </Screen>
    );
  }

  const { readiness, actions } = derived;

  return (
    <Screen>
      {/* --- Where am I? --- */}
      <Stack gap={4}>
        <Display>{facts.name}</Display>
        <Body>{readiness.headline}</Body>
      </Stack>

      {error ? (
        <Banner tone="warning" title="Showing your last saved information">
          {error.message}
        </Banner>
      ) : null}

      {/* --- What should I do next? --- */}
      <Stack gap={8}>
        <Title>Ano ang susunod?</Title>
        <Caption>Your next actions</Caption>

        {actions.length === 0 ? (
          <Card>
            <Body>Wala munang kailangang gawin. Nothing needs your attention right now.</Body>
          </Card>
        ) : (
          actions.map((action, index) => (
            <ActionCard key={action.id} action={action} index={index + 1} />
          ))
        )}
      </Stack>

      {/* --- Where does my business stand? --- */}
      <Stack gap={8}>
        <Title>Business readiness</Title>
        <Card>
          <Stack gap={12}>
            {readiness.dimensions.map((dimension) => (
              <DimensionRow key={dimension.key} dimension={dimension} />
            ))}
          </Stack>
        </Card>
      </Stack>

      <Banner tone="info" title="How e-NegosyoPH works">
        Rules and evidence determine what you see. The app explains. You decide and you act.
        e-NegosyoPH does not file, sign, pay, or submit anything for you, and it does not
        confirm approval from any agency.
      </Banner>

      <Button
        label="Sign out"
        variant="quiet"
        busy={signingOut}
        onPress={() => {
          setSigningOut(true);
          void signOut().finally(() => setSigningOut(false));
        }}
      />
    </Screen>
  );
}

function ActionCard({ action, index }: { action: ActionCandidate; index: number }) {
  const tone = { now: "attention", soon: "progress", later: "unknown" } as const;
  const priorityLabel = { now: "Do now", soon: "Soon", later: "Later" } as const;

  return (
    <Card>
      <Stack gap={8}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE.sm }}>
          <StatusPill label={priorityLabel[action.priority]} tone={tone[action.priority]} />
          <Caption>Step {index}</Caption>
        </View>

        <Subtitle>{action.title}</Subtitle>

        {/* WHY. Never omitted -- an instruction without a reason is the
            fixer-dependence this product exists to reduce. */}
        <Body>{action.reason}</Body>

        {action.missingData.length > 0 ? (
          <Stack gap={2}>
            <Caption>Kailangan pa / Still needed</Caption>
            {action.missingData.map((item) => (
              <Caption key={item}>{`• ${item}`}</Caption>
            ))}
          </Stack>
        ) : null}

        {action.sourceRefs.length > 0 ? (
          <Stack gap={2}>
            <Caption>Where to go</Caption>
            {action.sourceRefs.map((ref) => (
              <Caption key={ref}>{`• ${ref}`}</Caption>
            ))}
          </Stack>
        ) : null}

        <Caption>
          Sino ang gagawa / Who acts:{" "}
          {action.authorizedActors
            .map((actor) =>
              actor === "business_owner"
                ? "Business owner"
                : actor === "business_owner_or_authorized_representative"
                  ? "Business owner or authorised representative"
                  : "e-NegosyoPH",
            )
            .join(", ")}
        </Caption>

        {action.route ? (
          <Button label={action.nextAction} onPress={() => router.push(action.route as never)} />
        ) : (
          <Caption>{action.nextAction}</Caption>
        )}
      </Stack>
    </Card>
  );
}

const LEVEL_LABELS: Record<ReadinessLevel, string> = {
  not_started: "NOT STARTED",
  in_progress: "IN PROGRESS",
  needs_attention: "NEEDS ATTENTION",
  almost_ready: "ALMOST READY",
  ready: "READY",
  needs_review: "NEEDS REVIEW",
  unknown: "UNKNOWN",
};

const LEVEL_TONES: Record<ReadinessLevel, "ready" | "progress" | "attention" | "unknown"> = {
  not_started: "unknown",
  in_progress: "progress",
  needs_attention: "attention",
  almost_ready: "progress",
  ready: "ready",
  needs_review: "attention",
  unknown: "unknown",
};

const DIMENSION_LABELS: Record<ReadinessDimension["key"], string> = {
  identity: "Identity",
  activity: "Activity",
  classification: "Classification",
  location: "Location",
  registration: "Registration",
  local_requirements: "Local requirements",
  tax_setup: "Tax setup",
  bmbe: "BMBE",
  operations: "Stock",
};

function DimensionRow({ dimension }: { dimension: ReadinessDimension }) {
  return (
    <View style={{ gap: 4, borderTopWidth: 1, borderTopColor: COLORS.border, paddingTop: 12 }}>
      <View
        style={{
          flexDirection: "row",
          justifyContent: "space-between",
          alignItems: "center",
          gap: SPACE.sm,
        }}
      >
        <Body>{DIMENSION_LABELS[dimension.key]}</Body>
        {/* The word carries the meaning; the colour only reinforces it. */}
        <StatusPill label={LEVEL_LABELS[dimension.level]} tone={LEVEL_TONES[dimension.level]} />
      </View>
      <Caption>{dimension.detail}</Caption>
    </View>
  );
}
