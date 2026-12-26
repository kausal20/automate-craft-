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
import { FREE_PLAN, PLANS } from "../plans.ts";

const W = FREE_PLAN.signupCredits;
const STARTER = PLANS.starter.monthlyCredits;
const PLUS = PLANS.plus.monthlyCredits;
const PRO = PLANS.pro.monthlyCredits;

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
  assert.equal(await svc.balance(u), W);
  const a = await chatReply(u, `chat:a:${u}`);
  await a.fail("provider error");
  await a.finalize();
  const b = await chatReply(u, `chat:b:${u}`);
  await b.finished({ finishReason: "error", text: "" });
  await b.finalize();
  assert.equal(await svc.balance(u), W, "both 5-credit fees refunded");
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
  assert.equal(await svc.balance(u), W);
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
  assert.equal(await svc.balance(u), W - 5);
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

test("parallel: 20 concurrent charges on a balance that affords 3 never go below zero", async () => {
  const svc = m.credits.getCreditService();
  const u = newUser(); // welcome grant: W
  assert.equal(await svc.balance(u), W);
  const each = Math.floor(W / 3) + 1; // 3 fit, the 4th does not
  const results = await Promise.all(
    Array.from({ length: 20 }, (_, i) => svc.reserve({ userId: u, amount: each, referenceId: `par:${u}:${i}`, description: "parallel" })),
  );
  const ok = results.filter((r) => r.ok).length;
  assert.equal(ok, Math.floor(W / each), "exactly the affordable count succeeds");
  assert.equal(await svc.balance(u), W - ok * each);
  assert.ok((await svc.balance(u)) >= 0);
});

test("parallel: the same reference reserved 10 times at once is charged once", async () => {
  const svc = m.credits.getCreditService();
  const u = newUser();
  await Promise.all(Array.from({ length: 10 }, () => svc.reserve({ userId: u, amount: 4, referenceId: `same:${u}`, description: "dup" })));
  assert.equal(await svc.balance(u), W - 4);
});

/* ── 3. Double grants ─────────────────────────────────────────────── */

test("subscription: two concurrent grants for the same plan + month grant once", async () => {
  const svc = m.credits.getCreditService();
  const u = newUser();
  const now = new Date("2026-12-26T10:00:00Z");
  await Promise.all([m.store.grantSubscriptionCredits(u, "plan_starter", now), m.store.grantSubscriptionCredits(u, "plan_starter", now)]);
  assert.equal(await svc.balance(u), W + STARTER);
});

test("plans: no stacking — upgrade mid-month adds only the difference; downgrade and repeats add nothing", async () => {
  const svc = m.credits.getCreditService();
  const u = newUser();
  const now = new Date("2026-12-26T10:00:00Z");
  const a = await m.store.applyPlanGrant(u, "plan_starter", now);
  assert.deepEqual(a, { ok: true, decision: { action: "grant_full", amount: STARTER } });
  const b = await m.store.applyPlanGrant(u, "plan_pro", now);
  assert.deepEqual(b, { ok: true, decision: { action: "grant_difference", amount: PRO - STARTER } });
  const c = await m.store.applyPlanGrant(u, "plan_starter", now);
  assert.deepEqual(c, { ok: true, decision: { action: "none", reason: "downgrade_next_cycle" } });
  const d = await m.store.applyPlanGrant(u, "plan_pro", now);
  assert.deepEqual(d, { ok: true, decision: { action: "none", reason: "same_plan" } });
  assert.equal(await svc.balance(u), W + PRO, "never more than the top plan's month");
});

test("plans: plus -> pro upgrade after starter -> plus counts every earlier grant", async () => {
  const svc = m.credits.getCreditService();
  const u = newUser();
  const now = new Date("2026-12-10T10:00:00Z");
  await m.store.applyPlanGrant(u, "plan_starter", now);
  await m.store.applyPlanGrant(u, "plan_plus", now);
  await m.store.applyPlanGrant(u, "plan_pro", now);
  await m.store.applyPlanGrant(u, "plan_pro", now);
  assert.equal(await svc.balance(u), W + PRO);
  void PLUS;
});

test("plans: renewal grants once per month; a replay in the same month is a no-op; downgrade applies next cycle", async () => {
  const svc = m.credits.getCreditService();
  const u = newUser();
  await m.store.applyPlanGrant(u, "plan_pro", new Date("2026-11-03T10:00:00Z"));
  await Promise.all([
    m.store.applyPlanGrant(u, "plan_starter", new Date("2026-12-03T10:00:00Z")),
    m.store.applyPlanGrant(u, "plan_starter", new Date("2026-12-03T10:00:00Z")),
  ]);
  assert.equal(await svc.balance(u), W + PRO + STARTER, "Dec renews at the cheaper plan, once");
  assert.deepEqual(m.store.planGrantDecision(null, STARTER), { action: "grant_full", amount: STARTER });
  assert.deepEqual(m.store.planGrantDecision(STARTER, PLUS), { action: "grant_difference", amount: PLUS - STARTER });
  assert.deepEqual(m.store.planGrantDecision(PLUS, STARTER), { action: "none", reason: "downgrade_next_cycle" });
});

