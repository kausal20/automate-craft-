/**
 * Workflow cost calculator.
 *
 * Two distinct costs:
 *
 * 1. GENERATION COST — credits charged when the AI generates a workflow.
 *    Depends on tier (standard vs ultra) and is independent of the
 *    workflow's complexity.
 *
 * 2. EXECUTION COST — credits charged each time the workflow runs.
 *    One flat STEP_COST per step (no per-app surcharges). A run is charged
 *    only when it succeeds; a failed run is refunded in full.
 *
 * Both costs are pure functions of their inputs. No I/O, no state.
 * They can be invoked from API routes for credit checks, from the
 * frontend (via API) for cost previews, and from execution adapters
 * for accurate ledger entries.
 */

import type { SupportedIntegration, WorkflowIR } from "../schema";
import { STEP_COST } from "@/lib/credits/costs";

/* ─── Generation cost ────────────────────────────────────────────── */

export type GenerationTier = "standard" | "ultra";

const GENERATION_COSTS: Record<GenerationTier, number> = {
  standard: 5,
  ultra: 10,
};

export function calculateGenerationCost(tier: GenerationTier): number {
  return GENERATION_COSTS[tier];
}

/* ─── Execution cost ─────────────────────────────────────────────── */

/** Every step costs the same: STEP_COST (1 credit). No per-app surcharges. */
const BASE_STEP_COST = STEP_COST;

const INTEGRATION_SURCHARGES: Partial<Record<SupportedIntegration, number>> = {};

export type ExecutionCostBreakdown = {
  total: number;
  baseCost: number;
  integrationSurcharge: number;
  perStep: Array<{
    stepId: string;
    base: number;
    surcharge: number;
    integration: SupportedIntegration | null;
  }>;
};

export function calculateExecutionCost(workflow: WorkflowIR): ExecutionCostBreakdown {
  let baseCost = 0;
  let integrationSurcharge = 0;
  const perStep: ExecutionCostBreakdown["perStep"] = [];

  for (const step of workflow.steps) {
    const surcharge = step.integration
      ? INTEGRATION_SURCHARGES[step.integration] ?? 0
      : 0;
    baseCost += BASE_STEP_COST;
    integrationSurcharge += surcharge;
    perStep.push({
      stepId: step.id,
      base: BASE_STEP_COST,
      surcharge,
      integration: step.integration ?? null,
    });
  }

  return {
    total: baseCost + integrationSurcharge,
    baseCost,
    integrationSurcharge,
    perStep,
  };
}
