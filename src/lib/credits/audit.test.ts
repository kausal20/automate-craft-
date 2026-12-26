/**
 * Credit audit tests (26 Dec 2026). Real credit service on the real local
 * ledger in a throwaway folder; no live services, no Supabase.
 *
 * Tests marked `todo` describe a KNOWN BUG found by the audit. They run and
 * report, but do not fail the suite. Drop the `todo` once the fix lands.
 */
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SANDBOX = mkdtempSync(path.join(tmpdir(), "ac-credit-audit-"));
process.chdir(SANDBOX);
delete process.env.NEXT_PUBLIC_SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_ROLE_KEY;

type Mods = {
  credits: typeof import("./index.ts");
  guard: typeof import("./run-guard.ts");
  store: typeof import("../credit-store.ts");
};
let m: Mods;

before(async () => {
  m = {
    credits: await import("./index.ts"),
    guard: await import("./run-guard.ts"),
    store: await import("../credit-store.ts"),
  };
});

let seq = 0;
const newUser = () => `00000000-0000-4000-9000-${String(++seq).padStart(12, "0")}`;
const src = (rel: string) => readFileSync(fileURLToPath(new URL(`../../${rel}`, import.meta.url)), "utf8");

/* ── 1. Failed generation must cost 0 ─────────────────────────────── */

/** Reserve a chat fee the way /api/chat does, then return a ChatCharge for it. */
async function chatReply(u: string, ref: string) {
  const svc = m.credits.getCreditService();
  const r = await svc.reserve({ userId: u, amount: 5, referenceId: ref, description: "Chat Generation" });
  assert.equal(r.ok, true);
  return new m.guard.ChatCharge({ userId: u, referenceId: ref, cost: 5 });
}

test("chat regression (5 Dec 10->0): two failed replies leave the balance unchanged", async () => {
  const svc = m.credits.getCreditService();
  const u = newUser();
  assert.equal(await svc.balance(u), 10);
  const a = await chatReply(u, `chat:a:${u}`);
  await a.fail("provider error");
  await a.finalize();
  const b = await chatReply(u, `chat:b:${u}`);
  await b.finished({ finishReason: "error", text: "" });
  await b.finalize();
  assert.equal(await svc.balance(u), 10, "both 5-credit fees refunded");
});

test("chat: every failure path refunds once — missing key, error, disconnect, empty reply, no finish", async () => {
  const svc = m.credits.getCreditService();
  const u = newUser();
  const paths: Array<(c: InstanceType<typeof m.guard.ChatCharge>) => Promise<void>> = [
    (c) => c.fail("AI key missing"),
    (c) => c.fail("client disconnected"),
    (c) => c.finished({ finishReason: "stop", text: "   " }),
    (c) => c.finalize(),
    async (c) => { await c.fail("stream error"); await c.fail("request error"); await c.finalize(); },
  ];
  for (const [i, run] of paths.entries()) await run(await chatReply(u, `chat:p${i}:${u}`));
  assert.equal(await svc.balance(u), 10);
  const refunds = (await svc.findReservation(`chat:p4:${u}`)) ? 1 : 0;
  assert.equal(refunds, 1);
});

test("chat: a finished reply with text keeps exactly 5; later failure signals do not refund it", async () => {
  const svc = m.credits.getCreditService();
  const u = newUser();
  const c = await chatReply(u, `chat:ok:${u}`);
  await c.finished({ finishReason: "stop", text: "Here is your answer." });
  await c.fail("late stream close");
  await c.finalize();
  assert.equal(c.succeeded, true);
  assert.equal(await svc.balance(u), 5);
});

test("chat: the route wires refunds to every ending and Ultra is decided by plan, not the request", () => {
  const chat = src("app/api/chat/route.ts");
  for (const hook of [/charge\?\.fail\("AI key missing"\)/, /onError: async[\s\S]{0,160}charge\?\.fail\("provider error"\)/,
    /onAbort: async[\s\S]{0,80}charge\?\.fail\("client disconnected"\)/, /onFinish: async \(\{ finishReason, text \}\)[\s\S]{0,80}charge\?\.finished/,
    /await charge\?\.finalize\(\)/, /void charge\?\.fail\("stream error"\)/, /await charge\?\.fail\("request error"\)/, /abortSignal: req\.signal/]) {
    assert.match(chat, hook);
  }
  assert.doesNotMatch(chat, /ultraThinking = false \}/, "the body flag is not used directly");
  assert.match(chat, /chatUltraAllowed\(true, \(await getUserCredits\(user\.id\)\)\.planId\)/);
  assert.equal(m.guard.chatUltraAllowed(true, null), false, "free user asking for Ultra gets standard");
  assert.equal(m.guard.chatUltraAllowed(true, "plan_starter"), false);
  assert.equal(m.guard.chatUltraAllowed(true, "plan_plus"), true);
  assert.equal(m.guard.chatUltraAllowed(true, "plan_pro_yearly"), true);
  assert.equal(m.guard.chatUltraAllowed("true", "plan_pro"), false, "only a real boolean");
  assert.equal(m.guard.chatChargeFor({ isAgentMessage: false, ultraThinking: false, freeTestMode: false }), 5);
});

