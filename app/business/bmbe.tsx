import { useCallback, useEffect, useState } from "react";
import { Linking } from "react-native";

import { screenBmbeEligibility, deriveBmbeLifecycleStatus, bmbeCertificateExpiryDate } from "@/domain/bmbe/screening";
import type { BmbeLegalForm, BmbeStatusRecord } from "@/domain/bmbe/types";
import { useBusiness } from "@/features/businesses/BusinessProvider";
import { loadBmbeStatus, loadServerTime, recordBmbeProgress, saveBmbeFacts } from "@/features/bmbe/api";
import { toDomainError } from "@/lib/errors";
import {
  Banner,
  Body,
  Button,
  Caption,
  Card,
  ChoiceRow,
  Loading,
  Screen,
  Stack,
  TextField,
  Title,
} from "@/ui/components";

/**
 * BMBE screening.
 *
 * Facts -> Screen -> Missing Facts -> Potential Eligibility -> Owner Review
 * -> Preparation (master specification section 139). This screen has no
 * eligibility rule of its own -- everything shown comes from
 * src/domain/bmbe/screening.ts, and the only thing that can move the status
 * past "potentially eligible" is the owner explicitly recording a real
 * Certificate of Authority below.
 */

const LEGAL_FORM_OPTIONS: { value: BmbeLegalForm; title: string }[] = [
  { value: "sole_proprietor", title: "Sole proprietor" },
  { value: "corporation", title: "Corporation" },
  { value: "partnership", title: "Partnership" },
  { value: "cooperative", title: "Cooperative" },
];

