import { useRef, useState } from "react";
import { router } from "expo-router";

import { createBusiness } from "@/features/businesses/api";
import { useBusiness } from "@/features/businesses/BusinessProvider";
import { toDomainError } from "@/lib/errors";
import { newIdempotencyKey } from "@/lib/net";
import { Banner, Body, Button, Card, Screen, Stack, TextField, Title } from "@/ui/components";

export default function NewBusiness() {
  const { refresh, selectBusiness } = useBusiness();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /**
   * Generated once per screen mount and reused for every retry.
   *
   * This is what makes the double-tap safe. If the first request succeeds
   * but its response is lost, the retry carries the same key and the server
   * returns the business it already created instead of creating a second.
   */
  const idempotencyKey = useRef(newIdempotencyKey());

  async function handleCreate() {
    setBusy(true);
    setError(null);
    try {
      const business = await createBusiness(name.trim(), idempotencyKey.current);
      await refresh();
      await selectBusiness(business.id);
      router.replace("/onboarding/activity");
    } catch (caught) {
      setError(toDomainError(caught).message);
      // A fresh key for the next attempt, because this attempt is over. The
      // ledger claim was rolled back with the failed transaction, so reusing
      // the old key would also work — but a new one keeps the ledger's
      // meaning ("one row per completed attempt") clean.
      idempotencyKey.current = newIdempotencyKey();
    } finally {
      setBusy(false);
    }
  }

  const trimmed = name.trim();

  return (
    <Screen>
      <Stack gap={24}>
        <Stack gap={4}>
          <Title>Ano ang pangalan ng negosyo mo?</Title>
          <Body>What do you call your business?</Body>
        </Stack>

        <Card>
          <Stack>
            <TextField
              label="Business name"
              value={name}
              onChangeText={setName}
              placeholder="Juan's Lugawan"
              maxLength={160}
              hint="Use the name you actually use. You can add a registered legal name later."
              error={error}
            />
            <Button
              label="Continue"
              onPress={handleCreate}
              busy={busy}
              disabled={trimmed.length < 2}
            />
          </Stack>
        </Card>

        <Banner tone="info">
          This does not register your business with any agency. It only creates your record
          inside e-NegosyoPH so the app can help you work out what comes next.
        </Banner>
      </Stack>
    </Screen>
  );
}
