import "react-native-url-polyfill/auto";

import AsyncStorage from "@react-native-async-storage/async-storage";
import { AppState } from "react-native";
import { createClient } from "@supabase/supabase-js";

import type { Database } from "@/types/database";

import { getSupabaseEnv } from "./env";

/**
 * The single Supabase client for the application.
 *
 * Session storage is AsyncStorage rather than SecureStore. That is a
 * deliberate trade-off, not an oversight: expo-secure-store is backed by the
 * iOS keychain and Android keystore, both of which are sized for small
 * secrets, and a Supabase session (access token + refresh token + user
 * payload) routinely exceeds the 2KB that SecureStore reliably handles.
 * A session that silently fails to persist would log the owner out at
 * random, which is both worse UX and worse security than the current
 * arrangement — the tokens are short-lived and app-sandboxed either way.
 * Recorded as DL-006 with a revisit trigger.
 *
 * `detectSessionInUrl: false` because there is no browser URL to inspect:
 * sign-in is a typed six-digit code, not a magic link.
 */
const { url, publishableKey } = getSupabaseEnv();

export const supabase = createClient<Database>(url, publishableKey, {
  auth: {
    storage: AsyncStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
  global: {
    headers: {
      // Lets server-side logs attribute a request to an app version when
      // diagnosing a failure report (master specification section 104).
      "x-client-info": "e-negosyoph-mobile/0.1.0",
    },
  },
});

/**
 * Ties token refresh to foreground state.
 *
 * Without this, autoRefreshToken keeps firing from a backgrounded app: it
 * drains battery on exactly the low-end hardware this product targets, and
 * it races with the OS suspending network access. Registered once at module
 * load, per the Supabase-documented React Native pattern.
 */
AppState.addEventListener("change", (state) => {
  if (state === "active") {
    void supabase.auth.startAutoRefresh();
  } else {
    void supabase.auth.stopAutoRefresh();
  }
});
