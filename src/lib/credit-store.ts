import { isSupabaseMode } from "@/lib/env";
import { readLocalDatabase, updateLocalDatabase, type UsageLogRecord } from "@/lib/local-store";
import { createSupabaseAdminClient } from "@/lib/supabase";
import { createLogger } from "@/lib/logger";
import { ensureLocalCreditUser, getCreditService } from "@/lib/credits";
import { FREE_PLAN, PLANS, monthlyAllowance, planGrant, type PlanGrant, type PlanKey } from "@/lib/plans";

const log = createLogger("credit-store");

export type UserCredits = {
  planCredits: number;
  extraCredits: number;
  totalCredits: number;
  monthlyUsage: number;
  hasSubscription: boolean;
  /** Active plan id, if any. */
  planId: string | null;
  /** Monthly allowance of the active plan (the free plan's when there is none). */
  monthlyGrant: number;
};

export type CreditTransaction = {
  id: string;
  userId: string;
  type: "grant" | "deduct" | "purchase" | "subscription" | "refund" | "adjustment";
  amount: number;
  balanceAfter: number;
  description: string;
  createdAt: string;
};

// ─── Get User Credits ─────────────────────────────────────────────

export async function getUserCredits(userId: string): Promise<UserCredits> {
  log.info("Fetching user credits for user:", userId);

  // The open-access guest is not a real account: it shows (and can spend) nothing.
  if (userId === "guest-user") {
    return {
      planCredits: 0,
      extraCredits: 0,
      totalCredits: 0,
      monthlyUsage: 0,
      hasSubscription: false,
      planId: null,
      monthlyGrant: FREE_PLAN.monthlyCredits,
    };
  }

  const startOfMonth = new Date();
  startOfMonth.setUTCDate(1);
  startOfMonth.setUTCHours(0, 0, 0, 0);

  if (isSupabaseMode()) {
    log.debug("Using Supabase to get user credits.");
    const supabase = createSupabaseAdminClient();
    const { data: profile, error } = await supabase
      .from("profiles")
      .select("plan_credits, extra_credits")
      .eq("id", userId)
      .maybeSingle();

    if (error) {
      log.error("Failed to fetch credits from Supabase", error);
      throw new Error(error.message);
    }

    // No profile row = no credits (never a made-up default).
    const planCredits = Number(profile?.plan_credits ?? 0);
    const extraCredits = Number(profile?.extra_credits ?? 0);

    // Used this month = charges minus refunds (a refunded failure is not usage).
    const { data: moves } = await supabase
      .from("credit_transactions")
      .select("type, amount")
      .eq("user_id", userId)
      .in("type", ["deduct", "refund"])
      .gte("created_at", startOfMonth.toISOString());
    const monthlyUsage = netUsage((moves ?? []) as Array<{ type: string; amount: number | string }>);

    const { data: activeSub } = await supabase
      .from("subscriptions")
      .select("id, plan_id")
      .eq("user_id", userId)
      .eq("status", "active")
      .limit(1)
      .maybeSingle();

    const planId = (activeSub?.plan_id as string | undefined) ?? null;
    return {
      planCredits,
      extraCredits,
      totalCredits: planCredits + extraCredits,
      monthlyUsage,
      hasSubscription: !!activeSub,
      planId,
      monthlyGrant: monthlyAllowance(planId),
    };
  }

  log.debug("Using local database to get user credits.");
  await ensureLocalCreditUser(userId);
  const database = await readLocalDatabase();
  const user = database.users.find((u) => u.id === userId);

  if (!user) {
    throw new Error("User not found");
  }

  const monthlyUsage = netUsage(
    database.creditTransactions.filter((t) => t.userId === userId && new Date(t.createdAt) >= startOfMonth),
  );

  const activeSub = database.subscriptions.find((s) => s.userId === userId && s.status === "active");
  const planId = activeSub?.planId ?? null;
  const planCredits = user.planCredits ?? 0;
  const extraCredits = user.extraCredits ?? 0;

  return {
    planCredits,
    extraCredits,
    totalCredits: planCredits + extraCredits,
    monthlyUsage,
    hasSubscription: !!activeSub,
    planId,
    monthlyGrant: monthlyAllowance(planId),
  };
}