test("top-up: a replayed request (same Idempotency-Key) grants once and reports the replay", async () => {
  const svc = m.credits.getCreditService();
  const u = newUser();
  const ref = m.credits.actionReference("purchase", u, "key-12345678")!;
  const first = await svc.grant({ userId: u, amount: 600, kind: "purchase", referenceId: ref, description: "top-up" });
  const second = await svc.grant({ userId: u, amount: 600, kind: "purchase", referenceId: ref, description: "top-up" });
  assert.deepEqual(first, { ok: true, alreadyGranted: false });
  assert.deepEqual(second, { ok: true, alreadyGranted: true });
  assert.equal(await svc.balance(u), W + 600);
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
  await svc.reserve({ userId: u, amount: W, referenceId: `drain:${u}`, description: "drain" });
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

/* ── Phase 3: one source of truth, display truth, free limits ─────── */

import { readdirSync, statSync } from "node:fs";

function sourceFiles(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) sourceFiles(full, out);
    else if (/\.(ts|tsx)$/.test(name) && !/\.test\.ts$/.test(name)) out.push(full);
  }
  return out;
}

test("numbers: the spec values live in src/lib/plans.ts", () => {
  return import("../plans.ts").then((p) => {
    assert.deepEqual(
      { free: p.FREE_PLAN.monthlyCredits, signup: p.FREE_PLAN.signupCredits, autos: p.FREE_PLAN.maxActiveAutomations, apps: p.FREE_PLAN.maxConnectedAccounts },
      { free: 200, signup: 200, autos: 2, apps: 2 },
    );
    assert.deepEqual(p.PLANS, {
      starter: { name: "Starter", monthlyCredits: 5000, priceMonthlyInr: 999, priceYearlyPerMonthInr: 799 },
      plus: { name: "Plus", monthlyCredits: 12000, priceMonthlyInr: 1999, priceYearlyPerMonthInr: 1599 },
      pro: { name: "Pro", monthlyCredits: 30000, priceMonthlyInr: 3499, priceYearlyPerMonthInr: 2799 },
    });
    assert.deepEqual({ ...p.TOP_UP }, { id: "topup_2000", credits: 2000, priceInr: 299 });
    assert.deepEqual([p.STEP_COST, p.AI_REPLY_COST, p.AGENT_BUILD_COST, p.PREVIEW_COST], [1, 5, 50, 0]);
    assert.equal(p.LOW_CREDIT_WARN_USED_SHARE, 0.8);
    assert.equal(p.yearlyBillInr("starter"), 799 * 12);
    assert.equal(p.monthlyAllowance(null), 200);
    assert.equal(p.monthlyAllowance("plan_plus_yearly"), 12000);
    assert.deepEqual(p.planLimits(null), { name: "Free", priceMonthlyInr: 0, monthlyCredits: 200, signupCredits: 200, maxActiveAutomations: 2, maxConnectedAccounts: 2 });
    assert.equal(p.planLimits("plan_starter").maxActiveAutomations, Infinity);
    assert.equal(p.planGrant("plan_starter_1k"), null, "tier plan ids are gone");
  });
});

test("numbers: grep proof — no old or conflicting credit numbers anywhere in src", () => {
  const root = fileURLToPath(new URL("../../", import.meta.url));
  const bad = [
    /\b(15000|60000|15,000|60,000)\b/, /\b500 credits\b/i, /\b1,500 credits\b/i, /₹ ?2,?000\b/, /₹ ?3,?500\b/,
    /PRICE_PER_CREDIT/, /idSuffix|creditTiers/, /"_(1k|2k|3k|5k|10k)"/, /pkg_\d/, /\b10 (free |welcome )?credits\b/i, /5–8 Credits/,
    /WELCOME_CREDITS = 10\b/, /planCredits: 10\b/,
  ];
  const hits: string[] = [];
  for (const file of sourceFiles(root)) {
    const rel = path.relative(root, file).replace(/\\/g, "/");
    if (rel === "lib/plans.ts" || rel.startsWith("lib/ai/prompts/")) continue; // the source itself; prompt-file comments name the Ultra cost
    readFileSync(file, "utf8").split("\n").forEach((line, i) => {
      if (bad.some((re) => re.test(line))) hits.push(`${rel}:${i + 1}: ${line.trim().slice(0, 100)}`);
    });
  }
  assert.deepEqual(hits, []);
});

