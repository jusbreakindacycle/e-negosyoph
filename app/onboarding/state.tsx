import { useState } from "react";
import { router } from "expo-router";

import { saveState } from "@/features/businesses/api";
import { useBusiness } from "@/features/businesses/BusinessProvider";
import { toDomainError } from "@/lib/errors";
import type {
  BusinessLifecycleDb,
  FactAnswerDb,
  RegistrationStatusDb,
} from "@/types/database";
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
  StepDots,
  Title,
} from "@/ui/components";

/**
 * The minimum journey questions.
 *
 * Every question here changes at least one downstream action. Nothing is
 * asked "for the profile" — the master specification (section 9) forbids the
 * giant onboarding form, and each extra question on a cheap phone is a real
 * chance the owner abandons setup.
 *
 * The registration questions are asked only when the owner says they are
 * past the idea stage, which is progressive disclosure doing actual work:
 * someone still planning is not made to answer three questions about permits
 * they obviously do not have.
 */

const LIFECYCLE_OPTIONS: { value: BusinessLifecycleDb; title: string; description: string }[] = [
  {
    value: "idea",
    title: "Plano pa lang / Still an idea",
    description: "You are thinking about it but have not started",
  },
  {
    value: "preparing",
    title: "Naghahanda / Getting ready",
    description: "You are preparing to start but not yet selling",
  },
  {
    value: "registering",
    title: "Nagpaparehistro / Registering",
    description: "You are in the middle of registering",
  },
  {
    value: "operating",
    title: "Bukas na / Already operating",
    description: "You are already selling or serving customers",
  },
  {
    value: "inactive",
    title: "Tigil muna / Paused",
    description: "The business exists but is not operating right now",
  },
];

const YES_NO: { value: FactAnswerDb; title: string }[] = [
  { value: "yes", title: "Oo / Yes" },
  { value: "no", title: "Hindi / No" },
  { value: "unknown", title: "Hindi ako sigurado / I am not sure" },
];

export default function StateStep() {
  const { activeBusinessId, facts, refresh } = useBusiness();
  const [lifecycle, setLifecycle] = useState<BusinessLifecycleDb | null>(
    facts?.state.lifecycle === "preparing" ? null : (facts?.state.lifecycle ?? null),
  );
  const [dti, setDti] = useState<FactAnswerDb | null>(null);
  const [permit, setPermit] = useState<FactAnswerDb | null>(null);
  const [bir, setBir] = useState<FactAnswerDb | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!facts || !activeBusinessId) {
    return (
      <Screen scroll={false}>
        <Loading />
      </Screen>
    );
  }

  // Someone who has not started has nothing to have registered. Asking anyway
  // would be three wasted taps and would invite a meaningless "no".
  const asksRegistration = lifecycle !== null && lifecycle !== "idea";

  const complete =
    lifecycle !== null && (!asksRegistration || (dti !== null && permit !== null && bir !== null));

  async function handleFinish() {
    if (!activeBusinessId || !facts || !lifecycle) return;
    setBusy(true);
    setError(null);

    try {
      const registration: RegistrationStatusDb = !asksRegistration
        ? "not_registered"
        : lifecycle === "registering"
          ? "in_progress"
          : dti === "yes" && permit === "yes" && bir === "yes"
            ? "registered"
            : dti === "unknown" || permit === "unknown" || bir === "unknown"
              ? "unknown"
              : "not_registered";

      await saveState({
        businessId: activeBusinessId,
        // Optimistic lock. If another device saved in the meantime, this
        // fails with stale_state rather than overwriting their answers.
        expectedVersion: facts.state.version,
        lifecycle,
        registration,
        hasDtiOrSecRegistration: asksRegistration ? dti : "no",
        hasMayorsPermit: asksRegistration ? permit : "no",
        hasBirRegistration: asksRegistration ? bir : "no",
        completeOnboarding: true,
      });

      await refresh();
      router.replace("/home");
    } catch (caught) {
      const domainError = toDomainError(caught);
      setError(domainError.message);
      // A stale lock means the local copy is out of date; pull the current
      // state so the owner sees what actually changed before retrying.
      if (domainError.code === "stale_state") await refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen
      footer={
        <Button label="See my next steps" onPress={handleFinish} busy={busy} disabled={!complete} />
      }
    >
      <StepDots total={4} current={4} />

      <Stack gap={4}>
        <Title>Nasaan na ang negosyo mo ngayon?</Title>
        <Body>Where is your business right now?</Body>
      </Stack>

      <Stack gap={8}>
        {LIFECYCLE_OPTIONS.map((option) => (
          <ChoiceRow
            key={option.value}
            title={option.title}
            description={option.description}
            selected={lifecycle === option.value}
            onPress={() => setLifecycle(option.value)}
          />
        ))}
      </Stack>

      {asksRegistration ? (
        <Stack gap={16}>
          <Card>
            <Caption>
              Sagutin nang totoo. Kung hindi ka sigurado, piliin ang &ldquo;hindi ako
              sigurado&rdquo; — hindi maghuhula ang app para sa iyo.
            </Caption>
          </Card>

          <Question
            title="May DTI o SEC registration ba ang negosyo?"
            subtitle="Business name or company registration"
            value={dti}
            onChange={setDti}
          />
          <Question
            title="May Mayor's / business permit ba?"
            subtitle="From your city or municipality"
            value={permit}
            onChange={setPermit}
          />
          <Question
            title="Rehistrado ba sa BIR?"
            subtitle="Bureau of Internal Revenue"
            value={bir}
            onChange={setBir}
          />
        </Stack>
      ) : null}

      {error ? (
        <Banner tone="danger" title="Could not save">
          {error}
        </Banner>
      ) : null}

      <Banner tone="info">
        Your answers are your own statement. e-NegosyoPH has not seen any documents and does
        not verify them with any agency.
      </Banner>
    </Screen>
  );
}

function Question({
  title,
  subtitle,
  value,
  onChange,
}: {
  title: string;
  subtitle: string;
  value: FactAnswerDb | null;
  onChange: (next: FactAnswerDb) => void;
}) {
  return (
    <Stack gap={8}>
      <Stack gap={2}>
        <Body>{title}</Body>
        <Caption>{subtitle}</Caption>
      </Stack>
      {YES_NO.map((option) => (
        <ChoiceRow
          key={option.value}
          title={option.title}
          selected={value === option.value}
          onPress={() => onChange(option.value)}
        />
      ))}
    </Stack>
  );
}
