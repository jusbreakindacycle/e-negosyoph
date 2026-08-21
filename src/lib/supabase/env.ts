/**
 * Client-safe Supabase configuration.
 *
 * Both values are EXPO_PUBLIC_, which means Expo inlines them into the
 * shipped app bundle. Nothing secret belongs in this module.
 *
 * In particular the service-role key must never be read here: it bypasses
 * Row Level Security entirely. The publishable key is safe to ship only
 * because every table it can reach is protected by RLS and carries no
 * INSERT, UPDATE, or DELETE grant.
 *
 * Missing values fail loudly and by name. The alternative is a baffling
 * "Invalid URL" thrown from deep inside the Supabase client at first use.
 */

export interface SupabaseEnv {
  url: string;
  publishableKey: string;
}

export function getSupabaseEnv(): SupabaseEnv {
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
  const publishableKey = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  const missing: string[] = [];
  if (!url) missing.push("EXPO_PUBLIC_SUPABASE_URL");
  if (!publishableKey) missing.push("EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY");

  if (missing.length > 0) {
    throw new Error(
      `Missing Supabase environment ${missing.length === 1 ? "variable" : "variables"}: ` +
        `${missing.join(", ")}. Copy .env.example to .env.local and fill in the values.`,
    );
  }

  // A service-role key in a public variable would be a severe leak, and it is
  // an easy mistake to make by pasting the wrong key from the dashboard.
  // Service-role JWTs carry the role in the payload, so a cheap decode
  // catches it at startup instead of in production traffic.
  assertNotServiceRole(publishableKey as string);

  return { url: url as string, publishableKey: publishableKey as string };
}

function assertNotServiceRole(key: string): void {
  const parts = key.split(".");
  if (parts.length !== 3 || !parts[1]) return; // not a JWT; nothing to inspect

  try {
    const payload = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const decoded = globalThis.atob?.(payload.padEnd(Math.ceil(payload.length / 4) * 4, "="));
    if (decoded && /"role"\s*:\s*"service_role"/.test(decoded)) {
      throw new Error(
        "EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY appears to be a SERVICE ROLE key. " +
          "That key bypasses Row Level Security and must never be bundled into the app. " +
          "Use the publishable (anon) key instead.",
      );
    }
  } catch (error) {
    // Re-raise our own error; ignore decode failures on non-JWT keys.
    if (error instanceof Error && error.message.startsWith("EXPO_PUBLIC_")) throw error;
  }
}
