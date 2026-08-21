import { useState } from "react";
import { Redirect } from "expo-router";

import { useAuth } from "@/features/auth/AuthProvider";
import { toDomainError } from "@/lib/errors";
import {
  Banner,
  Body,
  Button,
  Caption,
  Card,
  Display,
  Screen,
  Stack,
  TextField,
} from "@/ui/components";

/**
 * Sign-in and sign-up in one screen.
 *
 * There is no separate registration flow: a first-time email creates the
 * account. One less decision for someone who is not sure whether they
 * "have an account" is worth more here than a conventional two-screen split.
 */
export default function SignIn() {
  const { session, sendCode, verifyCode } = useAuth();
  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (session) return <Redirect href="/" />;

  const emailLooksValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());

  async function handleSendCode() {
    setBusy(true);
    setError(null);
    try {
      await sendCode(email);
      setStep("code");
    } catch (caught) {
      setError(toDomainError(caught).message);
    } finally {
      setBusy(false);
    }
  }

  async function handleVerify() {
    setBusy(true);
    setError(null);
    try {
      await verifyCode(email, code);
      // No navigation here: onAuthStateChange updates the session and the
      // redirect above takes over. Pushing a route as well would race it.
    } catch (caught) {
      setError(toDomainError(caught).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <Stack gap={24}>
        <Stack gap={4}>
          <Display>e-NegosyoPH</Display>
          <Body>Alamin kung saan na ang negosyo mo, at ano ang susunod na hakbang.</Body>
          <Caption>Know where your business stands, and what to do next.</Caption>
        </Stack>

        <Card>
          {step === "email" ? (
            <Stack>
              <TextField
                label="Email address"
                value={email}
                onChangeText={setEmail}
                placeholder="juan@example.com"
                keyboardType="email-address"
                autoCapitalize="none"
                hint="We will send you a 6-digit code. No password needed."
                error={error}
              />
              <Button
                label="Send code"
                onPress={handleSendCode}
                busy={busy}
                disabled={!emailLooksValid}
              />
            </Stack>
          ) : (
            <Stack>
              <Body>We sent a 6-digit code to {email.trim()}.</Body>
              <TextField
                label="6-digit code"
                value={code}
                onChangeText={(next) => setCode(next.replace(/\D/g, "").slice(0, 6))}
                placeholder="123456"
                keyboardType="number-pad"
                autoCapitalize="none"
                maxLength={6}
                error={error}
              />
              <Button
                label="Verify and continue"
                onPress={handleVerify}
                busy={busy}
                disabled={code.length !== 6}
              />
              <Button
                label="Use a different email"
                variant="quiet"
                onPress={() => {
                  setStep("email");
                  setCode("");
                  setError(null);
                }}
              />
            </Stack>
          )}
        </Card>

        <Banner tone="info" title="What this app does and does not do">
          e-NegosyoPH explains requirements, organises your information, and shows official
          sources. It does not file, sign, pay, or submit anything on your behalf, and it
          cannot certify or approve anything. You decide and you act.
        </Banner>
      </Stack>
    </Screen>
  );
}
