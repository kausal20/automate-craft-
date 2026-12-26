/**
 * Charging rules shared by routes:
 *
 *  - chargeForRun: reserve, run, then settle. A run that throws or does not
 *    finish successfully is refunded IN FULL (the legacy executor cannot say
 *    which steps completed). Insufficient credits never start the run and
 *    leave a plain note the owner can see.
 *  - chatChargeFor: the per-message chat fee. Messages handled by the agent
 *    (preview/draft) are free — the only charge on that journey is the build at
 *    confirm. The free test mode comes from env only and is off by default.
 */

import { planIncludesUltra } from "@/lib/plans";
import { AI_REPLY_COST, ULTRA_REPLY_COST } from "./costs";
import { getCreditService } from "./index";
import type { CreditService } from "./service";

export type ChargedRun<T> =
  | { ok: true; result: T; charged: number }
  | { ok: false; reason: "insufficient"; balance: number }
  | { ok: false; reason: "signin_required" }
  | { ok: false; reason: "error" };

export async function chargeForRun<T>(input: {
  userId: string;
  amount: number;
  referenceId: string;
  description: string;
  automationName: string | null;
  run: () => Promise<T>;
  succeeded: (result: T) => boolean;
}): Promise<ChargedRun<T>> {
  const credits = getCreditService();
  const reservation = await credits.reserve({
    userId: input.userId,
    amount: input.amount,
    referenceId: input.referenceId,
    description: input.description,
  });
  if (!reservation.ok) {
    if (reservation.reason === "insufficient") {
      await credits.recordBlocked(input.userId, input.automationName);
      return { ok: false, reason: "insufficient", balance: reservation.balance };
    }
    if (reservation.reason === "signin_required") return { ok: false, reason: "signin_required" };
    return { ok: false, reason: "error" };
  }

  let result: T;
  try {
    result = await input.run();
  } catch (error) {
    await credits.refund({ userId: input.userId, referenceId: input.referenceId, description: `Refund: ${input.description} did not finish` });
    throw error;
  }
  if (!input.succeeded(result)) {
    await credits.refund({ userId: input.userId, referenceId: input.referenceId, description: `Refund: ${input.description} failed` });
    return { ok: true, result, charged: 0 };
  }
  await credits.settle({ userId: input.userId, referenceId: input.referenceId });
  return { ok: true, result, charged: reservation.charged };
}

/** Answer when the balance can't cover an action: what happened, and the way out. */
export const OUT_OF_CREDITS_MESSAGE =
  "Not enough credits for this. Nothing was charged. Top up or upgrade your plan to continue.";

/** Answer for a run of an automation that has no real deployment (nothing simulated, nothing charged). */
export const NOT_DEPLOYED_MESSAGE =
  "This automation isn't switched on yet, so it can't run. Nothing was charged.";

export const CHAT_STANDARD_COST = AI_REPLY_COST;
export const CHAT_ULTRA_COST = ULTRA_REPLY_COST;

/** Env-only switch, off by default, never on in production. */
export function chatFreeTestMode(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.CHAT_FREE_TEST_MODE === "true" && env.NODE_ENV !== "production";
}

/**
 * The chat fee, decided on the server. `ultraThinking` here must already be
 * the SERVER's decision (see chatUltraAllowed) — never the request body.
 */
export function chatChargeFor(input: { isAgentMessage: boolean; ultraThinking: boolean; freeTestMode: boolean }): number {
  if (input.isAgentMessage || input.freeTestMode) return 0;
  return input.ultraThinking ? CHAT_ULTRA_COST : CHAT_STANDARD_COST;
}

/** Ultra Thinking only when asked for AND the user's active plan includes it. */
export function chatUltraAllowed(requested: unknown, activePlanId: string | null): boolean {
  return requested === true && planIncludesUltra(activePlanId);
}

/**
 * One chat reply's charge. The fee is reserved before the reply (so an empty
 * balance is refused up front) and KEPT only when the reply finished with text.
 * Every other ending — missing API key, provider error, thrown error, client
 * disconnect, empty reply — refunds it in full. Refund is idempotent.
 */
export class ChatCharge {
  private succeededFlag = false;
  private refunded: Promise<void> | null = null;

  constructor(
    private readonly input: { userId: string; referenceId: string; cost: number },
    private readonly credits: Pick<CreditService, "refund"> = getCreditService(),
  ) {}

  get charged(): boolean {
    return this.input.cost > 0;
  }

  get succeeded(): boolean {
    return this.succeededFlag;
  }

  /** The model finished. Keep the fee only if it produced text and did not end in an error. */
  finished(result: { finishReason?: string; text?: string }): Promise<void> {
    const ok = result.finishReason !== "error" && (result.text ?? "").trim().length > 0;
    if (ok && !this.refunded) {
      this.succeededFlag = true;
      return Promise.resolve();
    }
    return this.fail("reply did not finish");
  }

  /** Give the fee back (once), unless the reply already succeeded. */
  fail(reason: string): Promise<void> {
    if (!this.charged || this.succeededFlag) return Promise.resolve();
    this.refunded ??= this.credits
      .refund({ userId: this.input.userId, referenceId: this.input.referenceId, description: `Refund: chat reply failed (${reason})` })
      .then(() => undefined)
      .catch(() => undefined);
    return this.refunded;
  }

  /** End of the response: anything not confirmed as a success is refunded. */
  finalize(): Promise<void> {
    return this.succeededFlag ? Promise.resolve() : this.fail("no finished reply");
  }
}
