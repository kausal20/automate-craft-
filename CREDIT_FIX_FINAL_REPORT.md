# AutomateCraft credit system: final report

26 December 2026. Branch `credit-fix`, commits `4acef89` to `79fa44d`. Nothing on this branch is pushed, merged or deployed yet.

## Verdict

**The code works, with the gaps listed below. The live site is still not safe until this branch is deployed.**

- **Database:** the live database fixes are applied and checked.
- **Code:** every audit row passes, with evidence from tests and a local demo.
- **Live site:** it still runs the old code (`7d76d4b`). On the live site today:
  - `/api/subscribe` and `/api/buy-credits` give credits without payment;
  - chat keeps the fee when a reply fails.

  Deploying `credit-fix` closes these.

## Every audit row

| # | Check | Now | Evidence |
|---|---|---|---|
| 1a | Signup grant | **Pass** | 200 credits with one ledger row: `src/lib/auth.ts`, `src/lib/credits/local-backend.ts`. Live: 10 users backfilled at 200. Demo: signup showed 200. |
| 1b | Plan purchase grant | **Pass (code)** | 501 "Payments are opening soon" unless the user's verified email is in `CREDIT_ADMIN_GRANT_EMAILS`. Demo: `plan_pro_yearly` refused with 501. Test: "payments: … refuse to grant (501)". |
| 1c | Plan change | **Pass** | One grant per user per month; an upgrade adds only the difference; a downgrade adds nothing until next cycle. Test "plans: no stacking". |
| 1d | Renewal | **Gap** | One grant per month is guaranteed, but nothing triggers it yet. Needs the Razorpay webhook or a monthly job. |
| 1e | Top-up | **Pass (code)** | One pack only, ₹299 for 2,000. Needs `Idempotency-Key`; a replay grants once. Payment-gated (501). Tests "top-up: replayed …" and "no key …". |
| 1f | Double-grant race | **Pass** | Test "two concurrent grants … grant once". The parallel renewal test passes. |
| 2a | Chat AI reply | **Pass** | 5 credits kept only when a reply finishes; every failure refunds. Demo: missing-key reply charged 5, then refunded 5 (balance 198 → 198). Regression test "5 Dec 10->0". |
| 2b | Agent build | **Pass (tests)** | Flat 50 including the test run, refunded on failure. Test now proves 50 charged and 50 refunded. Not run live: n8n isn't configured. |
| 2c | Preview | **Pass** | Free: agent messages cost 0. |
| 2d | Workflow runs | **Pass, one gap** | 1 credit per step, a failed run costs 0, simulated runs refused (409). Demo: 2-step run cost 2; failed run refunded 2. **Gap:** runs of agent-built automations inside n8n are not charged per run. |
| 2e | Browser-decided charges | **Pass** | `/api/use-build-credit` and `/api/use-run-credit` deleted (demo: 404). Ultra is decided by plan on the server. |
| 3a | Atomic, locked charges | **Pass (live verified)** | New 6-argument functions installed with row locking and the unique reference index; old ones dropped. |
| 3b | Parallel overspend | **Pass** | Demo: 20 parallel 30-credit runs on 200 → 6 paid, 14 refused, balance exactly 20, lowest balance 20. Tests cover it too. |
| 3c | Live paid actions work | **Database ready, needs deploy** | Live functions match the code now. Real live charging is unverified until deploy. |
| 4a | Balance pill | **Pass (browser)** | Loader instead of a fake 0; amber or red when low or empty. Screenshot: amber pill showing 20. |
| 4b | Credits page | **Pass (browser)** | Real balance, plan, usage and history; random charts and fake table removed. Screenshot. |
| 4c | One source of truth | **Pass** | `src/lib/plans.ts`. A grep test finds no stray old numbers in `src`. |
| 5a | At 0 credits | **Pass (browser)** | Chat shows "ACTION NEEDED — Not enough credits for this. Nothing was charged. Top up or upgrade…". Banner offers Top up / Upgrade. Runs get 402. Balance never went below 0. |
| 5b | 80% warning | **Pass (browser)** | At 180 of 200 used: amber pill, banner, dropdown warning. Test "creditState". |
| 5c | Free limits on the server | **Pass (tests)** | 3rd active automation and 3rd app connection refused before any charge. Not clicked through in the browser. |
| 6a | `/api/run-workflow` | **Pass** | Demo: signed out → 401; another user's id → 403; `mock_action` refused and refunded. |
| 6b | `/api/subscribe` free plans | **Pass (code)** | See 1b. |
| 6c | `simulateStep` fake sends | **Pass** | No route calls the simulated runner any more. Test checks the routes. |
| 6d | Users editing their own balance | **Pass (live verified)** | Revoked; signed-in users can only read their own rows. |
| 6e | Credit functions callable by users | **Pass (live verified)** | Execute allowed for the server only. |
| 6f | Ledger tables writable | **Pass (live verified)** | Open write policies dropped; signed-out visitors have no access. |
| 7 | Ledger | **Pass** | Every movement has type, amount, balance after, reference and description, plus the purse split. Demo history matches the balance exactly. |
| 8 | Tests | **Pass** | 198 tests, 197 pass, 0 fail, 1 skipped (the live test). Typecheck 0 errors, lint 0 errors. |

