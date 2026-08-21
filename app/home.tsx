import { useMemo, useState } from "react";
import { View } from "react-native";
import { router } from "expo-router";

import { buildActions } from "@/domain/actions/actions";
import { assessReadiness } from "@/domain/readiness/readiness";
import type { ActionCandidate, ReadinessDimension, ReadinessLevel } from "@/domain/types";
import { useAuth } from "@/features/auth/AuthProvider";
import { useBusiness } from "@/features/businesses/BusinessProvider";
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

  const derived = useMemo(() => {
    if (!facts) return null;
    return { readiness: assessReadiness(facts), actions: buildActions(facts) };
  }, [facts]);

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
