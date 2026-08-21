import { createContext, useContext, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";

import { supabase } from "@/lib/supabase/client";
import { toDomainError } from "@/lib/errors";
import { TIMEOUTS, withTimeout } from "@/lib/net";

/**
 * Session state for the whole app.
 *
 * Sign-in is a six-digit email code rather than a magic link. On the target
 * hardware a magic link means leaving the app, opening a browser, and hoping
 * the deep link comes back — a code the owner reads and types never breaks
 * that way, and it works when the default browser is something unexpected.
 */

interface AuthContextValue {
  session: Session | null;
  userId: string | null;
  /** True until the persisted session has been read from storage. */
  initializing: boolean;
  sendCode: (email: string) => Promise<void>;
  verifyCode: (email: string, token: string) => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [initializing, setInitializing] = useState(true);

  useEffect(() => {
    let active = true;

    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (!active) return;
        setSession(data.session);
      })
      .finally(() => {
        if (active) setInitializing(false);
      });

    // onAuthStateChange also fires on token refresh and on sign-out from
    // another tab/process, so this is the single source of session truth
    // rather than the getSession() result above.
    const { data: subscription } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
    });

    return () => {
      active = false;
      subscription.subscription.unsubscribe();
    };
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      userId: session?.user.id ?? null,
      initializing,

      async sendCode(email: string) {
        await withTimeout(async () => {
          const { error } = await supabase.auth.signInWithOtp({
            email: email.trim().toLowerCase(),
            options: {
              // A first-time email creates the account; there is no separate
              // sign-up screen to get wrong.
              shouldCreateUser: true,
            },
          });
          if (error) throw toDomainError(error);
        }, TIMEOUTS.auth);
      },

      async verifyCode(email: string, token: string) {
        await withTimeout(async () => {
          const { error } = await supabase.auth.verifyOtp({
            email: email.trim().toLowerCase(),
            token: token.trim(),
            type: "email",
          });
          if (error) throw toDomainError(error);
        }, TIMEOUTS.auth);
      },

      async signOut() {
        const { error } = await supabase.auth.signOut();
        if (error) throw toDomainError(error);
      },
    }),
    [session, initializing],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used inside <AuthProvider>");
  return context;
}
