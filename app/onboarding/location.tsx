import { useEffect, useState } from "react";
import { router } from "expo-router";

import { resolveAddress } from "@/domain/location/resolver";
import type { LocationResolution, ResolvedPlace } from "@/domain/location/resolver";
import type { ReferenceDataset } from "@/domain/types";
import { saveLocation } from "@/features/businesses/api";
import { useBusiness } from "@/features/businesses/BusinessProvider";
import { findPsgcCandidates, getActiveDataset, lookupPsgcNames } from "@/features/reference/api";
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
  StepDots,
  TextField,
  Title,
} from "@/ui/components";

/**
 * Address entry and PSGC resolution.
 *
 * The screen never advances on a resolution alone. A match is shown, the
 * owner confirms it, and only then is anything written with confirmed_at set.
 * When the name is ambiguous the owner picks; the app does not choose for
 * them.
 */
export default function LocationStep() {
  const { activeBusinessId, facts, refresh } = useBusiness();
  const [dataset, setDataset] = useState<ReferenceDataset | null>(null);
  const [datasetLoading, setDatasetLoading] = useState(true);
  const [address, setAddress] = useState(facts?.location?.rawInput ?? "");
  const [resolution, setResolution] = useState<LocationResolution | null>(null);
  const [chosen, setChosen] = useState<ResolvedPlace | null>(null);
  const [resolving, setResolving] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    getActiveDataset("psgc")
      .then((found) => {
        if (active) setDataset(found);
      })
      .catch((caught) => {
        if (active) setError(toDomainError(caught).message);
      })
      .finally(() => {
        if (active) setDatasetLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function handleResolve() {
    setResolving(true);
    setError(null);
    setChosen(null);

    try {
      if (!dataset) {
        setResolution(
          resolveAddress(address, { entries: [], referenceAvailable: false }),
        );
        return;
      }

      const entries = await findPsgcCandidates(dataset.id, address);
      const parentCodes = entries.map((e) => e.parentCode).filter((c): c is string => Boolean(c));
      const namesByCode = await lookupPsgcNames(dataset.id, parentCodes);

      const result = resolveAddress(address, { entries, namesByCode });
      setResolution(result);
      if (result.status === "resolved") setChosen(result.cityMunicipality);
    } catch (caught) {
      setError(toDomainError(caught).message);
    } finally {
      setResolving(false);
    }
  }

  async function handleConfirm() {
    if (!activeBusinessId || !resolution || !chosen) return;
    setBusy(true);
    setError(null);

    try {
      // The parent chain is read from the chosen place rather than from the
      // resolver's first guess, so confirming an ambiguous candidate stores
      // that candidate's province, not another one's.
      const parentIsProvince = chosen.parentCode?.length === 10 && chosen.level !== "region";

      await saveLocation({
        businessId: activeBusinessId,
        rawInput: address.trim(),
        normalizedAddress: resolution.normalizedAddress,
        regionCode: parentIsProvince ? resolution.regionCode : (chosen.parentCode ?? null),
        provinceCode: parentIsProvince ? chosen.parentCode : null,
        cityMunicipalityCode: chosen.code,
        barangayText: resolution.barangayText,
        resolutionStatus: resolution.status === "resolved" ? "resolved" : "owner_selected",
        resolutionSource: resolution.resolverVersion,
        confidence: resolution.confidence,
        confirm: true,
      });

      await refresh();
      router.push("/onboarding/state");
    } catch (caught) {
      setError(toDomainError(caught).message);
    } finally {
      setBusy(false);
    }
  }

  if (datasetLoading) {
    return (
      <Screen scroll={false}>
        <Loading />
      </Screen>
    );
  }

  return (
    <Screen
      footer={
        resolution && chosen ? (
          <Button label="Confirm this location" onPress={handleConfirm} busy={busy} />
        ) : (
          <Button
            label="Find my location"
            onPress={handleResolve}
            busy={resolving}
            disabled={address.trim().length < 3}
          />
        )
      }
    >
      <StepDots total={4} current={3} />

      <Stack gap={4}>
        <Title>Saan naka-operate ang negosyo?</Title>
        <Body>Where does the business operate?</Body>
      </Stack>

      <Card>
        <TextField
          label="Business address"
          value={address}
          onChangeText={(next) => {
            setAddress(next);
            setResolution(null);
            setChosen(null);
          }}
          placeholder="123 Rizal St, Brgy San Isidro, Cabanatuan City, Nueva Ecija"
          multiline
          maxLength={500}
          hint="Isulat ang address ng negosyo, hindi ang bahay mo — kung magkaiba sila."
          error={error}
        />
      </Card>

      {resolution?.status === "resolved" && resolution.cityMunicipality ? (
        <Card>
          <Caption>We matched</Caption>
          <Title>{resolution.cityMunicipality.name}</Title>
          {resolution.cityMunicipality.context ? (
            <Caption>{resolution.cityMunicipality.context}</Caption>
          ) : null}
          <Body>{resolution.explanation}</Body>
        </Card>
      ) : null}

      {resolution?.status === "ambiguous" ? (
        <Stack gap={8}>
          <Banner tone="warning" title="More than one place matches">
            {resolution.explanation}
          </Banner>
          {resolution.candidates.map((candidate) => (
            <ChoiceRow
              key={candidate.code}
              title={candidate.name}
              description={candidate.context || undefined}
              selected={chosen?.code === candidate.code}
              onPress={() => setChosen(candidate)}
            />
          ))}
        </Stack>
      ) : null}

      {resolution?.status === "unresolved" ? (
        <Banner tone="warning" title="We could not match that address">
          {resolution.explanation} Try writing just the city or municipality name, for example
          &ldquo;Cabanatuan City&rdquo;.
        </Banner>
      ) : null}

      {resolution?.status === "reference_unavailable" ? (
        <Banner tone="danger" title="Geographic reference data is not loaded">
          {resolution.explanation} Your address is safe, but it cannot be matched to an
          official location yet.
        </Banner>
      ) : null}

      {resolution?.barangayText ? (
        <Banner tone="info" title="About your barangay">
          You wrote &ldquo;{resolution.barangayText}&rdquo;. e-NegosyoPH keeps that exactly as
          you typed it. It does NOT match it to an official barangay code, because official
          barangay data is not loaded — and the same barangay name exists in many places, so
          guessing would put your business in the wrong LGU.
        </Banner>
      ) : null}

      {dataset ? (
        <Banner tone="info" title="Where this list comes from">
          {dataset.title} ({dataset.revision}), published by {dataset.authority}. This copy is
          marked &ldquo;{dataset.coverage}&rdquo; coverage and &ldquo;{dataset.verification}
          &rdquo;. It covers regions, provinces, cities, and municipalities only.
        </Banner>
      ) : null}
    </Screen>
  );
}
