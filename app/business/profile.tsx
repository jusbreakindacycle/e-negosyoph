import { router } from "expo-router";

import { useBusiness } from "@/features/businesses/BusinessProvider";
import { Banner, Body, Button, Caption, Card, Loading, Screen, Stack, Title } from "@/ui/components";

/**
 * A read-back of everything the owner has told the app, with the provenance
 * of each fact.
 *
 * This screen exists so the answer to "why is the app telling me this?" is
 * always one tap away. Every value shows whether it came from the owner or
 * from a suggestion they accepted.
 */
export default function BusinessProfile() {
  const { facts, loading } = useBusiness();

  if (loading && !facts) {
    return (
      <Screen scroll={false}>
        <Loading />
      </Screen>
    );
  }

  if (!facts) {
    return (
      <Screen>
        <Banner tone="warning" title="No business selected">
          Create or choose a business first.
        </Banner>
      </Screen>
    );
  }

  const classification = facts.classification;
  const location = facts.location;

  return (
    <Screen>
      <Title>{facts.name}</Title>

      <Card>
        <Caption>What you told us the business does</Caption>
        <Body>{facts.activity?.description ?? "Not answered yet"}</Body>
        <Button
          label="Change"
          variant="secondary"
          onPress={() => router.push("/onboarding/activity")}
        />
      </Card>

      <Card>
        <Caption>Business category</Caption>
        <Body>{classification?.categoryCode ?? "Not confirmed yet"}</Body>
        <Caption>
          {classification?.categoryConfirmedAt
            ? classification.categorySource === "owner_selected"
              ? "You chose this yourself."
              : "You accepted the app's suggestion."
            : "Nothing is recorded until you confirm it."}
        </Caption>
        <Button
          label="Change"
          variant="secondary"
          onPress={() => router.push("/onboarding/category")}
        />
      </Card>

      <Card>
        <Caption>Official PSA classification (PSIC)</Caption>
        <Body>{classification?.psicCode ?? "Not set"}</Body>
        <Caption>
          {classification?.psicStatus === "owner_confirmed"
            ? "Confirmed by you."
            : "The official PSIC Revision 5 dataset is not loaded in detail, so the app has not assigned a code. It will not guess one."}
        </Caption>
      </Card>

      <Card>
        <Caption>Business address, as you wrote it</Caption>
        <Body>{location?.rawInput ?? "Not answered yet"}</Body>
        <Caption>
          {location?.confirmedAt
            ? `Confirmed city or municipality code: ${location.cityMunicipalityCode}`
            : "Not confirmed yet."}
        </Caption>
        {location?.barangayText ? (
          <Caption>
            Barangay as you typed it: &ldquo;{location.barangayText}&rdquo; — not matched to an
            official code.
          </Caption>
        ) : null}
        <Button
          label="Change"
          variant="secondary"
          onPress={() => router.push("/onboarding/location")}
        />
      </Card>

      <Card>
        <Caption>Where the business is in its journey</Caption>
        <Stack gap={4}>
          <Body>Stage: {facts.state.lifecycle}</Body>
          <Caption>Registration: {facts.state.registration}</Caption>
          <Caption>DTI / SEC: {facts.state.hasDtiOrSecRegistration}</Caption>
          <Caption>Mayor&apos;s permit: {facts.state.hasMayorsPermit}</Caption>
          <Caption>BIR: {facts.state.hasBirRegistration}</Caption>
        </Stack>
        <Button
          label="Change"
          variant="secondary"
          onPress={() => router.push("/onboarding/state")}
        />
      </Card>

      <Banner tone="info">
        These are your own statements. e-NegosyoPH has not verified any of them with DTI, SEC,
        the BIR, or your LGU.
      </Banner>
    </Screen>
  );
}