## Found during Phase 4, fixed

1. **Reference reuse across users.** A reference already charged to one user counted as "already paid" for another. The test harness hit this and a build went free. Real IDs are random, but the service now refuses it (`src/lib/credits/service.ts`).
2. **Half-written local file.** In local mode, a request reading the data file mid-write saw a half-written file and answered "Authentication required". It hit 3 of 20 parallel requests; no money moved. Writes are now atomic (`src/lib/local-store.ts`).
3. **Local accounts couldn't open the dashboard.** Local sessions dropped the verified-email flag, so local accounts always bounced to "verify email" (`src/lib/auth.ts`).
4. **Display.** The pill tooltip covered the open dropdown, and the "Buy credits" button wrapped.
5. **Vacuous test.** One test I wrote silently skipped itself; it now really runs.

## Files changed

- **Credit core:** `src/lib/plans.ts` (the single source), `src/lib/credits/{costs,service,run-guard,payment-gate,local-backend,index}.ts`, `src/lib/credit-store.ts`, `src/lib/local-store.ts`, `src/lib/workflow/cost/calculator.ts`, `src/lib/execution/credits/reserver.ts`.
- **Routes:**
  - `src/app/api/{subscribe,buy-credits,chat,run-workflow,run-automation,credits}/route.ts`
  - `src/app/api/webhook/[id]/route.ts`
  - `src/app/api/connections/[integration]/connect/route.ts`
  - deleted `src/app/api/use-build-credit` and `src/app/api/use-run-credit`.
- **Agent:** `src/lib/agent/production/{service,types,errors,index}.ts`.
- **Auth:** `src/lib/auth.ts` (signup grant 200, local verified flag).
- **Screens:** pricing page and layout, how-credits-work, credits page, docs, signup, startups, home preview and proof copy, `CreditsDropdown`, `CreditsProvider`, `BuyCreditsModal`, `ChatWrapper`, new `CreditNotice`.
- **SQL:** `supabase/manual/20261226_credit_holes_revoke.sql` and `20261226_credit_ledger_apply.sql`.
- **Tests:** `src/lib/credits/audit.test.ts` (new) and `credits.test.ts`, plus the agent test harness.

Your own uncommitted edits were never committed: `auth.ts`, the pricing-page coin icon, the docs page and others.

## SQL still to run live

None. Both files were applied on 26 December 2026 with your go-ahead, and the before/after checks passed. The demo never touched the live database: 11 users and 11 credit rows before and after.

## Remaining risks

1. **The live site runs the old code until `credit-fix` is deployed.** Free plan/top-up grants and the chat no-refund bug are still live there.
2. **No payment flow.** Plans and top-ups return "payments opening soon". The Razorpay webhook must grant the plan, with the payment ID as reference, and renew it monthly.
3. **No monthly renewal job.** Includes the Free plan's monthly 200 and the monthly credits on yearly plans.
4. **Agent-built automations are not charged per run** inside n8n. They need per-run settling from n8n executions.
5. **Ultra Thinking costs 10** on Plus and Pro. The spec only says "AI reply = 5"; confirm.
6. **The chat banner refreshes every 20 seconds,** not instantly. Instant needs an edit to `ChatContainer.tsx`, which holds your uncommitted work.
7. **The sidebar still says "Usage Intelligence"** for the credits page (`DashboardShell.tsx` has your uncommitted edits).
8. **No build-confirm screen exists yet.** The out-of-credits and plan-limit answers for builds exist only in the API.
9. **"2 basic connectors" is enforced as "2 connected apps".** No list of "basic" apps was defined.
10. **The admin manual grant** needs a verified email. Local-mode accounts are treated as verified only for the dashboard; the grant itself was not tested live.
