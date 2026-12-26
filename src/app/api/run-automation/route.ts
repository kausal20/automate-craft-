/**
 * POST /api/run-automation
 *
 * Manual run trigger. Refactored for Phase 3:
 *   - Routes through the runtime orchestrator when an active n8n
 *     deployment exists.
 *   - Without a deployment the run is refused (409): the old local
 *     executor only simulated sends, so it is no longer used.
 *
 * Credit accounting:
 *   - Deployed path: orchestrator handles reservation + refund via
 *     `manageCredits: true`.
 *   - Success keeps the reservation; a failed run is refunded in full.
 */

import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { getAutomationByIdForUser } from "@/lib/automation-store";
import { getCreditService } from "@/lib/credits";
import { NOT_DEPLOYED_MESSAGE, OUT_OF_CREDITS_MESSAGE } from "@/lib/credits/run-guard";
import { handleRouteError, jsonError } from "@/lib/api";
import { createLogger } from "@/lib/logger";
import {
  enforceRateLimit,
  RateLimitError,
} from "@/lib/security";
import {
  getActiveDeployment,
  startRun,
} from "@/lib/execution";
import { isWorkflowError } from "@/lib/workflow";

const log = createLogger("api/run-automation");

const runSchema = z.object({
  automationId: z.string().min(1),
  payload: z.record(z.string(), z.unknown()).optional(),
});

export async function POST(request: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return handleRouteError(
        new Error("Authentication required."),
        "Authentication required.",
        401,
      );
    }

    /* ── Rate limit ──────────────────────────────────────────── */
    try {
      await enforceRateLimit({ name: "run-automation", identifier: user.id });
    } catch (error) {
      if (error instanceof RateLimitError) {
        return Response.json(error.toApiPayload(), { status: 429 });
      }
      throw error;
    }

    const body = runSchema.parse(await request.json());

    const automation = await getAutomationByIdForUser(user.id, body.automationId);
    if (!automation) {
      return jsonError("Automation not found.", 404);
    }

    /* ── Routing: deployed (orchestrator) or legacy ─────────── */
    const deployment = await getActiveDeployment({
      automationId: body.automationId,
      adapter: "n8n",
    });

    if (deployment) {
      let outcome;
      try {
        outcome = await startRun({
          automationId: body.automationId,
          userId: user.id,
          triggerKind: "manual",
          rawPayload: body.payload,
          manageCredits: true,
        });
      } catch (error) {
        if (error instanceof Error && /insufficient credits/i.test(error.message)) {
          await getCreditService().recordBlocked(user.id, automation.workflow.name);
          return jsonError(OUT_OF_CREDITS_MESSAGE, 402);
        }
        throw error;
      }
      log.info("Manual run handed to orchestrator.", { runId: outcome.runId });
      return Response.json({
        runId: outcome.runId,
        creditsCharged: outcome.creditsCharged,
        mode: "deployed",
      });
    }

    /* ── No deployment: refuse, never simulate ─────────────── */
    // The old local executor only PRETENDED to send (simulateStep) and charged
    // for it. Without a real deployment nothing runs and nothing is charged.
    log.info("No deployment found — run refused (nothing simulated, nothing charged).");
    return jsonError(NOT_DEPLOYED_MESSAGE, 409);
  } catch (error) {
    log.error("Request failed.", error);
    if (isWorkflowError(error)) {
      return Response.json(error.toApiPayload(), { status: error.httpStatus });
    }
    return handleRouteError(error, "Could not run automation.");
  }
}
