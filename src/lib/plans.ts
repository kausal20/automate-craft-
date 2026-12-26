/**
 * THE single source of truth for plans, prices, credit grants, action costs,
 * limits and top-ups. Every page, component and route imports from here; no
 * other file may hard-code these numbers (a test greps for strays).
 *
 *   Free     ₹0                         200 credits / month, 2 active automations, 2 app connections
 *   Starter  ₹999 / month (₹799 yearly)  5,000 credits / month, unlimited automations, all connectors
 *   Plus     ₹1,999 (₹1,599 yearly)      12,000 credits / month
 *   Pro      ₹3,499 (₹2,799 yearly)      30,000 credits / month
 *   Top-up   ₹299 = 2,000 credits (only after a verified payment)
 *   Costs    step 1 · AI reply 5 · agent build 50 (test run included) · preview 0 · failure 0
 *   Warning  at 80% of the month's credits used
 *
 * Credits are granted per MONTH for every plan: a yearly plan is billed once a
 * year (at the yearly per-month price × 12) but still grants its monthly credits.
 */

export { AGENT_BUILD_COST, AI_REPLY_COST, PREVIEW_COST, STEP_COST, ULTRA_REPLY_COST } from "./credits/costs";

export type PlanKey = "starter" | "plus" | "pro";

export interface PaidPlan {
  name: string;
  monthlyCredits: number;
  /** Price per month, billed monthly (INR). */
  priceMonthlyInr: number;
  /** Price per month when billed yearly (INR). The yearly bill is this × 12. */
  priceYearlyPerMonthInr: number;
}

export const PLANS: Record<PlanKey, PaidPlan> = {
  starter: { name: "Starter", monthlyCredits: 5000, priceMonthlyInr: 999, priceYearlyPerMonthInr: 799 },
  plus: { name: "Plus", monthlyCredits: 12000, priceMonthlyInr: 1999, priceYearlyPerMonthInr: 1599 },
  pro: { name: "Pro", monthlyCredits: 30000, priceMonthlyInr: 3499, priceYearlyPerMonthInr: 2799 },
};

/** The free plan: what every account without a paid plan gets. */
export const FREE_PLAN = {
  name: "Free",
  priceMonthlyInr: 0,
  monthlyCredits: 200,
  /** Signup grant (the free plan's first month). */
  signupCredits: 200,
  maxActiveAutomations: 2,
  maxConnectedAccounts: 2,
} as const;

/** Paid plans: no automation or connector limits. */
export const PAID_PLAN_LIMITS = { maxActiveAutomations: Infinity, maxConnectedAccounts: Infinity } as const;

/** The one top-up pack. Granted only after a verified payment. */
export const TOP_UP = { id: "topup_2000", credits: 2000, priceInr: 299 } as const;

/** Show the low-credit warning once this share of the month's credits is used. */
export const LOW_CREDIT_WARN_USED_SHARE = 0.8;

export type CreditState = "ok" | "low" | "empty";

/**
 * empty = nothing left. low = 80% or more of the month's credits used
 * (LOW_CREDIT_WARN_USED_SHARE), or what is left is no more than 20% of the
 * month's allowance. Otherwise ok. Same rule on the server and in the browser.
 */
export function creditState(input: { balance: number; monthlyUsage: number; monthlyGrant: number }): CreditState {
  const { balance, monthlyUsage, monthlyGrant } = input;
  if (balance <= 0) return "empty";
  if (monthlyGrant > 0 && monthlyUsage >= monthlyGrant * LOW_CREDIT_WARN_USED_SHARE) return "low";
  if (monthlyGrant > 0 && balance <= monthlyGrant - monthlyGrant * LOW_CREDIT_WARN_USED_SHARE) return "low";
  return "ok";
}

/** Share of the month's allowance used, 0–100 (one decimal). */
export function usagePercent(monthlyUsage: number, monthlyGrant: number): number {
  if (monthlyGrant <= 0) return 0;
  return Math.min(100, Math.round((monthlyUsage / monthlyGrant) * 1000) / 10);
}

/**
 * Plain warning text for the low / empty states (null when all is well or
 * still unknown). Names the real reason: either most of the month is used,
 * or the balance itself is low (for example an account that started with
 * few credits and has used none).
 */
export function creditWarningText(
  credits: { creditState: CreditState; totalCredits: number; monthlyUsage: number; monthlyGrant: number },
  known: boolean,
): string | null {
  const { creditState: state, totalCredits, monthlyUsage, monthlyGrant } = credits;
  if (!known || state === "ok") return null;
  if (state === "empty") return "You're out of credits. New runs and replies wait until you top up or upgrade.";
  if (monthlyGrant > 0 && monthlyUsage >= monthlyGrant * LOW_CREDIT_WARN_USED_SHARE) {
    return `You've used ${Math.round(usagePercent(monthlyUsage, monthlyGrant))}% of this month's credits. Top up or upgrade to keep things running.`;
  }
  const left = Math.max(0, Math.floor(totalCredits));
  return `You're low on credits: ${left.toLocaleString("en-IN")} left. Top up or upgrade to keep things running.`;
}

/** Display name of the active plan (Free when none). */
export function planDisplayName(activePlanId: string | null | undefined): string {
  return (activePlanId ? planGrant(activePlanId)?.name : undefined) ?? FREE_PLAN.name;
}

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

/** Monthly credit allowance for an active plan id, or the free plan's when there is none. */
export function monthlyAllowance(activePlanId: string | null | undefined): number {
  return (activePlanId ? planGrant(activePlanId)?.monthlyCredits : undefined) ?? FREE_PLAN.monthlyCredits;
}

/** Automation / connection limits for an active plan id (free plan when none). */
export function planLimits(activePlanId: string | null | undefined): { maxActiveAutomations: number; maxConnectedAccounts: number } {
  return activePlanId && planGrant(activePlanId) ? PAID_PLAN_LIMITS : FREE_PLAN;
}

/** The yearly bill for a plan (per-month yearly price × 12). */
export function yearlyBillInr(key: PlanKey): number {
  return PLANS[key].priceYearlyPerMonthInr * 12;
}

/** Plans that include Ultra Thinking (pricing page: Plus, Pro, Enterprise). Decided on the server only. */
export function planIncludesUltra(planId: string | null | undefined): boolean {
  const key = planId ? planGrant(planId)?.key : null;
  return key === "plus" || key === "pro";
}

/** Every subscribable plan id, monthly and yearly. */
export const PLAN_IDS: string[] = (Object.keys(PLANS) as PlanKey[]).flatMap((k) => [`plan_${k}`, `plan_${k}_yearly`]);
