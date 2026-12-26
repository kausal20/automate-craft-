import { z } from "zod";
import { createLogger } from "@/lib/logger";
import { getCurrentUser } from "@/lib/auth";
import { getCreditService } from "@/lib/credits";
import { appendRow } from "@/lib/google-sheets";
import {
  createWorkflowRun,
  completeWorkflowRun,
  createStepLog,
} from "@/lib/workflow-run-store";
import { MAX_RUN_STEPS, RUN_DEADLINE_MS } from "@/lib/credits/stale-runs";
import {
  checkCredits,
  deductWorkflowCredits,
  sweepStaleRuns,

  type CreditDeductionResult,
} from "@/lib/workflow-credits";

/* LOGIC EXPLAINED:
This route accepts a workflow, runs each step one by one, and returns the
result of every step. The logic is intentionally simple: validate the input,
loop through the steps in order, run a small handler for each supported step
type, and stop immediately if one step fails. This keeps the API predictable
and easy to debug while the product foundation is still being built.
*/

const log = createLogger("api/run-workflow");

// The run must finish well inside this; RUN_DEADLINE_MS stops it earlier and
// refunds. Anything that still dies here is refunded by sweepStaleRuns.
export const maxDuration = 60;

const stepSchema = z.object({
  type: z.string().min(1, "Step type is required."),
  config: z.record(z.string(), z.unknown()).default({}),
});

const stepsSchema = z
  .array(stepSchema)
  .min(1, "Workflow must include at least one step.")
  .max(MAX_RUN_STEPS, `A workflow can have at most ${MAX_RUN_STEPS} steps.`);

const requestSchema = z
  .object({
    workflow: z
      .object({
        steps: stepsSchema,
      })
      .optional(),
    steps: stepsSchema.optional(),
    userId: z.string().min(1).optional(),
    workflowId: z.string().min(1).optional(),
  })
  .refine((value) => Boolean(value.workflow?.steps || value.steps), {
    message: "Workflow steps are required.",
  });

type WorkflowStep = z.infer<typeof stepSchema>;

type StepResult = {
  step: string;
  status: "success" | "fail";
  output: unknown;
};

function getStringConfig(step: WorkflowStep, key: string): string | undefined {
  const value = step.config[key];

  return typeof value === "string" ? value : undefined;
}

