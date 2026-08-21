import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";

import { useAuth } from "@/features/auth/AuthProvider";
import { DomainError, toDomainError } from "@/lib/errors";
import type { BusinessFacts } from "@/domain/types";
import type { BusinessRow } from "@/types/database";

import { listBusinesses, loadBusinessFacts } from "./api";

/**
 * Active-business context.
 *
 * ---------------------------------------------------------------------------
 * THE LEAK THIS GUARDS AGAINST
 * ---------------------------------------------------------------------------
 * The selected business id is cached on the device so the app reopens where
 * the owner left it. That cache is the obvious place for a tenancy bug: sign
 * out, sign in as someone else, and the stale id is still sitting there.
 *
 * Three things prevent it:
 *
 *   1. the cache key is namespaced per user id, so two accounts on one phone
 *      cannot see each other's selection;
 *   2. signing out clears the in-memory state immediately;
 *   3. a cached id is never trusted on its own — it is re-checked against the
 *      businesses the server actually returns for the current session, and
 *      dropped if absent. RLS means an id belonging to someone else simply
 *      does not come back.
 *
 * The device cache is a convenience. The server is the authority.
 */

const cacheKey = (userId: string) => `enegosyoph.activeBusiness.${userId}`;

interface BusinessContextValue {
  businesses: BusinessRow[];
  activeBusinessId: string | null;
  facts: BusinessFacts | null;
  loading: boolean;
  error: DomainError | null;
  selectBusiness: (businessId: string) => Promise<void>;
  refresh: () => Promise<void>;
}

const BusinessContext = createContext<BusinessContextValue | null>(null);

export function BusinessProvider({ children }: { children: ReactNode }) {
  const { userId } = useAuth();
  const [businesses, setBusinesses] = useState<BusinessRow[]>([]);
  const [activeBusinessId, setActiveBusinessId] = useState<string | null>(null);
  const [facts, setFacts] = useState<BusinessFacts | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<DomainError | null>(null);

  const refresh = useCallback(async () => {
    if (!userId) {
      setBusinesses([]);
      setActiveBusinessId(null);
      setFacts(null);
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const rows = await listBusinesses();
      setBusinesses(rows);

      const cached = await AsyncStorage.getItem(cacheKey(userId));
      // The cached id counts only if the server also returned it for this
      // session. Anything else falls back to the first business.
      const valid = rows.some((b) => b.id === cached) ? cached : (rows[0]?.id ?? null);

      setActiveBusinessId(valid);

      if (valid) {
        if (valid !== cached) await AsyncStorage.setItem(cacheKey(userId), valid);
        setFacts(await loadBusinessFacts(valid));
      } else {
        setFacts(null);
      }
    } catch (caught) {
      setError(toDomainError(caught));
    } finally {
      setLoading(false);
    }
  }, [userId]);

  // Re-runs whenever the signed-in user changes, including on sign-out
  // (userId becomes null), which is what clears the previous user's data.
  //
  // Deferred with queueMicrotask so the effect body performs no synchronous
  // state update. refresh() opens with setLoading(true); calling it inline
  // would set state during the effect and force an immediate second render
  // pass on every mount and every account switch.
  useEffect(() => {
    queueMicrotask(() => void refresh());
  }, [refresh]);

  const selectBusiness = useCallback(
    async (businessId: string) => {
      if (!userId) return;
      setLoading(true);
      setError(null);

      try {
        // Not trusted from the caller: loading the facts goes through RLS,
        // so selecting a business the user cannot see yields null and the
        // selection is refused rather than half-applied.
        const nextFacts = await loadBusinessFacts(businessId);
        if (!nextFacts) {
          throw new DomainError("not_authorized", "You do not have access to this business.", false);
        }

        setActiveBusinessId(businessId);
        setFacts(nextFacts);
        await AsyncStorage.setItem(cacheKey(userId), businessId);
      } catch (caught) {
        setError(toDomainError(caught));
      } finally {
        setLoading(false);
      }
    },
    [userId],
  );

  const value = useMemo<BusinessContextValue>(
    () => ({ businesses, activeBusinessId, facts, loading, error, selectBusiness, refresh }),
    [businesses, activeBusinessId, facts, loading, error, selectBusiness, refresh],
  );

  return <BusinessContext.Provider value={value}>{children}</BusinessContext.Provider>;
}

export function useBusiness(): BusinessContextValue {
  const context = useContext(BusinessContext);
  if (!context) throw new Error("useBusiness must be used inside <BusinessProvider>");
  return context;
}