/** Credits used = charges minus refunds, never below 0. */
function netUsage(rows: ReadonlyArray<{ type: string; amount: number | string }>): number {
  let used = 0;
  for (const r of rows) {
    const amount = Number(r.amount) || 0;
    if (r.type === "deduct") used += amount;
    else if (r.type === "refund") used -= amount;
  }
  return Math.max(0, used);
}

// Deductions, refunds and purchases live in the credit service (@/lib/credits).
// Nothing here moves credits directly any more.

// ─── Grant Subscription Credits ───────────────────────────────────

/** Calendar month (UTC) the grant belongs to, e.g. "2026-11". Every plan grants per month. */
export function grantMonth(now: Date = new Date()): string {
  return now.toISOString().slice(0, 7);
}

/** The first plan grant of a user's month. One per user + month, whatever the plan. */
export function subscriptionGrantReference(userId: string, _planId: string, now: Date = new Date()): string {
  void _planId;
  return `subscription:${userId}:${grantMonth(now)}`;
}

/** A mid-month upgrade top-up to `planKey`. At most one per user + month + target plan. */
export function upgradeGrantReference(userId: string, planKey: PlanKey, now: Date = new Date()): string {
  return `subscription:${userId}:${grantMonth(now)}:upgrade:${planKey}`;
}

export type PlanGrantDecision =
  | { action: "grant_full"; amount: number }
  | { action: "grant_difference"; amount: number }
  | { action: "none"; reason: "same_plan" | "downgrade_next_cycle" };

/**
 * What a plan request is worth this month. `alreadyGranted` is the plan credits
 * already granted to the user in this month (null = none yet).
 *   - first grant of the month (new plan, or renewal) -> the plan's full amount
 *   - upgrade mid-month -> only the difference
 *   - same plan again, or a downgrade -> nothing now (a downgrade applies from
 *     the next paid cycle, when that cycle's grant is the cheaper plan's)
 */
export function planGrantDecision(alreadyGranted: number | null, requestedMonthly: number): PlanGrantDecision {
  if (alreadyGranted === null) return { action: "grant_full", amount: requestedMonthly };
  if (requestedMonthly > alreadyGranted) return { action: "grant_difference", amount: requestedMonthly - alreadyGranted };
  return { action: "none", reason: requestedMonthly === alreadyGranted ? "same_plan" : "downgrade_next_cycle" };
}

/** Plan credits already granted this month (base grant + any upgrades), or null. */
async function grantedThisMonth(userId: string, now: Date): Promise<number | null> {
  const credits = getCreditService();
  const base = await credits.findGrant(subscriptionGrantReference(userId, "", now), "subscription");
  if (!base) return null;
  let total = Number(base.amount) || 0;
  for (const key of Object.keys(PLANS) as PlanKey[]) {
    const up = await credits.findGrant(upgradeGrantReference(userId, key, now), "subscription");
    if (up) total += Number(up.amount) || 0;
  }
  return total;
}

async function activateSubscription(userId: string, plan: PlanGrant, now: Date): Promise<boolean> {
  if (isSupabaseMode()) {
    const supabase = createSupabaseAdminClient();
    await supabase.from("subscriptions").update({ status: "canceled" }).eq("user_id", userId).eq("status", "active");
    const expiresAt = new Date(now);
    expiresAt.setMonth(expiresAt.getMonth() + 1);
    const { error: subError } = await supabase.from("subscriptions").insert({
      user_id: userId,
      plan_id: plan.planId,
      plan_name: plan.name,
      credits_granted: plan.credits,
      status: "active",
      expires_at: expiresAt.toISOString(),
    });
    if (subError) {
      log.error("Failed to create subscription", subError);
      return false;
    }
    return true;
  }
  await ensureLocalCreditUser(userId);
  await updateLocalDatabase((database) => {
    database.subscriptions
      .filter((s) => s.userId === userId && s.status === "active")
      .forEach((s) => { s.status = "canceled"; });
    database.subscriptions.push({
      id: crypto.randomUUID(),
      userId,
      planId: plan.planId,
      startDate: now.toISOString(),
      status: "active",
    });
  });
  return true;
}

export type SubscriptionGrantOutcome =
  | { ok: true; decision: PlanGrantDecision }
  | { ok: false };

