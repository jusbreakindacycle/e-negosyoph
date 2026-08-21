import { Redirect } from "expo-router";

import { useAuth } from "@/features/auth/AuthProvider";
import { useBusiness } from "@/features/businesses/BusinessProvider";
import { Loading, Screen } from "@/ui/components";

/**
 * The entry gate.
 *
 * This is the screen that makes "close the app, reopen it, land in the right
 * place" work. It waits for the persisted session to be read before deciding
 * anything — redirecting to sign-in while the session is still loading would
 * sign the owner out every cold start, which is exactly the failure the MVP
 * exit criteria test for.
 */
export default function Index() {
  const { session, initializing } = useAuth();
  const { businesses, loading } = useBusiness();

  if (initializing) {
    return (
      <Screen scroll={false}>
        <Loading label="Starting e-NegosyoPH..." />
      </Screen>
    );
  }

  if (!session) return <Redirect href="/sign-in" />;

  // The business list is still in flight on the first render after sign-in.
  // Redirecting now would send an owner who already has a business to the
  // "create your business" screen.
  if (loading && businesses.length === 0) {
    return (
      <Screen scroll={false}>
        <Loading label="Loading your business..." />
      </Screen>
    );
  }

  if (businesses.length === 0) return <Redirect href="/business/new" />;

  return <Redirect href="/home" />;
}