test("numbers: pages, modal and routes import the one source", () => {
  for (const f of ["app/pricing/page.tsx", "app/how-credits-work/page.tsx", "components/dashboard/BuyCreditsModal.tsx",
    "app/api/buy-credits/route.ts", "lib/local-store.ts", "lib/credits/local-backend.ts", "lib/auth.ts", "app/docs/page.tsx"]) {
    assert.match(src(f), /from "@\/lib\/plans"/, `${f} imports @/lib/plans`);
  }
  assert.match(src("lib/workflow/cost/calculator.ts"), /from "@\/lib\/credits\/costs"/);
  const buy = src("app/api/buy-credits/route.ts");
  assert.match(buy, /if \(packageId !== TOP_UP\.id\)/);
  assert.match(buy, /const creditsToAdd = TOP_UP\.credits;/);
  assert.doesNotMatch(buy, /customCredits/);
});

test("display: no random or made-up numbers on the credits page; real APIs only", () => {
  const page = src("app/dashboard/credits/page.tsx");
  assert.doesNotMatch(page, /Math\.random|\$\d|tokens|Live Telemetry|Support Ticket Router/);
  assert.match(page, /fetch\("\/api\/credit-transactions"/);
  assert.match(page, /useCredits\(\)/);
  assert.match(page, /No credit movements yet/);
  assert.match(page, /couldn&apos;t load your credit history/);
});

test("display: the pill never shows a fake 0 while loading; usage bar divides by the month's grant", () => {
  const provider = src("components/providers/CreditsProvider.tsx");
  assert.match(provider, /known: false/);
  assert.match(provider, /current\.known \? current : DEFAULT_CREDITS/, "a failed reload keeps the last real balance");
  const pill = src("components/CreditsDropdown.tsx");
  assert.match(pill, /known \? fmt\(Math\.max\(credits\.totalCredits, 0\)\) : "—"/);
  assert.doesNotMatch(pill, /monthlyUsage \/ credits\.totalCredits/);
  assert.match(pill, /credits\.usagePercent/);
  assert.match(src("components/chat/ChatWrapper.tsx"), /<CreditNotice \/>/);
  for (const f of ["components/CreditsDropdown.tsx", "components/chat/CreditNotice.tsx", "app/dashboard/credits/page.tsx"]) {
    assert.match(src(f), /creditWarningText/, `${f} shows the shared warning`);
  }
});

test("display: warning text appears for low and empty only, never while unknown, and names the real reason", async () => {
  const { creditWarningText, creditState } = await import("../plans.ts");
  const c = (totalCredits: number, monthlyUsage: number, monthlyGrant: number) => ({
    totalCredits, monthlyUsage, monthlyGrant,
    creditState: creditState({ balance: totalCredits, monthlyUsage, monthlyGrant }),
  });
  assert.equal(creditWarningText(c(150, 50, 200), true), null);
  assert.equal(creditWarningText(c(10, 0, 200), false), null);
  assert.match(creditWarningText(c(40, 160, 200), true)!, /used 80%/, "most of the month used");
  const lowBalance = creditWarningText(c(10, 0, 200), true)!;
  assert.match(lowBalance, /10 left/, "low balance, nothing used");
  assert.doesNotMatch(lowBalance, /used/, "never claims usage that did not happen");
  assert.match(creditWarningText(c(0, 0, 200), true)!, /out of credits/);
});

test("free limits: confirm and resume refuse the 3rd active automation on Free, before any charge", () => {
  const svc = src("lib/agent/production/service.ts");
  const limit = svc.indexOf("const limit = await this.activeLimitReached(input.userId, draft.automationId);");
  assert.ok(limit > 0);
  assert.ok(limit < svc.indexOf("const reserved = await this.d.credits.reserve("), "limit checked before the reservation");
  assert.match(svc, /throw new AgentUserError\("plan_limit_automations", 403/);
  assert.match(src("lib/agent/production/index.ts"), /planLimits: async \(userId\) => planLimits\(\(await getUserCredits\(userId\)\)\.planId\)/);
  const connect = src("app/api/connections/[integration]/connect/route.ts");
  assert.match(connect, /maxConnectedAccounts/);
  assert.match(connect, /c\.integration !== integration/, "reconnecting an existing app is always allowed");
});

test("zero credits: chat answers 402 with a top-up / upgrade message; nothing goes negative", () => {
  assert.match(m.guard.OUT_OF_CREDITS_MESSAGE, /Nothing was charged\. Top up or upgrade/);
  assert.match(src("app/api/chat/route.ts"), /error: OUT_OF_CREDITS_MESSAGE, code: "insufficient_credits" \}, \{ status: 402 \}/);
});

/* ── Phase 4: found during the local demo ─────────────────────────── */

test("local store: reads running alongside writes never see a half-written file", async () => {
  const local = await import("../local-store.ts");
  const svc = m.credits.getCreditService();
  const u = newUser();
  await svc.balance(u);
  const errors: unknown[] = [];
  const reads = Array.from({ length: 60 }, () => local.readLocalDatabase().catch((e) => { errors.push(e); }));
  const writes = Array.from({ length: 30 }, (_, i) =>
    svc.grant({ userId: u, amount: 1, kind: "bonus", referenceId: `atomic:${u}:${i}`, description: "atomic write check" }),
  );
  await Promise.all([...reads, ...writes]);
  assert.deepEqual(errors, [], "no read failed to parse the database");
  assert.equal(await svc.balance(u), W + 30);
  assert.match(src("lib/local-store.ts"), /await rename\(tmp, file\)/);
});

test("local auth: a local session reports emailVerified, so the dashboard opens (no /verify-email loop)", () => {
  const auth = src("lib/auth.ts");
  const i = auth.indexOf('mode: "local",\n      onboarded: !!user.onboarded,');
  const j = auth.indexOf('mode: "local",\r\n      onboarded: !!user.onboarded,');
  const at = i >= 0 ? i : j;
  assert.ok(at > 0, "local user object found");
  assert.match(auth.slice(at, at + 260), /emailVerified: true/);
});

test("references: a reference already charged to another user never counts as paid for this one", async () => {
  const svc = m.credits.getCreditService();
  const a = newUser();
  const b = newUser();
  const ref = `shared-ref:${a}`;
  assert.deepEqual(await svc.reserve({ userId: a, amount: 7, referenceId: ref, description: "A" }), { ok: true, charged: 7, alreadyReserved: false });
  assert.deepEqual(await svc.reserve({ userId: b, amount: 7, referenceId: ref, description: "B" }), { ok: false, reason: "error" });
  assert.equal(await svc.balance(b), W, "B got nothing for free and paid nothing");
  const refund = await svc.refund({ userId: b, referenceId: ref, description: "B tries to refund A's charge" });
  assert.equal(refund.ok, false);
  assert.equal(await svc.balance(a), W - 7, "A's charge is untouched");
});

test("interrupted runs: a run still 'running' past the hard limit is refunded in full and closed, once", async () => {
  const { refundStaleRuns, STALE_RUN_AFTER_MS } = await import("./stale-runs.ts");
  const now = Date.parse("2026-12-26T10:00:00Z");
  const ago = (ms: number) => new Date(now - ms).toISOString();
  const runs = [
    { id: "dead", status: "running", startedAt: ago(STALE_RUN_AFTER_MS + 1) },
    { id: "live", status: "running", startedAt: ago(30_000) },
    { id: "done", status: "success", startedAt: ago(STALE_RUN_AFTER_MS * 10) },
    { id: "failed", status: "failed", startedAt: ago(STALE_RUN_AFTER_MS * 10) },
  ];
  const refunded = new Set<string>();
  const refundCalls: string[] = [];
  const deps = {
    now: () => now,
    listRuns: async () => runs,
    refund: async ({ referenceId }: { referenceId: string }) => {
      refundCalls.push(referenceId);
      if (refunded.has(referenceId)) return { ok: true, refunded: 0 };
      refunded.add(referenceId);
      return { ok: true, refunded: 30 };
    },
    markFailed: async (id: string) => {
      const r = runs.find((x) => x.id === id)!;
      r.status = "failed";
    },
  };
  const first = await refundStaleRuns("u1", deps);
  assert.deepEqual(first, { refunded: 30, runs: ["dead"] }, "only the dead run");
  assert.equal(runs.find((r) => r.id === "dead")!.status, "failed");
  assert.equal(runs.find((r) => r.id === "live")!.status, "running", "a run inside the limit is left alone");
  const second = await refundStaleRuns("u1", deps);
  assert.deepEqual(second, { refunded: 0, runs: [] }, "nothing twice");
  assert.deepEqual(refundCalls, ["dead"]);
});

test("interrupted runs: the run route caps steps and time, and sweeps before charging and on balance reads", () => {
  const route = src("app/api/run-workflow/route.ts");
  assert.match(route, /\.max\(MAX_RUN_STEPS/);
  assert.match(route, /request\.signal\.aborted/);
  assert.match(route, /Date\.now\(\) > deadline/);
  assert.match(route, /export const maxDuration = 60/);
  assert.ok(route.indexOf("await sweepStaleRuns(userId)") < route.indexOf("deductWorkflowCredits({"), "sweep before charging");
  assert.match(src("app/api/credits/route.ts"), /await sweepStaleRuns\(user\.id\)/);
});
