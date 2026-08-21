import { useState } from "react";
import { router } from "expo-router";

import { detectLanguage } from "@/domain/classification/classifier";
import { saveActivity } from "@/features/businesses/api";
import { useBusiness } from "@/features/businesses/BusinessProvider";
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
  StepDots,
  TextField,
  Title,
} from "@/ui/components";

const EXAMPLES = [
  "Nagbebenta ako ng lutong ulam sa tapat ng bahay.",
  "Online seller ako ng handmade bags.",
  "May maliit akong carwash at vulcanizing.",
  "Nagtitinda ako ng feeds at agrivet supplies.",
];

export default function ActivityStep() {
  const { activeBusinessId, facts, refresh, loading } = useBusiness();
  const [description, setDescription] = useState(facts?.activity?.description ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (loading && !facts) {
    return (
      <Screen scroll={false}>
        <Loading />
      </Screen>
    );
  }

  if (!activeBusinessId) {
    return (
      <Screen>
        <Banner tone="danger" title="No business selected">
          Go back and choose a business first.
        </Banner>
      </Screen>
    );
  }

  async function handleContinue() {
    if (!activeBusinessId) return;
    setBusy(true);
    setError(null);
    try {
      await saveActivity(activeBusinessId, description.trim(), detectLanguage(description));
      await refresh();
      router.push("/onboarding/category");
    } catch (caught) {
      setError(toDomainError(caught).message);
    } finally {
      setBusy(false);
    }
  }

  const trimmed = description.trim();

  return (
    <Screen
      footer={
        <Button
          label="Continue"
          onPress={handleContinue}
          busy={busy}
          disabled={trimmed.length < 3}
        />
      }
    >
      <StepDots total={4} current={1} />

      <Stack gap={4}>
        <Title>Ano ang ginagawa ng negosyo mo?</Title>
        <Body>What does your business sell or do?</Body>
      </Stack>

      <Card>
        <TextField
          label="Sabihin mo sa sarili mong salita"
          value={description}
          onChangeText={setDescription}
          placeholder="Halimbawa: Nagbebenta ako ng lutong ulam..."
          multiline
          maxLength={1000}
          hint="English, Filipino, o Taglish — kahit alin. No need to know any official codes."
          error={error}
        />
      </Card>

      <Stack gap={8}>
        <Caption>Mga halimbawa / Examples</Caption>
        {EXAMPLES.map((example) => (
          <Card key={example}>
            <Caption>{example}</Caption>
          </Card>
        ))}
      </Stack>

      <Banner tone="info">
        We keep your words exactly as you write them. The app uses them to suggest a
        category, but nothing is recorded as a fact about your business until you confirm it
        on the next screen.
      </Banner>
    </Screen>
  );
}
