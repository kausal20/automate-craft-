"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { usePathname } from "next/navigation";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { getSupabaseBrowserClient } from "@/lib/supabase-browser";
import { creditState, FREE_PLAN, usagePercent, type CreditState } from "@/lib/plans";

/* LOGIC EXPLAINED:
This provider keeps one shared credits state for the whole app. Before this,
the button fetched its own credits locally, so different pages could get out of
sync and the value would not update immediately after a run. The fix moves the
credits fetch, fallback handling, and realtime updates into one global place so
every consumer reads the same value and can refresh it after credit-changing
actions.
*/

export type CreditsState = {
  planCredits: number;
  extraCredits: number;
  totalCredits: number;
  monthlyUsage: number;
  hasSubscription: boolean;
  /** Active plan id (null = Free). */
  planId: string | null;
  /** The month's credit allowance of the active plan (Free: FREE_PLAN). */
  monthlyGrant: number;
  /** Share of the month's allowance used, 0–100. */
  usagePercent: number;
  /** ok | low (80% used) | empty. */
  creditState: CreditState;
  /**
   * True only once the real balance has been loaded from the server. Until
   * then (and after a failed load) the UI must not show 0 as if it were real.
   */
  known: boolean;
};

type CreditsContextValue = {
  credits: CreditsState;
  loading: boolean;
  refreshCredits: () => Promise<void>;
};

const DEFAULT_CREDITS: CreditsState = {
  planCredits: 0,
  extraCredits: 0,
  totalCredits: 0,
  monthlyUsage: 0,
  hasSubscription: false,
  planId: null,
  monthlyGrant: FREE_PLAN.monthlyCredits,
  usagePercent: 0,
  creditState: "ok",
  known: false,
};

const CreditsContext = createContext<CreditsContextValue>({
  credits: DEFAULT_CREDITS,
  loading: true,
  refreshCredits: async () => {},
});

export function dispatchCreditsRefresh() {
  if (typeof window === "undefined") {
    return;
  }

  window.dispatchEvent(new Event("credits:refresh"));
}

function normalizeCredits(data: Partial<CreditsState> | null | undefined): CreditsState {
  const planCredits = Number(data?.planCredits ?? 0);
  const extraCredits = Number(data?.extraCredits ?? 0);
  const totalCredits = Number(data?.totalCredits ?? planCredits + extraCredits);
  const monthlyUsage = Number(data?.monthlyUsage ?? 0);
  const monthlyGrant = Number(data?.monthlyGrant ?? FREE_PLAN.monthlyCredits);
  return {
    planCredits,
    extraCredits,
    totalCredits,
    monthlyUsage,
    hasSubscription: data?.hasSubscription ?? false,
    planId: data?.planId ?? null,
    monthlyGrant,
    usagePercent: usagePercent(monthlyUsage, monthlyGrant),
    creditState: creditState({ balance: totalCredits, monthlyUsage, monthlyGrant }),
    known: true,
  };
}

export function CreditsProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [credits, setCredits] = useState<CreditsState>(DEFAULT_CREDITS);
  const [loading, setLoading] = useState(true);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const creditsEnabled =
    pathname.startsWith("/dashboard") ||
    pathname.startsWith("/setup") ||
    pathname.startsWith("/onboarding");

  const refreshCredits = useCallback(async () => {
    if (!creditsEnabled) {
      setCredits(DEFAULT_CREDITS);
      setLoading(false);
      return;
    }

    try {
      const response = await fetch("/api/credits", {
        cache: "no-store",
        credentials: "include",
      });

      if (!response.ok) {
        // Keep the last real balance; never replace it with a made-up 0.
        setCredits((current) => (current.known ? current : DEFAULT_CREDITS));
        return;
      }

      const data = (await response.json()) as Partial<CreditsState>;
      setCredits(normalizeCredits(data));
    } catch (error) {
      console.error("Failed to fetch credits.", error);
      setCredits((current) => (current.known ? current : DEFAULT_CREDITS));
    } finally {
      setLoading(false);
    }
  }, [creditsEnabled]);

  useEffect(() => {
    if (!creditsEnabled) {
      setCredits(DEFAULT_CREDITS);
      setCurrentUserId(null);
      setLoading(false);
      return;
    }

    void refreshCredits();
  }, [creditsEnabled, refreshCredits]);

  useEffect(() => {
    if (!creditsEnabled) {
      return;
    }

    const handleRefresh = () => {
      void refreshCredits();
    };

    window.addEventListener("credits:refresh", handleRefresh);

    return () => {
      window.removeEventListener("credits:refresh", handleRefresh);
    };
  }, [creditsEnabled, refreshCredits]);

  useEffect(() => {
    if (!creditsEnabled) {
      return;
    }

    const supabase = getSupabaseBrowserClient();

    if (!supabase) {
      return;
    }

    let isMounted = true;

    void supabase.auth.getUser().then(({ data: { user } }) => {
      if (!isMounted) {
        return;
      }

      setCurrentUserId(user?.id ?? null);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "INITIAL_SESSION" || event === "TOKEN_REFRESHED") {
        return;
      }

      setCurrentUserId(session?.user?.id ?? null);
      void refreshCredits();
    });

    return () => {
      isMounted = false;
      subscription.unsubscribe();
    };
  }, [creditsEnabled, refreshCredits]);

  useEffect(() => {
    if (!creditsEnabled || !currentUserId) {
      return;
    }

    let channel: RealtimeChannel | null = null;
    const supabase = getSupabaseBrowserClient();

    if (!supabase) {
      return;
    }

    channel = supabase
        .channel(`credits-realtime-${currentUserId}`)
        .on(
          "postgres_changes",
          {
            event: "UPDATE",
            schema: "public",
            table: "profiles",
            filter: `id=eq.${currentUserId}`,
          },
          (payload) => {
            const row = payload.new as {
              plan_credits?: number;
              extra_credits?: number;
              credits?: number;
            };

            const planCredits = row.plan_credits ?? row.credits ?? 0;
            const extraCredits = row.extra_credits ?? 0;

            // Balance changed: refetch so usage, warning and plan stay consistent.
            setCredits((current) => ({
              ...current,
              planCredits,
              extraCredits,
              totalCredits: planCredits + extraCredits,
              creditState: creditState({ balance: planCredits + extraCredits, monthlyUsage: current.monthlyUsage, monthlyGrant: current.monthlyGrant }),
            }));
            void refreshCredits();
          },
        )
        .subscribe();

    return () => {
      if (supabase && channel) {
        void supabase.removeChannel(channel);
      }
    };
  }, [creditsEnabled, currentUserId, refreshCredits]);

  const value = useMemo(
    () => ({
      credits,
      loading,
      refreshCredits,
    }),
    [credits, loading, refreshCredits],
  );

  return <CreditsContext.Provider value={value}>{children}</CreditsContext.Provider>;
}

export function useCredits() {
  return useContext(CreditsContext);
}
