import { useCallback, useEffect, useState } from "react";
import { Linking } from "react-native";

import { applicableRequirements, attachRequirementStatus } from "@/domain/requirements/graph";
import { describeRequirementFee } from "@/domain/requirements/actions";
import type { RequirementWithStatus } from "@/domain/requirements/types";
import { useBusiness } from "@/features/businesses/BusinessProvider";
import {
  listRequirementDependencies,
  listRequirements,
  listRequirementStatuses,
  recordRequirementEvidence,
  updateRequirementStatus,
} from "@/features/requirements/api";
import { toDomainError } from "@/lib/errors";
import {
  Banner,
  Body,
  Button,
  Caption,
  Card,
  Loading,
  Screen,
  Stack,
  StatusPill,
  TextField,
  Title,
} from "@/ui/components";

/**
 * Registration Roadmap — the full ordered requirement checklist.
 *
 * app/home.tsx shows only the single next step (progressive disclosure);
 * this screen is where an owner who wants the whole picture goes. Every
 * card here comes straight from src/domain/requirements -- this file has no
 * applicability or ordering rule of its own, matching the discipline
 * app/home.tsx already follows for actions and readiness.
 */
export default function RequirementsScreen() {
  const { facts } = useBusiness();
  const [items, setItems] = useState<RequirementWithStatus[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [updatingCode, setUpdatingCode] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!facts) return;
    setError(null);
    try {
      const [requirements, dependencies, statuses] = await Promise.all([
        listRequirements(),
        listRequirementDependencies(),
        listRequirementStatuses(facts.businessId),
      ]);

      const applicable = applicableRequirements(
        {
          categoryCode: facts.classification?.categoryCode ?? null,
          cityMunicipalityCode: facts.location?.cityMunicipalityCode ?? null,
        },
        requirements,
        dependencies,
      );

      setItems(attachRequirementStatus(applicable, dependencies, statuses));
    } catch (caught) {
      setError(toDomainError(caught).message);
    }
  }, [facts]);

  useEffect(() => {
    // Deferred so the effect body itself never calls setState synchronously
    // -- load() calls setError(null) before its first await, which would
    // otherwise run in the same tick as this effect (see BusinessProvider's
    // mount effect for the same pattern).
    queueMicrotask(() => void load());
  }, [load]);

  async function handleMark(item: RequirementWithStatus, status: "in_progress" | "completed") {
    if (!facts) return;
    setUpdatingCode(item.requirement.code);
    setError(null);
    try {
      await updateRequirementStatus(facts.businessId, item.requirement.code, status);
      await load();
    } catch (caught) {
      setError(toDomainError(caught).message);
    } finally {
      setUpdatingCode(null);
    }
  }

  async function handleSaveEvidence(
    requirementCode: string,
    identifierNumber: string,
    issuedAt: string,
    expirationDate: string,
  ) {
    if (!facts) return;
    setUpdatingCode(requirementCode);
    setError(null);
    try {
      await recordRequirementEvidence(
        facts.businessId,
        requirementCode,
        identifierNumber.trim() || null,
        issuedAt.trim() || null,
        expirationDate.trim() || null,
      );
      await load();
    } catch (caught) {
      setError(toDomainError(caught).message);
    } finally {
      setUpdatingCode(null);
    }
  }

  if (!facts) {
    return (
      <Screen scroll={false}>
        <Loading />
      </Screen>
    );
  }

  if (items === null) {
    return (
      <Screen scroll={false}>
        <Loading label="Loading your requirement roadmap..." />
      </Screen>
    );
  }

  return (
    <Screen>
      <Stack gap={4}>
        <Title>Registration Roadmap</Title>
        <Body>
          What e-NegosyoPH currently knows applies to your business, in the order you can act
          on it. Nothing here is filed, paid, or submitted by the app — you do that yourself.
        </Body>
      </Stack>

      {error ? (
        <Banner tone="danger" title="Something went wrong">
          {error}
        </Banner>
      ) : null}

      {items.length === 0 ? (
        <Banner tone="info" title="Nothing loaded yet for your business">
          e-NegosyoPH does not yet carry verified requirement data for your city or activity. It
          will not guess what applies to you.
        </Banner>
      ) : (
        items.map((item, index) => (
          <RequirementCard
            key={item.requirement.code}
            item={item}
            step={index + 1}
            busy={updatingCode === item.requirement.code}
            onMark={(status) => void handleMark(item, status)}
            onSaveEvidence={(identifierNumber, issuedAt, expirationDate) =>
              void handleSaveEvidence(item.requirement.code, identifierNumber, issuedAt, expirationDate)
            }
          />
        ))
      )}
    </Screen>
  );
}

