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

test(
  "chat: a failed AI generation is refunded (charge only on success)",
  { todo: "BUG: /api/chat reserves 5/10 credits before streaming and never refunds on provider error, missing key, or thrown error" },
  () => {
    const chat = src("app/api/chat/route.ts");
    assert.match(chat, /reserve\(/, "chat reserves credits");
    assert.match(chat, /\.refund\(|\.settle\(/, "chat must refund or settle the chat reservation when generation fails");
  },
);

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

test("subscription: switching plans in the same month grants each plan in full (stacking)", async () => {
  const svc = m.credits.getCreditService();
  const u = newUser();
  const now = new Date("2026-12-26T10:00:00Z");
  await m.store.grantSubscriptionCredits(u, "plan_starter", now);
  await m.store.grantSubscriptionCredits(u, "plan_pro", now);
  await m.store.grantSubscriptionCredits(u, "plan_starter", now);
  // Documents current behaviour: 10 + 15,000 + 60,000; a downgrade back to Starter is skipped only because that month's grant exists.
  assert.equal(await svc.balance(u), 10 + 15000 + 60000);
});

test(
  "top-up: replaying the same purchase request must not grant twice",
  { todo: "BUG: /api/buy-credits uses a random reference unless the client sends Idempotency-Key, and grants with no payment" },
  async () => {
    const svc = m.credits.getCreditService();
    const u = newUser();
    for (let i = 0; i < 2; i += 1) {
      await svc.grant({ userId: u, amount: 600, kind: "purchase", referenceId: m.credits.actionReference("purchase", null), description: "replay" });
    }
    assert.equal(await svc.balance(u), 10 + 600, "a replayed request should be recognised as the same purchase");
  },
);

test("payments: plan and top-up routes refuse to grant (501) before any grant code runs", () => {
  for (const route of ["app/api/subscribe/route.ts", "app/api/buy-credits/route.ts"]) {
    const code = src(route);
    const gate = code.indexOf("if (!isAdminGrantAllowed(user))");
    assert.ok(gate > 0, `${route} checks the payment gate`);
    assert.match(code.slice(gate, gate + 120), /return paymentsNotOpenResponse\(\)/, `${route} returns 501`);
    const grant = Math.max(code.indexOf("grantSubscriptionCredits(user.id"), code.indexOf(".grant({"));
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
