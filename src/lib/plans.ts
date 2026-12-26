/**
 * Single source of truth for how many credits each plan grants.
 *
 * Credits are granted per MONTH for every plan id: a yearly plan is billed
 * once a year but still grants `monthlyCredits` each month. Prices and website
 * copy are NOT defined here (Phase 3 moves them in).
 */

export type PlanKey = "starter" | "plus" | "pro";

export const PLANS: Record<PlanKey, { name: string; monthlyCredits: number }> = {
  starter: { name: "Starter", monthlyCredits: 15000 },
  plus: { name: "Plus", monthlyCredits: 30000 },
  pro: { name: "Pro", monthlyCredits: 60000 },
};

export interface PlanGrant {
  planId: string;
  key: PlanKey;
  name: string;
  yearly: boolean;
  /** Credits granted per monthly period (same for monthly and yearly billing). */
  credits: number;
  /** The plan's monthly allowance (used for usage % and low-credit state). */
  monthlyCredits: number;
}

const PLAN_ID = /^plan_(starter|plus|pro)(_yearly)?$/;

/** Resolve a plan id (plan_starter, plan_plus_yearly, ...) to its grant. Unknown ids -> null. */
export function planGrant(planId: string): PlanGrant | null {
  const m = PLAN_ID.exec(planId);
  if (!m) return null;
  const key = m[1] as PlanKey;
  const yearly = Boolean(m[2]);
  const { name, monthlyCredits } = PLANS[key];
  return {
    planId,
    key,
    name: yearly ? `${name} (Yearly)` : name,
    yearly,
    credits: monthlyCredits,
    monthlyCredits,
  };
}

/** Plans that include Ultra Thinking (pricing page: Plus, Pro, Enterprise). Decided on the server only. */
export function planIncludesUltra(planId: string | null | undefined): boolean {
  const key = planId ? planGrant(planId)?.key : null;
  return key === "plus" || key === "pro";
}

/** Every subscribable plan id, monthly and yearly. */
export const PLAN_IDS: string[] = (Object.keys(PLANS) as PlanKey[]).flatMap((k) => [`plan_${k}`, `plan_${k}_yearly`]);
