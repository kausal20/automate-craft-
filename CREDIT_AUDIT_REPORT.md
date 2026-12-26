# AutomateCraft credit system audit

26 Dec 2026. Code at `7d76d4b` (branch `connected-apps-fix`, which is also what production runs). The live database was read with SELECT queries only; nothing in it was changed.

No fixes have been made. The only file added is a test file, which is not committed.

## Verdict

**Broken.** Anyone signed in can give themselves unlimited credits today, on the live site, three different ways. Paid actions on the live site also cannot charge at all, because the database is missing the newest credit functions.

## Results

| # | Check | Status | Evidence |
|---|---|---|---|
| 1a | Signup grant | Pass, with a gap | 10 credits: `src/lib/auth.ts:160-205`, local `src/lib/credits/local-backend.ts:10-36`. **Gap:** live has 11 users but only 1 profile row. The other 10 have no balance row, so their real balance is 0. |
| 1b | Plan purchase grant | **Fail (critical)** | `src/app/api/subscribe/route.ts:6-40` grants plan credits to any signed-in user with no payment check. The pricing page calls it directly (`src/app/pricing/page.tsx:444-466`). |
| 1c | Plan change | Fail | Switching plans in the same month grants each plan in full: Starter, then Pro, gives 10 + 15,000 + 60,000. Test `src/lib/credits/audit.test.ts` "stacking". Reference is per plan and month: `src/lib/credit-store.ts:152-154`. |
| 1d | Renewal | Not built | Nothing renews. The month key only applies when `/api/subscribe` is called again (`src/lib/credit-store.ts:148-159`). There is no cron and no payment webhook. |
| 1e | Top-up | **Fail (critical)** | `src/app/api/buy-credits/route.ts:21-53` grants up to about 55,555 credits per call with no payment. A replay grants again, because the reference is random unless the client sends `Idempotency-Key` (`:50`). Test "replay" failed: 1,210 credits instead of 610. |
| 1f | Double-grant race | Pass | Two parallel subscription grants grant once (unique reference). Test "two concurrent grants" passes. There is no payment webhook to replay. |
| 2a | Chat AI reply | **Fail** | `src/app/api/chat/route.ts:392-402` charges 5 (or 10 for "ultra") **before** the reply and never refunds. Missing API key (`:449`), stream error (`:473`) and thrown error (`:480-485`) all keep the charge. Matches the 5 Dec loss of 10 credits (2 × 5). |
| 2b | Agent build | Pass (in code) | Charged once at confirm, refunded on any failure, kept only when the test run passes. See `src/lib/agent/production/service.ts:338-372,451` and `journey-credits.test.ts`. Cost is 5 plus the run cost (`service.ts:96-101`), not 50. |
| 2c | Preview | Pass | Free: `src/lib/credits/run-guard.ts:152-155`, `src/app/api/chat/route.ts:389-392`. |
| 2d | Workflow runs | Pass, with gaps | Charged first, then settled or refunded (`src/lib/credits/run-guard.ts:105-142`, `src/lib/execution/credits/reserver.ts`). **Gap 1:** the legacy runner only pretends to run steps (`src/lib/execution-engine.ts:55-96`) but still charges for that "success". **Gap 2:** automations the agent builds run in n8n and are never charged per run (no charging code for those runs exists). |
| 2e | Client-chosen charges | Fail | `/api/use-build-credit` (5) and `/api/use-run-credit` (1–2) let the browser decide what to charge for, and have no refund. `/api/chat` takes `ultraThinking` from the request body. |
| 3a | Atomic deduct | Pass in code, **Fail live** | Migration `supabase/migrations/20260614_credit_ledger.sql` locks the row (`FOR UPDATE`) and has a unique reference index. **Live has neither:** applied migrations are only `20260320`, `20260422` and `20260425`. There is no `credit_transactions_reference_type_uniq` index, and the functions are the old 4-argument versions. |
| 3b | Parallel overspend | Pass (local) / not verified (live) | 20 parallel 3-credit charges on 10 credits: 3 succeed, balance 1, never negative (test passes). Live never goes below 0: 0 negative rows. |
| 3c | Live paid actions work at all | **Fail** | The app calls the credit functions with 6 arguments; live only has 4-argument versions. Every charge therefore errors. Chat answers "Not enough credits" (`src/app/api/chat/route.ts:400-401`), and agent build confirm shows "not enough credits" even with a balance (`service.ts:344-347`). Live shows no charge has ever succeeded: 1 profile, 1 grant row of 10, no deduct rows. |
| 4a | Balance pill | Fail | The pill starts at 0 and then updates (`CreditsProvider.tsx:39-45`), which is the known 0→10 flip. For a user with no profile row the screen shows 10 (`credit-store.ts:63`) while charging uses 0 (`supabase-backend.ts:30`). |
| 4b | Usage page | **Fail** | `src/app/dashboard/credits/page.tsx`: the chart and heatmap use `Math.random()` (`:38`, `:73`). The cost table is hard-coded fake data such as "Support Ticket Router $64.20" (`:337-340`). It fetches no real data. `/dashboard/usage` redirects here. |
| 4c | One source of truth | Partly | Pill and dropdown share one `/api/credits` source. The usage page uses none. |
| 5a | At 0 credits | Partly | The server refuses and never goes negative (test passes). The chat shows it as an error message, not an upgrade or top-up prompt (`ChatContainer.tsx:279`). `UpgradeModal` is only used on the projects page. |
| 5b | 80% warning | **Fail** | None exists. `creditState` ("low" at 20% left) is computed in `/api/credits`, but no screen uses it. The dropdown bar divides usage by the current balance instead of the plan's monthly credits (`CreditsDropdown.tsx:31`). |
| 5c | Free plan enforced on the server | Pass for credits | Balance checks are on the server. The open-access guest gets unlimited free charges (`local-backend.ts:51`, test "guest"). |
| 6a | `/api/run-workflow` | Partly | Using another user's ID is blocked (`route.ts:160-165`). **Hole:** with no `userId`, anyone, even signed out, runs every step free (`:185`, test "anonymous"). |
| 6b | `/api/subscribe` gives free plans | **Fail (critical)** | Still open (see 1b). |
| 6c | `simulateStep` fakes sends | **Fail** | Still there (`src/lib/execution-engine.ts:55-96`) and charged (see 2d). |
| 6d | Users editing their own balance | **Fail (critical, live)** | Live `profiles`: the RLS rule `profiles_update_own` allows a user to update their own row, and the signed-in role may update `plan_credits` and `extra_credits`. With the public anon key and their own session, a user can set any balance. |
| 6e | Credit functions callable by users | **Fail (critical, live)** | Live `add_credits_atomic` and `deduct_credits_atomic` are `SECURITY DEFINER`, executable by any signed-in user, and do not check `auth.uid()`. A user can add credits to anyone, or drain anyone's credits, by passing any user ID. |
| 6f | Ledger and log tables writable | Fail (live) | The signed-in role has INSERT/UPDATE/DELETE on `credit_transactions`, `usage_logs` and `subscriptions`. RLS limits inserts to the service role, but `subscriptions` may be updated by its owner policy. Needs a closer look. |
| 7 | Ledger | Pass in code, partly live | `credit_transactions` stores who, type, amount, balance after, description, reference and metadata, written in the same transaction as the balance change. **Live:** without the unique index and the new functions, references are not enforced. Usage logs are separate. |
| 8 | Tests | See below | Full suite: 176 tests — 170 pass, 0 fail, 1 skipped (live test), 5 todo (known bugs). |