test("legacy run: a run that fails costs 0 and leaves the balance unchanged", async () => {
  const svc = m.credits.getCreditService();
  const u = newUser();
  const before = await svc.balance(u);
  const out = await m.guard.chargeForRun({
    userId: u, amount: 3, referenceId: `audit-fail:${u}`, description: "run", automationName: "Audit",
    run: async () => ({ status: "error" }), succeeded: (r) => r.status === "success",
  });
  assert.equal(out.ok, true);
  if (out.ok) assert.equal(out.charged, 0);
  assert.equal(await svc.balance(u), before);
});

test("legacy run: a run that throws costs 0 and leaves the balance unchanged", async () => {
  const svc = m.credits.getCreditService();
  const u = newUser();
  const before = await svc.balance(u);
  await assert.rejects(m.guard.chargeForRun({
    userId: u, amount: 3, referenceId: `audit-throw:${u}`, description: "run", automationName: "Audit",
    run: async () => { throw new Error("adapter down"); }, succeeded: () => true,
  }));
  assert.equal(await svc.balance(u), before);
});

/* ── 2. Parallel overspend ────────────────────────────────────────── */

test("parallel: 20 concurrent 3-credit reservations on a 10-credit balance never go below zero", async () => {
  const svc = m.credits.getCreditService();
  const u = newUser(); // welcome grant: 10
  assert.equal(await svc.balance(u), 10);
  const results = await Promise.all(
    Array.from({ length: 20 }, (_, i) => svc.reserve({ userId: u, amount: 3, referenceId: `par:${u}:${i}`, description: "parallel" })),
  );
  const ok = results.filter((r) => r.ok).length;
  assert.equal(ok, 3, "exactly floor(10/3) reservations succeed");
  assert.equal(await svc.balance(u), 1);
});

test("parallel: the same reference reserved 10 times at once is charged once", async () => {
  const svc = m.credits.getCreditService();
  const u = newUser();
  await Promise.all(Array.from({ length: 10 }, () => svc.reserve({ userId: u, amount: 4, referenceId: `same:${u}`, description: "dup" })));
  assert.equal(await svc.balance(u), 6);
});

/* ── 3. Double grants ─────────────────────────────────────────────── */

test("subscription: two concurrent grants for the same plan + month grant once", async () => {
  const svc = m.credits.getCreditService();
  const u = newUser();
  const now = new Date("2026-12-26T10:00:00Z");
  await Promise.all([m.store.grantSubscriptionCredits(u, "plan_starter", now), m.store.grantSubscriptionCredits(u, "plan_starter", now)]);
  assert.equal(await svc.balance(u), 10 + 15000);
});

test("plans: no stacking — upgrade mid-month adds only the difference; downgrade and repeats add nothing", async () => {
  const svc = m.credits.getCreditService();
  const u = newUser();
  const now = new Date("2026-12-26T10:00:00Z");
  const a = await m.store.applyPlanGrant(u, "plan_starter", now);
  assert.deepEqual(a, { ok: true, decision: { action: "grant_full", amount: 15000 } });
  const b = await m.store.applyPlanGrant(u, "plan_pro", now);
  assert.deepEqual(b, { ok: true, decision: { action: "grant_difference", amount: 45000 } });
  const c = await m.store.applyPlanGrant(u, "plan_starter", now);
  assert.deepEqual(c, { ok: true, decision: { action: "none", reason: "downgrade_next_cycle" } });
  const d = await m.store.applyPlanGrant(u, "plan_pro", now);
  assert.deepEqual(d, { ok: true, decision: { action: "none", reason: "same_plan" } });
  assert.equal(await svc.balance(u), 10 + 60000, "never more than the top plan's month");
});

test("plans: plus -> pro upgrade after starter -> plus counts every earlier grant", async () => {
  const svc = m.credits.getCreditService();
  const u = newUser();
  const now = new Date("2026-12-10T10:00:00Z");
  await m.store.applyPlanGrant(u, "plan_starter", now);
  await m.store.applyPlanGrant(u, "plan_plus", now);
  await m.store.applyPlanGrant(u, "plan_pro", now);
  await m.store.applyPlanGrant(u, "plan_pro", now);
  assert.equal(await svc.balance(u), 10 + 60000);
});

