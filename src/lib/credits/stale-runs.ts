/**
 * Refunds runs that were charged but never finished.
 *
 * A workflow run is charged up front, with the run id as the charge's
 * reference. If the server dies mid-run (crash, deploy, platform timeout),
 * neither the success path nor the refund path runs, and the run stays
 * "running" forever with its charge kept. Nothing can legitimately still be
 * running after the route's hard limit, so any run older than
 * STALE_RUN_AFTER_MS that is still "running" is dead: refund it in full and
 * mark it failed. Refunds are idempotent (one refund per reference), so
 * calling this repeatedly, or from two requests at once, is safe.
 */
import { createLogger } from "@/lib/logger";

const log = createLogger("credits/stale-runs");

/** Hard wall-clock budget for one /api/run-workflow request. */
export const RUN_DEADLINE_MS = 45_000;
/** Most steps one run may have (checked before any charge). */
export const MAX_RUN_STEPS = 50;
/** A run still "running" after this long cannot be alive any more. */
export const STALE_RUN_AFTER_MS = 5 * 60_000;

export type StaleRunDeps = {
  listRuns: (userId: string) => Promise<Array<{ id: string; status: string; startedAt: string }>>;
  refund: (input: { userId: string; referenceId: string; description: string }) => Promise<{ ok: boolean; refunded?: number }>;
  markFailed: (runId: string) => Promise<unknown>;
  now?: () => number;
};

export async function refundStaleRuns(userId: string, deps: StaleRunDeps): Promise<{ refunded: number; runs: string[] }> {
  const now = (deps.now ?? Date.now)();
  let runs: Awaited<ReturnType<StaleRunDeps["listRuns"]>>;
  try {
    runs = await deps.listRuns(userId);
  } catch (error) {
    log.warn("Could not list runs to check for stale charges.", error);
    return { refunded: 0, runs: [] };
  }

  const stale = runs.filter((r) => {
    if (r.status !== "running") return false;
    const started = Date.parse(r.startedAt);
    return Number.isFinite(started) && now - started > STALE_RUN_AFTER_MS;
  });

  let refunded = 0;
  const done: string[] = [];
  for (const run of stale) {
    try {
      const r = await deps.refund({ userId, referenceId: run.id, description: "Refund for a workflow that stopped before it finished" });
      // ok with refunded 0 = already refunded; not ok = never charged. Either
      // way the run is dead, so close it.
      refunded += r.ok ? r.refunded ?? 0 : 0;
      await deps.markFailed(run.id);
      done.push(run.id);
    } catch (error) {
      log.error("Stale run refund failed; will retry next time.", { runId: run.id, error });
    }
  }
  if (done.length) log.info("Stale runs refunded.", { userId, runs: done.length, refunded });
  return { refunded, runs: done };
}