## Demo with a test account

I did **not** run this against the real app. `.env.local` points at the live Supabase database, and you said no production data changes.

The same behaviour was shown on the real credit code, using a throwaway local ledger:

| Case | Before | After | Test |
|---|---|---|---|
| Run succeeds | Balance charged for the run | Kept | `credits.test.ts` "orchestrator path" |
| Run fails | 10 | 10 | "legacy run: a run that fails costs 0" |
| Run throws an error | 10 | 10 | "legacy run: a run that throws costs 0" |
| Chat reply fails | — | **The 5 is kept** | "chat: a failed AI generation is refunded" — marked todo because it fails today |

To demo on a running app safely, I need either a separate Supabase project, or permission to run the dev server in local mode with the Supabase variables removed.

## The 5 Dec "10 → 0" bug

**Still broken in the code** (row 2a). Two failed chat replies at 5 each take the whole 10, with no refund.

It did not happen on the live database. The only live profile still has 10 and no deduct rows, so that test must have run against local data or an older deploy.

## Credit amounts that conflict

| Item | Code (`src/lib/plans.ts:11-15`) | Pricing page (`src/app/pricing/page.tsx:47-87`) | Your proposal |
|---|---|---|---|
| Free | 10 at signup | not shown | ₹0 |
| Starter | **15,000** | **500** credits for ₹999; extra tiers 1,000 / ₹1,899 and 2,000 / ₹3,499 | ₹999 |
| Plus | **30,000** | **1,500** for **₹2,000**; tiers 3,000 / ₹3,799 and 5,000 / ₹5,999 | ₹1,999 |
| Pro | **60,000** | **3,000** for **₹3,500**; tiers 5,000 / ₹5,499 and 10,000 / ₹9,999 | ₹3,499 |
| Tier plans (`_1k`, `_3k` and so on) | **Not accepted**: `plans.ts:28` rejects them | Sold on the page; choosing one silently fails with 400 | — |
| Yearly | 12 × monthly (Starter yearly = 180,000) | ₹9,990 / ₹19,990 / ₹34,990 per year | — |
| Top-up | 600 / 3,600 / 7,200 / 14,400 / 30,000, or custom from 600 at ₹1.8 each (`buy-credits/route.ts:5-42`) | Same packs in `BuyCreditsModal.tsx:22-26` (₹1,080 to ₹54,000) | ₹299 for 2,000 |
| Normal step | 1, plus 1–2 extra for some apps (`src/lib/workflow/cost/calculator.ts:36-46`) | "~5–8 credits" per automation (`how-credits-work/page.tsx:145`) | 1 |
| AI reply | 5, or 10 for ultra (`run-guard.ts:144-145`) | — | 5 |
| Agent build | 5 plus run cost (`service.ts:96-101`); `/api/use-build-credit` charges 5 | — | 50 |
| Low-credit warning | 20% left or under 100 (`service.ts:151-157`), not shown anywhere | — | at 80% used |