const STATUS_LABEL: Record<RequirementWithStatus["status"], string> = {
  not_started: "NOT STARTED",
  in_progress: "IN PROGRESS",
  completed: "COMPLETED",
  archived: "ARCHIVED",
};

const STATUS_TONE: Record<RequirementWithStatus["status"], "ready" | "progress" | "attention" | "unknown"> = {
  not_started: "unknown",
  in_progress: "progress",
  completed: "ready",
  archived: "unknown",
};

function RequirementCard({
  item,
  step,
  busy,
  onMark,
  onSaveEvidence,
}: {
  item: RequirementWithStatus;
  step: number;
  busy: boolean;
  onMark: (status: "in_progress" | "completed") => void;
  onSaveEvidence: (identifierNumber: string, issuedAt: string, expirationDate: string) => void;
}) {
  const { requirement, status, locked, blockedBy } = item;

  // Phase C.1: an owner may optionally record what's printed on a permit
  // once they've actually started or completed it -- never required, never
  // uploaded, never verified against the issuing agency (see the migration's
  // own comment on evidence_source).
  const [identifierNumber, setIdentifierNumber] = useState(item.identifierNumber ?? "");
  const [issuedAt, setIssuedAt] = useState(item.issuedAt ?? "");
  const [expirationDate, setExpirationDate] = useState(item.expirationDate ?? "");

  return (
    <Card>
      <Stack gap={8}>
        <Stack gap={4}>
          <Caption>Step {step}</Caption>
          <Title>{requirement.title}</Title>
          <StatusPill
            label={locked ? "LOCKED" : STATUS_LABEL[status]}
            tone={locked ? "unknown" : STATUS_TONE[status]}
          />
        </Stack>

        <Body>{requirement.whyMatters}</Body>

        {locked ? (
          <Banner tone="warning" title="Waiting on an earlier step">
            Complete {blockedBy.length === 1 ? "this first" : "these first"}:{" "}
            {blockedBy.join(", ")}.
          </Banner>
        ) : null}

        {requirement.requiredDocuments.length > 0 || requirement.requiredInformation.length > 0 ? (
          <Stack gap={2}>
            <Caption>What you&apos;ll need</Caption>
            {[...requirement.requiredInformation, ...requirement.requiredDocuments].map((doc) => (
              <Caption key={doc}>{`• ${doc}`}</Caption>
            ))}
          </Stack>
        ) : null}

        <Stack gap={2}>
          <Caption>Fee</Caption>
          <Caption>{describeRequirementFee(requirement)}</Caption>
        </Stack>

        <Stack gap={2}>
          <Caption>Submitted to</Caption>
          <Caption>{requirement.submittedToAgency}</Caption>
        </Stack>

        <Button
          label="View official source"
          variant="secondary"
          onPress={() => void Linking.openURL(requirement.sourceUrl)}
        />

        {requirement.reviewStatus === "research_required" ? (
          <Banner tone="warning" title="Some details are unconfirmed">
            e-NegosyoPH has not yet verified every detail of this requirement against its
            official source. Treat the fee and document list above as a starting point, not a
            final answer.
          </Banner>
        ) : null}

        {!locked && status !== "completed" ? (
          <Stack gap={8}>
            {status === "not_started" ? (
              <Button
                label="Mark as started"
                variant="secondary"
                busy={busy}
                onPress={() => onMark("in_progress")}
              />
            ) : null}
            <Button label="Mark as completed" busy={busy} onPress={() => onMark("completed")} />
          </Stack>
        ) : null}

        {!locked && status !== "not_started" ? (
          <Stack gap={8}>
            <Caption>Record your permit or certificate (optional)</Caption>
            <Body>
              Not required to use e-NegosyoPH. This is your own record — nothing here is verified
              against the issuing agency.
            </Body>
            <TextField
              label="Permit / certificate number"
              value={identifierNumber}
              onChangeText={setIdentifierNumber}
              placeholder="Optional"
            />
            <TextField
              label="Date issued (YYYY-MM-DD)"
              value={issuedAt}
              onChangeText={setIssuedAt}
              placeholder="Optional"
            />
            <TextField
              label="Expiration date (YYYY-MM-DD), if known"
              value={expirationDate}
              onChangeText={setExpirationDate}
              placeholder="Optional"
            />
            <Button
              label="Save details"
              variant="secondary"
              busy={busy}
              onPress={() => onSaveEvidence(identifierNumber, issuedAt, expirationDate)}
            />
          </Stack>
        ) : null}
      </Stack>
    </Card>
  );
}