function getNumberConfig(step: WorkflowStep, key: string): number | undefined {
  const value = step.config[key];

  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function getStepName(step: WorkflowStep, index: number): string {
  const configuredName = getStringConfig(step, "name");

  if (configuredName) {
    return configuredName;
  }

  return `Step ${index + 1}: ${step.type}`;
}

function waitForDelay(milliseconds: number) {
  return new Promise<void>((resolve) => {
    setTimeout(resolve, milliseconds);
  });
}

async function runStep(step: WorkflowStep) {
  switch (step.type) {
    case "log": {
      const message = getStringConfig(step, "message") || "Log step completed.";
      log.info("Workflow log step:", message);
      return { message };
    }

    case "delay": {
      const configuredMs = getNumberConfig(step, "ms") ?? 1000;
      const safeMs = Math.max(0, Math.min(configuredMs, 10000));

      await waitForDelay(safeMs);

      return { waitedMs: safeMs };
    }

    // "mock_action" was removed: it reported success for work that never
    // happened, and charged for it. Unknown step types fail below (refunded).

    case "google_sheets.append_row": {
      const sheetId = getStringConfig(step, "sheetId");
      const accessToken = getStringConfig(step, "accessToken");
      const rawValues = step.config.values;

      if (!sheetId) {
        throw new Error("google_sheets.append_row requires a \"sheetId\" in config.");
      }

      if (!accessToken) {
        throw new Error("google_sheets.append_row requires an \"accessToken\" in config.");
      }

      if (!Array.isArray(rawValues) || rawValues.length === 0) {
        throw new Error("google_sheets.append_row requires a non-empty \"values\" array in config.");
      }

      const values = rawValues.map((v) => String(v));
      const result = await appendRow(accessToken, sheetId, values);

      log.info("Google Sheets append_row step completed.", result);

      return {
        updatedRange: result.updatedRange,
        updatedRows: result.updatedRows,
        message: result.message,
      };
    }

    default:
      throw new Error(`Unsupported step type: ${step.type}`);
  }
}

export async function POST(request: Request) {
  const stepResults: StepResult[] = [];
  let runRecord: Awaited<ReturnType<typeof createWorkflowRun>> | null = null;
  let creditResult: CreditDeductionResult | null = null;
  let creditReference: string | null = null;
  let chargedUserId: string | null = null;

  log.info("Request received.");

  try {
    // Every request needs a signed-in user, and the session user is the ONLY
    // one ever charged. A body.userId that differs from the session is refused.
    const sessionUser = await getCurrentUser();
    if (!sessionUser) {
      return Response.json({ success: false, steps: [], error: "Authentication required." }, { status: 401 });
    }

    const body = requestSchema.parse(await request.json());
    const steps = body.workflow?.steps ?? body.steps ?? [];

    if (body.userId && body.userId !== sessionUser.id) {
      return Response.json({ success: false, steps: [], error: "Not allowed." }, { status: 403 });
    }
    const userId = sessionUser.id;
    const deadline = Date.now() + RUN_DEADLINE_MS;

    // Give back charges for this user's earlier runs that died mid-way.
    await sweepStaleRuns(userId);

    log.debug("Workflow execution started.", {
      userId,
      stepCount: steps.length,
    });

    // --- Create workflow run record ---
    try {
      runRecord = await createWorkflowRun({
        userId,
        workflowId: body.workflowId ?? null,
      });
      log.info("Workflow run created.", { runId: runRecord.id });
    } catch (trackingError) {
      // Logging failure should not block execution
      log.warn("Could not create workflow run record.", trackingError);
    }

    // --- Credit gate: check & deduct before execution (always) ---
    {
      const creditCheck = await checkCredits(userId, steps.length);

      if (!creditCheck.allowed) {
        await getCreditService().recordBlocked(userId, null);
        log.warn("Workflow blocked: insufficient credits.", {
          userId,
          cost: creditCheck.cost,
          available: creditCheck.currentCredits,
        });

        // Mark the run as failed if it was created
        if (runRecord) {
          try {
            await completeWorkflowRun(runRecord.id, "failed");
          } catch (completeError) {
            log.warn("Could not finalize failed workflow run.", completeError);
          }
        }

        return Response.json(
          {
            success: false,
            runId: runRecord?.id ?? null,
            steps: [],
            error: creditCheck.error,
            creditsRequired: creditCheck.cost,
            creditsAvailable: creditCheck.currentCredits,
          },
          { status: 402 },
        );
      }

      // Deduct credits
      creditReference = runRecord?.id ?? `run-workflow:${crypto.randomUUID()}`;
      chargedUserId = userId;
      creditResult = await deductWorkflowCredits({
        userId,
        cost: creditCheck.cost,
        referenceId: creditReference,
      });

      if (!creditResult.success) {
        log.error("Credit deduction failed after check passed.", creditResult);

        if (runRecord) {
          try {
            await completeWorkflowRun(runRecord.id, "failed");
          } catch (completeError) {
            log.warn("Could not finalize failed workflow run.", completeError);
          }
        }

        return Response.json(
          {
            success: false,
            runId: runRecord?.id ?? null,
            steps: [],
            error: creditResult.error ?? "Credit deduction failed.",
            creditsRequired: creditResult.cost,
            creditsAvailable: creditResult.remainingCredits,
          },
          { status: 402 },
        );
      }

      log.info("Credits deducted.", {
        cost: creditResult.cost,
        remaining: creditResult.remainingCredits,
      });
    }

    for (let index = 0; index < steps.length; index += 1) {
      const step = steps[index];
      const stepName = getStepName(step, index);

      try {
        // Stopped or out of time: fail the run here, which refunds it in full.
        if (request.signal.aborted) {
          throw new Error("The run was stopped before it finished. Nothing was charged.");
        }
        if (Date.now() > deadline) {
          throw new Error("The run took too long and was stopped. Nothing was charged.");
        }

        log.info("Running workflow step.", { step: stepName, type: step.type });

        const output = await runStep(step);

        stepResults.push({
          step: stepName,
          status: "success",
          output,
        });

        // --- Log successful step ---
        if (runRecord) {
          try {
            await createStepLog({
              runId: runRecord.id,
              stepName,
              status: "success",
              output,
            });
          } catch (logError) {
            log.warn("Could not log step result.", logError);
          }
        }
      } catch (stepError) {
        const message =
          stepError instanceof Error ? stepError.message : "Workflow step failed.";

        log.error("Workflow step failed.", {
          step: stepName,
          error: stepError,
        });

        stepResults.push({
          step: stepName,
          status: "fail",
          output: message,
        });

        // --- Log failed step ---
        if (runRecord) {
          try {
            await createStepLog({
              runId: runRecord.id,
              stepName,
              status: "failed",
              error: message,
            });
          } catch (logError) {
            log.warn("Could not log step failure.", logError);
          }
        }

        // --- A failed run costs 0: refund the whole reservation ---
        if (chargedUserId && creditReference) {
          await getCreditService().refund({
            userId: chargedUserId,
            referenceId: creditReference,
            description: "Refund for a workflow that failed",
          });
          creditResult = creditResult ? { ...creditResult, cost: 0 } : creditResult;
        }

        // --- Mark run as failed ---
        if (runRecord) {
          try {
            await completeWorkflowRun(runRecord.id, "failed");
          } catch (completeError) {
            log.warn("Could not finalize failed workflow run.", completeError);
          }
        }

        return Response.json(
          {
            success: false,
            runId: runRecord?.id ?? null,
            steps: stepResults,
            error: message,
            creditsUsed: creditResult?.cost ?? 0,
            remainingCredits: creditResult?.remainingCredits ?? null,
          },
          { status: 400 },
        );
      }
    }

    log.info("Workflow execution finished successfully.");

    // --- Mark run as success ---
    if (runRecord) {
      try {
        await completeWorkflowRun(runRecord.id, "success");
      } catch (completeError) {
        log.warn("Could not finalize successful workflow run.", completeError);
      }
    }

    return Response.json({
      success: true,
      runId: runRecord?.id ?? null,
      steps: stepResults,
      creditsUsed: creditResult?.cost ?? 0,
      remainingCredits: creditResult?.remainingCredits ?? null,
    });
  } catch (error) {
    const message =
      error instanceof z.ZodError
        ? error.issues[0]?.message || "Invalid workflow payload."
        : error instanceof Error
          ? error.message
          : "Could not run workflow.";

    log.error("Workflow request failed.", error);

    // --- Unexpected error: nothing is known to have completed, refund in full ---
    if (chargedUserId && creditReference) {
      try {
        await getCreditService().refund({ userId: chargedUserId, referenceId: creditReference, description: "Refund for a workflow that did not finish" });
      } catch (refundError) {
        log.error("Refund after unexpected error failed.", refundError);
      }
    }

    // --- Mark run as failed on unexpected error ---
    if (runRecord) {
      try {
        await completeWorkflowRun(runRecord.id, "failed");
      } catch (completeError) {
        log.warn("Could not finalize errored workflow run.", completeError);
      }
    }

    return Response.json(
      {
        success: false,
        runId: runRecord?.id ?? null,
        steps: stepResults,
        error: message,
        creditsUsed: creditResult?.cost ?? 0,
        remainingCredits: creditResult?.remainingCredits ?? null,
      },
      { status: error instanceof z.ZodError ? 400 : 500 },
    );
  }
}
