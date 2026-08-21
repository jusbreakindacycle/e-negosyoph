import { useEffect, useMemo, useState } from "react";
import { router } from "expo-router";

import { classifyActivity } from "@/domain/classification/classifier";
import type { ReferenceDataset } from "@/domain/types";
import { confirmCategory } from "@/features/businesses/api";
import { useBusiness } from "@/features/businesses/BusinessProvider";
import { getActiveDataset, listCategories } from "@/features/reference/api";
import { toDomainError } from "@/lib/errors";
import type { BusinessCategoryRow } from "@/types/database";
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
  StatusPill,
  Title,
} from "@/ui/components";

/**
 * Classification confirmation.
 *
 * The suggestion is recomputed here from the stored description rather than
 * read from the database, because an unconfirmed suggestion is deliberately
 * never persisted. The classifier is pure and versioned, so leaving and
 * returning to this screen produces the identical suggestion.
 *
 * Nothing on this screen writes until the owner presses Confirm.
 */
export default function CategoryStep() {
  const { activeBusinessId, facts, refresh } = useBusiness();
  const [categories, setCategories] = useState<BusinessCategoryRow[]>([]);
  const [psicDataset, setPsicDataset] = useState<ReferenceDataset | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([listCategories(), getActiveDataset("psic")])
      .then(([rows, dataset]) => {
        if (!active) return;
        setCategories(rows);
        setPsicDataset(dataset);
      })
      .catch((caught) => {
        if (active) setError(toDomainError(caught).message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const description = facts?.activity?.description ?? "";

  const outcome = useMemo(
    () =>
      classifyActivity(description, {
        availableCategoryCodes: categories.map((c) => c.code),
      }),
    [description, categories],
  );

  // Pre-select the suggestion so a correct guess is one tap, but leave the
  // owner's own choice untouched once they have made one.
  //
  // Derived rather than pushed into state by an effect: `selected` holds only
  // what the OWNER picked, and the suggestion is the fallback. That keeps the
  // two meanings distinct — which matters, because confirming a suggestion
  // and choosing a category yourself are recorded as different facts.
  const effectiveSelected =
    selected ?? (outcome.kind === "suggested" ? outcome.primary.categoryCode : null);

  const byCode = useMemo(
    () => new Map(categories.map((c) => [c.code, c])),
    [categories],
  );

  const label = (code: string) => {
    const row = byCode.get(code);
    if (!row) return code;
    return `${row.label_en} / ${row.label_fil}`;
  };

  if (loading) {
    return (
      <Screen scroll={false}>
        <Loading label="Reading your description..." />
      </Screen>
    );
  }

  if (!description) {
    return (
      <Screen>
        <Banner tone="warning" title="Nothing to classify yet">
          Go back and describe what your business does first.
        </Banner>
        <Button label="Go back" variant="secondary" onPress={() => router.back()} />
      </Screen>
    );
  }

  async function handleConfirm() {
    if (!activeBusinessId || !effectiveSelected) return;
    setBusy(true);
    setError(null);
    try {
      const isSuggestion =
        outcome.kind === "suggested" && outcome.primary.categoryCode === effectiveSelected;

      await confirmCategory(
        activeBusinessId,
        effectiveSelected,
        // The distinction matters: "the owner accepted our suggestion" and
        // "the owner picked this themselves" are different facts, and the
        // second carries no confidence score.
        isSuggestion ? "rule_suggested" : "owner_selected",
        isSuggestion ? outcome.primary.confidence : null,
        outcome.classifierVersion,
      );
      await refresh();
      router.push("/onboarding/location");
    } catch (caught) {
      setError(toDomainError(caught).message);
    } finally {
      setBusy(false);
    }
  }

  const suggestedCodes =
    outcome.kind === "suggested"
      ? [outcome.primary.categoryCode, ...outcome.alternatives.map((a) => a.categoryCode)]
      : outcome.alternatives.map((a) => a.categoryCode);

  const visible = showAll
    ? categories
    : categories.filter((c) => suggestedCodes.includes(c.code));

  return (
    <Screen
      footer={
        <Button label="Confirm category" onPress={handleConfirm} busy={busy} disabled={!effectiveSelected} />
      }
    >
      <StepDots total={4} current={2} />

      <Stack gap={4}>
        <Title>Tama ba ito?</Title>
        <Body>Based on what you wrote, here is our suggestion. You decide.</Body>
      </Stack>

      <Card>
        <Caption>You wrote</Caption>
        <Body>&ldquo;{description}&rdquo;</Body>
      </Card>

      {outcome.kind === "needs_clarification" ? (
        <Banner tone="warning" title="We are not sure yet">
          {outcome.why} {outcome.question}
        </Banner>
      ) : (
        <Stack gap={8}>
          <Stack gap={4}>
            <StatusPill
              label={outcome.band === "high" ? "Confident suggestion" : "Please check"}
              tone={outcome.band === "high" ? "ready" : "attention"}
            />
            {outcome.band === "medium" ? (
              <Caption>
                Your description matched more than one kind of business, so please look at the
                options before confirming.
              </Caption>
            ) : null}
          </Stack>
        </Stack>
      )}

      <Stack gap={8}>
        {visible.map((category) => (
          <ChoiceRow
            key={category.code}
            title={label(category.code)}
            description={category.description_en}
            selected={effectiveSelected === category.code}
            onPress={() => setSelected(category.code)}
          />
        ))}

        {!showAll ? (
          <Button
            label="None of these — show all categories"
            variant="secondary"
            onPress={() => setShowAll(true)}
          />
        ) : null}
      </Stack>

      {error ? (
        <Banner tone="danger" title="Could not save">
          {error}
        </Banner>
      ) : null}

      {/*
        The honest PSIC disclosure. The product will not display a PSA code it
        cannot stand behind, and it says why rather than hiding the gap.
      */}
      <Banner tone="info" title="About the official PSA classification (PSIC)">
        {psicDataset
          ? `e-NegosyoPH carries ${psicDataset.title} ${psicDataset.revision} at section level only, ` +
            `and that copy is marked "${psicDataset.verification}". Your detailed PSIC code is therefore ` +
            "NOT set yet, and the app will not guess one. The category you confirm above is " +
            "e-NegosyoPH's own grouping, not a government classification."
          : "No official PSIC reference data is loaded yet, so no PSA classification is recorded for " +
            "your business. The category above is e-NegosyoPH's own grouping, not a government " +
            "classification."}
      </Banner>
    </Screen>
  );
}