## Fixes, in order

Smallest fixes first within each level. Nothing is done until you approve.

**Now: these are live security holes**
1. **Live SQL, one statement block.** Revoke `UPDATE (plan_credits, extra_credits)` on `profiles` from the signed-in role, and revoke `EXECUTE` on both old credit functions from that role. This closes 6d and 6e. You paste it in the SQL Editor.
2. **Apply `supabase/migrations/20260614_credit_ledger.sql` live**, and backfill `profiles` for the 10 users without one. This makes live charging work at all (3a, 3c, 1a).
3. **`src/app/api/subscribe/route.ts` and `src/app/api/buy-credits/route.ts`:** stop granting without a verified payment. Return 501 until Razorpay is wired, or allow it only behind a server-side admin flag.
4. **`src/app/api/run-workflow/route.ts`:** require a signed-in user for every request, and charge the session user only.

**Money correctness**
5. **`src/app/api/chat/route.ts`:** refund the chat reservation on missing key, stream error or thrown error, or charge only on finish. Set the ultra cost on the server from the user's plan.
6. **`src/app/api/use-build-credit/route.ts` and `src/app/api/use-run-credit/route.ts`:** delete them, or make them server-only. Nothing in the UI calls them.
7. **`src/lib/credits/local-backend.ts:43-51,79`:** stop treating `guest-user` as free, and refuse charges when open access is on.
8. **`src/lib/execution-engine.ts`:** do not charge for simulated steps. Mark legacy runs as "simulated, free" or block them.
9. **`src/lib/credit-store.ts:152-214`:** one active plan grant per month; a plan change gives only the difference.
10. **Agent-built automations:** they run in n8n and are never charged per run. Add per-run settling from n8n executions, which is a bigger job.

**Numbers and display**
11. **One source for all credit numbers.** Agree the numbers first, then set them in `src/lib/plans.ts`, `src/app/pricing/page.tsx`, `src/components/dashboard/BuyCreditsModal.tsx`, `src/app/api/buy-credits/route.ts`, `src/lib/credits/run-guard.ts`, `src/lib/workflow/cost/calculator.ts` and `src/app/how-credits-work/page.tsx`. Either support the tier IDs or remove the tiers.
12. **`src/components/providers/CreditsProvider.tsx` and `CreditsDropdown.tsx`:**
    - show a loading state instead of 0;
    - divide usage by the monthly grant;
    - show the low-credit warning at 80% used;
    - on 402, show a top-up / upgrade prompt in the chat (`ChatContainer.tsx`).
13. **`src/app/dashboard/credits/page.tsx`:** replace the random and fake data with `/api/credits` and `/api/credit-transactions`, or hide the page.

## Tests added (not committed)

New file `src/lib/credits/audit.test.ts`, 12 tests:

- **7 pass:**
  - a failed run costs 0;
  - a thrown run costs 0;
  - parallel overspend never goes below 0;
  - one reference reserved in parallel is charged once;
  - concurrent subscription grants grant once;
  - plan stacking (documents current behaviour);
  - zero balance is refused and the run never starts.
- **5 marked todo (known bugs; they report without failing the suite):**
  - chat refund;
  - top-up replay;
  - payment check;
  - guest free usage;
  - anonymous run-workflow.

**Still not covered:**
- the Supabase functions under real parallel load (needs a test database);
- a payment webhook replay (there is no payment webhook yet);
- the chat route end to end.