/**
 * Apply a (paid) plan for this month. Never stacks: one full grant per user +
 * month; an upgrade adds only the difference; the same plan or a downgrade adds
 * nothing (a downgrade takes effect with the next cycle's grant). Every grant
 * has a unique reference, so a replay of the same request changes nothing.
 * Credit amounts come from src/lib/plans.ts.
 */
export async function applyPlanGrant(userId: string, planId: string, now: Date = new Date()): Promise<SubscriptionGrantOutcome> {
  const plan = planGrant(planId);
  if (!plan) return { ok: false };
  const decision = planGrantDecision(await grantedThisMonth(userId, now), plan.credits);
  if (decision.action === "none") {
    log.info("Plan request adds no credits this month.", { planId, reason: decision.reason });
    return { ok: true, decision };
  }

  if (!(await activateSubscription(userId, plan, now))) return { ok: false };

  const full = decision.action === "grant_full";
  const granted = await getCreditService().grant({
    userId,
    amount: decision.amount,
    kind: "subscription",
    referenceId: full ? subscriptionGrantReference(userId, planId, now) : upgradeGrantReference(userId, plan.key, now),
    description: full ? `${plan.name} plan — +${decision.amount} credits` : `Upgrade to ${plan.name} — +${decision.amount} credits (difference)`,
    metadata: { plan_id: planId, plan_name: plan.name, month: grantMonth(now), kind: full ? "plan" : "upgrade" },
  });
  return granted.ok ? { ok: true, decision } : { ok: false };
}

/** Back-compat wrapper: true when the request was applied (granted or legitimately nothing to add). */
export async function grantSubscriptionCredits(userId: string, planId: string, now: Date = new Date()): Promise<boolean> {
  return (await applyPlanGrant(userId, planId, now)).ok;
}

// ─── List Usage Logs ──────────────────────────────────────────────

export async function listUsageLogsForUser(userId: string): Promise<UsageLogRecord[]> {
  log.info("Listing usage logs for user:", userId);

  if (userId === "guest-user") {
    return [];
  }

  if (isSupabaseMode()) {
    const supabase = createSupabaseAdminClient();
    const response = await supabase
      .from("usage_logs")
      .select("id, user_id, action, credits_used, status, created_at")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(50);

    if (response.error) {
      throw new Error(response.error.message);
    }

    return (response.data ?? []).map((row: Record<string, unknown>) => ({
      id: row.id as string,
      userId: row.user_id as string,
      action: row.action as string,
      creditsUsed: row.credits_used as number,
      status: row.status as "Success" | "Failed",
      createdAt: row.created_at as string,
    }));
  }

  const database = await readLocalDatabase();
  return database.usageLogs
    .filter((entry) => entry.userId === userId)
    .sort((left, right) => right.createdAt.localeCompare(left.createdAt))
    .slice(0, 50);
}

// ─── List Credit Transactions ─────────────────────────────────────

export async function listCreditTransactions(userId: string): Promise<CreditTransaction[]> {
  log.info("Listing credit transactions for user:", userId);

  if (userId === "guest-user") {
    return [];
  }

  if (isSupabaseMode()) {
    const supabase = createSupabaseAdminClient();
    const { data, error } = await supabase
      .from("credit_transactions")
      .select("id, user_id, type, amount, balance_after, description, created_at")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(100);

    if (error) {
      log.error("Failed to fetch credit transactions", error);
      throw new Error(error.message);
    }

    return (data ?? []).map((row: Record<string, unknown>) => ({
      id: row.id as string,
      userId: row.user_id as string,
      type: row.type as CreditTransaction["type"],
      amount: row.amount as number,
      balanceAfter: row.balance_after as number,
      description: row.description as string,
      createdAt: row.created_at as string,
    }));
  }

  // Local mode — the local ledger mirrors credit_transactions, balanceAfter included.
  const database = await readLocalDatabase();
  return database.creditTransactions
    .filter((t) => t.userId === userId)
    .sort((left, right) => right.createdAt.localeCompare(left.createdAt))
    .slice(0, 100)
    .map((t) => ({
      id: t.id,
      userId: t.userId,
      type: t.type as CreditTransaction["type"],
      amount: t.amount,
      balanceAfter: t.balanceAfter,
      description: t.description,
      createdAt: t.createdAt,
    }));
}