export default function BmbeScreen() {
  const { facts } = useBusiness();
  const [record, setRecord] = useState<BmbeStatusRecord | null>(null);
  const [serverNow, setServerNow] = useState<Date | null>(null);
  const [legalForm, setLegalForm] = useState<BmbeLegalForm | null>(null);
  const [assetsText, setAssetsText] = useState("");
  const [isBranch, setIsBranch] = useState<"unknown" | "yes" | "no">("unknown");
  const [certificateNumber, setCertificateNumber] = useState("");
  const [issuedAt, setIssuedAt] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!facts) return;
    setError(null);
    try {
      const [loaded, now] = await Promise.all([loadBmbeStatus(facts.businessId), loadServerTime()]);
      setRecord(loaded);
      setServerNow(now);
      if (loaded) {
        setLegalForm(loaded.legalForm);
        setAssetsText(loaded.estimatedTotalAssetsPhp?.toString() ?? "");
        setIsBranch(loaded.isBranchOrSubsidiaryOfLargeEnterprise);
        setCertificateNumber(loaded.certificateNumber ?? "");
        setIssuedAt(loaded.issuedAt ?? "");
      }
    } catch (caught) {
      setError(toDomainError(caught).message);
    }
  }, [facts]);

  useEffect(() => {
    queueMicrotask(() => void load());
  }, [load]);

  if (!facts) {
    return (
      <Screen scroll={false}>
        <Loading />
      </Screen>
    );
  }

  if (serverNow === null && !error) {
    return (
      <Screen scroll={false}>
        <Loading label="Loading BMBE screening..." />
      </Screen>
    );
  }

  const parsedAssets = assetsText.trim() === "" ? null : Number(assetsText);
  const assetsValid = parsedAssets === null || (Number.isFinite(parsedAssets) && parsedAssets >= 0);

  const screeningFacts = {
    legalForm,
    estimatedTotalAssetsPhp: assetsValid ? parsedAssets : null,
    isBranchOrSubsidiaryOfLargeEnterprise: isBranch,
  };
  const screened = screenBmbeEligibility(screeningFacts);

  const lifecycleStatus =
    record && serverNow
      ? deriveBmbeLifecycleStatus({ ...record, eligibilityStatus: record.eligibilityStatus }, serverNow)
      : screened.status;

  const canRecordProgress = ["potentially_eligible", "application_in_progress", "verified", "expired_needs_review"].includes(
    lifecycleStatus,
  );

  async function handleSaveScreening() {
    if (!facts || screened.status === "unknown") return;
    setBusy(true);
    setError(null);
    try {
      const saved = await saveBmbeFacts({
        businessId: facts.businessId,
        expectedVersion: record?.version ?? 1,
        legalForm,
        estimatedTotalAssetsPhp: parsedAssets,
        isBranchOrSubsidiaryOfLargeEnterprise: isBranch,
        eligibilityStatus: screened.status as "potentially_eligible" | "not_eligible_based_on_known_facts",
      });
      setRecord(saved);
    } catch (caught) {
      const domainError = toDomainError(caught);
      setError(domainError.message);
      if (domainError.code === "stale_state") await load();
    } finally {
      setBusy(false);
    }
  }

  async function handleRecordProgress(status: "application_in_progress" | "verified") {
    if (!facts || !record) return;
    setBusy(true);
    setError(null);
    try {
      const updated = await recordBmbeProgress({
        businessId: facts.businessId,
        expectedVersion: record.version,
        eligibilityStatus: status,
        certificateNumber: certificateNumber.trim() || null,
        issuedAt: issuedAt.trim() || null,
      });
      setRecord(updated);
    } catch (caught) {
      const domainError = toDomainError(caught);
      setError(domainError.message);
      if (domainError.code === "stale_state") await load();
    } finally {
      setBusy(false);
    }
  }

  const expiry = record ? bmbeCertificateExpiryDate(record) : null;

  return (
    <Screen>
      <Stack gap={4}>
        <Title>BMBE Screening</Title>
        <Body>
          BMBE (Barangay Micro Business Enterprise) registration is free and can exempt a
          qualifying business from income tax and the minimum wage law. This screening is not a
          certification — only the DTI can confirm eligibility.
        </Body>
      </Stack>

      {error ? (
        <Banner tone="danger" title="Something went wrong">
          {error}
        </Banner>
      ) : null}

      <Card>
        <Stack gap={8}>
          <Caption>Legal form</Caption>
          {LEGAL_FORM_OPTIONS.map((option) => (
            <ChoiceRow
              key={option.value}
              title={option.title}
              selected={legalForm === option.value}
              onPress={() => setLegalForm(option.value)}
            />
          ))}
        </Stack>
      </Card>

      <Card>
        <TextField
          label="Estimated total assets (PHP, excluding land)"
          value={assetsText}
          onChangeText={setAssetsText}
          placeholder="e.g. 500000"
          keyboardType="number-pad"
          hint="Your own estimate. Include cash, inventory, equipment — not land."
          error={!assetsValid ? "Please enter a valid amount." : null}
        />
      </Card>

      <Card>
        <Stack gap={8}>
          <Caption>Is this business a branch or subsidiary of a large enterprise?</Caption>
          <ChoiceRow title="No" selected={isBranch === "no"} onPress={() => setIsBranch("no")} />
          <ChoiceRow title="Yes" selected={isBranch === "yes"} onPress={() => setIsBranch("yes")} />
          <ChoiceRow
            title="Not sure"
            selected={isBranch === "unknown"}
            onPress={() => setIsBranch("unknown")}
          />
        </Stack>
      </Card>

      <Button
        label="Check eligibility"
        onPress={() => void handleSaveScreening()}
        busy={busy}
        disabled={screened.status === "unknown" || !assetsValid}
      />

      {screened.status !== "unknown" ? (
        <Banner
          tone={screened.status === "not_eligible_based_on_known_facts" ? "warning" : "success"}
          title={
            screened.status === "potentially_eligible" ? "Potentially eligible" : "Not currently eligible"
          }
        >
          {screened.reason}
        </Banner>
      ) : null}

      {lifecycleStatus === "expired_needs_review" ? (
        <Banner tone="warning" title="Certificate may have expired">
          A BMBE Certificate of Authority is valid for 2 years from issuance.{" "}
          {expiry ? `Yours was recorded as expiring ${expiry}.` : ""} Check with DTI about renewal.
        </Banner>
      ) : null}

      {canRecordProgress ? (
        <Card>
          <Stack gap={8}>
            <Caption>Record your application or certificate (optional)</Caption>
            <Body>
              None of this is required to use e-NegosyoPH. Recording it here just helps you keep
              track — it is your own statement, not something the app verifies.
            </Body>
            <TextField
              label="Certificate of Authority number"
              value={certificateNumber}
              onChangeText={setCertificateNumber}
              placeholder="Optional"
            />
            <TextField
              label="Date issued (YYYY-MM-DD)"
              value={issuedAt}
              onChangeText={setIssuedAt}
              placeholder="Optional"
              keyboardType="default"
            />
            <Button
              label="Mark application in progress"
              variant="secondary"
              busy={busy}
              onPress={() => void handleRecordProgress("application_in_progress")}
            />
            <Button
              label="Record as verified"
              busy={busy}
              onPress={() => void handleRecordProgress("verified")}
            />
          </Stack>
        </Card>
      ) : null}

      <Banner tone="info" title="Where this comes from">
        Republic Act 9178 (the BMBE Act). Asset threshold and Certificate of Authority validity
        are verified against DTI Administrative Order No. 01, s. 2003, §§4(a) and 6(d).
        Registration is routed through DTI Negosyo Centers per DTI Department Administrative
        Order No. 16-01, s. 2016. Registration itself is free; whether a separate, older
        LGU-level processing fee (once authorized up to ₱1,000) still applies under the current
        Negosyo Center process has not been independently confirmed.
      </Banner>

      <Button
        label="Visit DTI / Negosyo Center"
        variant="secondary"
        onPress={() => void Linking.openURL("https://www.dti.gov.ph/")}
      />
    </Screen>
  );
}