test("plans: renewal grants once per month; a replay in the same month is a no-op; downgrade applies next cycle", async () => {
  const svc = m.credits.getCreditService();
  const u = newUser();
  await m.store.applyPlanGrant(u, "plan_pro", new Date("2026-11-03T10:00:00Z"));
  await Promise.all([
    m.store.applyPlanGrant(u, "plan_starter", new Date("2026-12-03T10:00:00Z")),
    m.store.applyPlanGrant(u, "plan_starter", new Date("2026-12-03T10:00:00Z")),
  ]);
  assert.equal(await svc.balance(u), 10 + 60000 + 15000, "Dec renews at the cheaper plan, once");
  assert.deepEqual(m.store.planGrantDecision(null, 15000), { action: "grant_full", amount: 15000 });
  assert.deepEqual(m.store.planGrantDecision(15000, 30000), { action: "grant_difference", amount: 15000 });
  assert.deepEqual(m.store.planGrantDecision(30000, 15000), { action: "none", reason: "downgrade_next_cycle" });
});

test("top-up: a replayed request (same Idempotency-Key) grants once and reports the replay", async () => {
  const svc = m.credits.getCreditService();
  const u = newUser();
  const ref = m.credits.actionReference("purchase", u, "key-12345678")!;
  const first = await svc.grant({ userId: u, amount: 600, kind: "purchase", referenceId: ref, description: "top-up" });
  const second = await svc.grant({ userId: u, amount: 600, kind: "purchase", referenceId: ref, description: "top-up" });
  assert.deepEqual(first, { ok: true, alreadyGranted: false });
  assert.deepEqual(second, { ok: true, alreadyGranted: true });
  assert.equal(await svc.balance(u), 10 + 600);
});

test("top-up: no key (or a bad one) gives no reference, and the route refuses the request", () => {
  assert.equal(m.credits.actionReference("purchase", "u1", null), null);
  assert.equal(m.credits.actionReference("purchase", "u1", "short"), null);
  assert.equal(m.credits.actionReference("purchase", "u1", "bad key with spaces"), null);
  assert.notEqual(m.credits.actionReference("purchase", "u1", "same-key-123"), m.credits.actionReference("purchase", "u2", "same-key-123"), "keys are scoped per user");
  const route = src("app/api/buy-credits/route.ts");
  assert.match(route, /if \(!referenceId\)[\s\S]{0,120}status: 400/);
  assert.doesNotMatch(route, /randomUUID/);
  assert.match(src("components/dashboard/BuyCreditsModal.tsx"), /"Idempotency-Key": purchaseKey\.current/);
});

test("payments: plan and top-up routes refuse to grant (501) before any grant code runs", () => {
  for (const route of ["app/api/subscribe/route.ts", "app/api/buy-credits/route.ts"]) {
    const code = src(route);
    const gate = code.indexOf("if (!isAdminGrantAllowed(user))");
    assert.ok(gate > 0, `${route} checks the payment gate`);
    assert.match(code.slice(gate, gate + 120), /return paymentsNotOpenResponse\(\)/, `${route} returns 501`);
    const grant = Math.max(code.indexOf("applyPlanGrant(user.id"), code.indexOf(".grant({"));
    assert.ok(grant > gate, `${route}: the gate comes before the grant`);
  }
});

test("payments: only a verified admin email in the server env may grant; nothing in a request can", async () => {
  const gate = await import("./payment-gate.ts");
  const env = { CREDIT_ADMIN_GRANT_EMAILS: "Owner@Example.com, ops@example.com" } as unknown as NodeJS.ProcessEnv;
  assert.equal(gate.isAdminGrantAllowed({ email: "owner@example.com", emailVerified: true }, env), true);
  assert.equal(gate.isAdminGrantAllowed({ email: "owner@example.com", emailVerified: false }, env), false, "unverified email");
  assert.equal(gate.isAdminGrantAllowed({ email: "someone@example.com", emailVerified: true }, env), false, "not on the list");
  assert.equal(gate.isAdminGrantAllowed({ email: "owner@example.com", emailVerified: true }, {} as NodeJS.ProcessEnv), false, "no list = nobody");
  assert.equal(gate.isAdminGrantAllowed({ email: "", emailVerified: true }, { CREDIT_ADMIN_GRANT_EMAILS: "," } as unknown as NodeJS.ProcessEnv), false);
  const res = gate.paymentsNotOpenResponse();
  assert.equal(res.status, 501);
  assert.match((await res.json()).error, /Nothing was charged/);
});

test("browser-decided charge routes are gone", () => {
  for (const r of ["app/api/use-build-credit/route.ts", "app/api/use-run-credit/route.ts"]) {
    assert.throws(() => src(r), /ENOENT/, `${r} must not exist`);
  }
});

/* ── 4. Zero balance ──────────────────────────────────────────────── */

