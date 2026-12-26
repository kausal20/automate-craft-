/**
 * The app-wide credit service. Picks the Supabase ledger when Supabase is
 * configured, otherwise the local file ledger. Server-side only.
 */

import { isSupabaseMode } from "@/lib/env";
import { localLedgerBackend } from "./local-backend";
import { CreditService } from "./service";
import { supabaseLedgerBackend } from "./supabase-backend";

export * from "./service";
export { ensureLocalCreditUser } from "./local-backend";

let instance: CreditService | null = null;
let instanceMode: boolean | null = null;

export function getCreditService(): CreditService {
  const supabase = isSupabaseMode();
  if (!instance || instanceMode !== supabase) {
    instance = new CreditService(supabase ? supabaseLedgerBackend : localLedgerBackend);
    instanceMode = supabase;
  }
  return instance;
}

const IDEMPOTENCY_KEY = /^[A-Za-z0-9_.:-]{8,120}$/;

/**
 * Reference for one user action that has no natural id (an API call), built
 * from the client's Idempotency-Key and scoped to the user. No valid key ->
 * null: callers must refuse the request rather than invent a random reference
 * (a random one would let a replayed request move credits twice).
 */
export function actionReference(kind: string, userId: string, idempotencyKey?: string | null): string | null {
  if (!idempotencyKey || !IDEMPOTENCY_KEY.test(idempotencyKey)) return null;
  return `${kind}:${userId}:${idempotencyKey}`;
}