test("zero balance: a reservation is refused, the run never starts, balance stays 0 (never negative)", async () => {
  const svc = m.credits.getCreditService();
  const u = newUser();
  await svc.reserve({ userId: u, amount: 10, referenceId: `drain:${u}`, description: "drain" });
  assert.equal(await svc.balance(u), 0);
  let ran = false;
  const out = await m.guard.chargeForRun({
    userId: u, amount: 1, referenceId: `zero:${u}`, description: "run", automationName: "Audit",
    run: async () => { ran = true; return { status: "success" }; }, succeeded: () => true,
  });
  assert.deepEqual(out, { ok: false, reason: "insufficient", balance: 0 });
  assert.equal(ran, false);
  assert.equal(await svc.balance(u), 0);
});

test("guest: the open-access guest is refused (sign in), never charged for free, never granted", async () => {
  const svc = m.credits.getCreditService();
  const r = await svc.reserve({ userId: "guest-user", amount: 1_000_000, referenceId: `guest:${Date.now()}`, description: "guest" });
  assert.deepEqual(r, { ok: false, reason: "signin_required" });
  const small = await svc.reserve({ userId: "guest-user", amount: 1, referenceId: `guest1:${Date.now()}`, description: "guest" });
  assert.equal(small.ok, false);
  const g = await svc.grant({ userId: "guest-user", amount: 500, kind: "purchase", referenceId: `guestg:${Date.now()}`, description: "guest" });
  assert.deepEqual(g, { ok: false, reason: "signin_required" });
  assert.equal(await svc.balance("guest-user"), 0);
  assert.equal((await m.store.getUserCredits("guest-user")).totalCredits, 0, "the guest is not shown free credits");
  let ran = false;
  const out = await m.guard.chargeForRun({
    userId: "guest-user", amount: 1, referenceId: `guestrun:${Date.now()}`, description: "run", automationName: null,
    run: async () => { ran = true; return {}; }, succeeded: () => true,
  });
  assert.deepEqual(out, { ok: false, reason: "signin_required" });
  assert.equal(ran, false);
});

/* ── Security: who can move credits ───────────────────────────────── */

test("run-workflow: every request needs a signed-in user; only the session user is charged", () => {
  const route = src("app/api/run-workflow/route.ts");
  const auth = route.indexOf("if (!sessionUser)");
  assert.ok(auth > 0, "signed-in check exists");
  assert.match(route.slice(auth, auth + 200), /status: 401/);
  assert.ok(auth < route.indexOf("requestSchema.parse"), "auth before anything runs");
  assert.ok(auth < route.indexOf("runStep(step)"), "auth before any step runs");
  assert.match(route, /body\.userId && body\.userId !== sessionUser\.id[\s\S]{0,120}status: 403/, "a different body.userId is refused");
  assert.match(route, /const userId = sessionUser\.id;/);
  assert.doesNotMatch(route, /checkCredits\(body\.userId|chargedUserId = body\.userId|if \(body\.userId\) \{/, "no charge path keyed on the request body");
});

/* ── Phase 2: costs and runs ──────────────────────────────────────── */

test("costs: agent build is a flat 50 (test run included), whatever the plan size", async () => {
  const costs = await import("./costs.ts");
  const service = await import("../agent/production/service.ts");
  assert.equal(costs.AGENT_BUILD_COST, 50);
  const plan = (n: number) => ({ steps: Array.from({ length: n }, (_, i) => ({ id: `s${i}`, integration: "whatsapp" })) }) as never;
  assert.equal(service.estimateBuildCost(plan(1)), 50);
  assert.equal(service.estimateBuildCost(plan(8)), 50);
});

test("costs: a step is 1 credit flat — no per-app surcharges", async () => {
  const wf = await import("../workflow/cost/calculator.ts");
  const ir = { steps: [{ id: "a", integration: "whatsapp" }, { id: "b", integration: "email" }, { id: "c" }] } as never;
  const c = wf.calculateExecutionCost(ir);
  assert.equal(c.total, 3);
  assert.equal(c.integrationSurcharge, 0);
});

test("runs: simulated (not deployed) runs are refused and never charged", () => {
  for (const r of ["app/api/run-automation/route.ts", "app/api/webhook/[id]/route.ts"]) {
    const code = src(r);
    assert.doesNotMatch(code, /execution-engine|runAutomation|chargeForRun\(/, `${r} must not use the simulated runner`);
    assert.match(code, /return jsonError\(NOT_DEPLOYED_MESSAGE, 409\)/);
  }
  assert.match(m.guard.NOT_DEPLOYED_MESSAGE, /Nothing was charged/);
  const wf = src("app/api/run-workflow/route.ts");
  assert.doesNotMatch(wf, /case "mock_action"/, "no fake-success step type");
  assert.match(wf, /A failed run costs 0[\s\S]{0,120}\.refund\(/);
  assert.doesNotMatch(wf, /completedAmount: calculateWorkflowCost/);
});
