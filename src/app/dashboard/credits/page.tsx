"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, ArrowDownLeft, ArrowUpRight, Coins, Loader2, RefreshCw } from "lucide-react";
import { BuyCreditsModal } from "@/components/dashboard/BuyCreditsModal";
import { useCredits } from "@/components/providers/CreditsProvider";
import { AGENT_BUILD_COST, AI_REPLY_COST, STEP_COST, creditWarningText, planDisplayName } from "@/lib/plans";

/**
 * Credits page — only real data: the balance, plan and this month's usage from
 * /api/credits, and the ledger from /api/credit-transactions. No charts made
 * up from random numbers; an empty ledger says so.
 */

type Transaction = {
  id: string;
  type: "grant" | "deduct" | "purchase" | "subscription" | "refund" | "adjustment" | "bonus" | "usage";
  amount: number;
  balanceAfter: number;
  description: string;
  createdAt: string;
};

type LoadState = { status: "loading" } | { status: "error" } | { status: "ready"; rows: Transaction[] };

const fmt = (n: number) => new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 }).format(n);
const when = (iso: string) =>
  new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));

const TYPE_LABEL: Record<Transaction["type"], string> = {
  grant: "Free credits",
  subscription: "Plan credits",
  purchase: "Top-up",
  bonus: "Bonus",
  adjustment: "Adjustment",
  refund: "Refund",
  deduct: "Used",
  usage: "Used",
};

function isCharge(t: Transaction) {
  return t.type === "deduct" || t.type === "usage";
}

export default function CreditsPage() {
  const { credits, refreshCredits } = useCredits();
  const [ledger, setLedger] = useState<LoadState>({ status: "loading" });
  const [buyOpen, setBuyOpen] = useState(false);

  const loadLedger = async () => {
    setLedger({ status: "loading" });
    try {
      const res = await fetch("/api/credit-transactions", { cache: "no-store" });
      const json = (await res.json().catch(() => null)) as { transactions?: Transaction[] } | null;
      if (!res.ok || !json || !Array.isArray(json.transactions)) {
        setLedger({ status: "error" });
        return;
      }
      setLedger({ status: "ready", rows: json.transactions });
    } catch {
      setLedger({ status: "error" });
    }
  };

  useEffect(() => {
    void loadLedger();
  }, []);

  const known = credits.known;
  const warning = creditWarningText(credits.creditState, known);

  return (
    <div className="relative h-full w-full overflow-y-auto bg-[#050505] text-white">
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 p-6 lg:p-10">
        <div className="flex flex-col gap-2 border-b border-white/[0.06] pb-6 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-[28px] font-semibold tracking-tight">Credits</h1>
            <p className="mt-1 text-[13px] text-white/45">
              Your balance, this month&apos;s usage and every credit movement. A step of a successful run costs {STEP_COST},
              an AI reply {AI_REPLY_COST}, building an automation {AGENT_BUILD_COST}. Previews and failures cost 0.
            </p>
          </div>
          <div className="flex shrink-0 gap-2 whitespace-nowrap">
            <button
              type="button"
              onClick={() => setBuyOpen(true)}
              className="rounded-xl bg-gradient-to-r from-accent to-blue-600 px-4 py-2 text-sm font-bold text-white"
            >
              Buy credits
            </button>
            <Link href="/pricing" className="rounded-xl border border-white/10 bg-white/5 px-4 py-2 text-sm font-semibold text-white/80 hover:bg-white/10">
              Upgrade
            </Link>
          </div>
        </div>

        {warning && (
          <div role="alert" className="flex items-center gap-3 rounded-xl border border-amber-500/25 bg-amber-500/10 px-4 py-3 text-[13px] text-amber-100">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            {warning}
          </div>
        )}

        {/* Balance and month */}
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="rounded-xl border border-white/[0.06] bg-[#0A0A0A] p-5">
            <p className="text-[11px] font-bold uppercase tracking-[0.15em] text-white/40">Available</p>
            <p className="mt-3 flex items-baseline gap-2 text-[32px] font-semibold tracking-tight">
              {known ? fmt(credits.totalCredits) : <Loader2 className="h-6 w-6 animate-spin text-white/40" />}
              {known && <Coins className="h-5 w-5 text-accent" />}
            </p>
            {known && (
              <p className="mt-1 text-[12px] text-white/40">
                {fmt(credits.planCredits)} plan · {fmt(credits.extraCredits)} top-up
              </p>
            )}
          </div>
          <div className="rounded-xl border border-white/[0.06] bg-[#0A0A0A] p-5">
            <p className="text-[11px] font-bold uppercase tracking-[0.15em] text-white/40">Plan</p>
            <p className="mt-3 text-[24px] font-semibold tracking-tight">{known ? planDisplayName(credits.planId) : "—"}</p>
            {known && <p className="mt-1 text-[12px] text-white/40">{fmt(credits.monthlyGrant)} credits a month</p>}
          </div>
          <div className="rounded-xl border border-white/[0.06] bg-[#0A0A0A] p-5">
            <p className="text-[11px] font-bold uppercase tracking-[0.15em] text-white/40">Used this month</p>
            <p className="mt-3 text-[24px] font-semibold tracking-tight">
              {known ? `${fmt(credits.monthlyUsage)} of ${fmt(credits.monthlyGrant)}` : "—"}
            </p>
            <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
              <div
                className={`h-full rounded-full ${credits.creditState === "ok" ? "bg-gradient-to-r from-[#3B82F6] to-cyan-400" : "bg-gradient-to-r from-amber-400 to-red-500"}`}
                style={{ width: `${known ? credits.usagePercent : 0}%` }}
              />
            </div>
            <p className="mt-1 text-[12px] text-white/40">Refunded failures do not count as usage.</p>
          </div>
        </div>

        {/* Ledger */}
        <div className="rounded-xl border border-white/[0.06] bg-[#0A0A0A]">
          <div className="flex items-center justify-between border-b border-white/[0.06] px-5 py-4">
            <h2 className="text-[15px] font-semibold">History</h2>
            <button
              type="button"
              onClick={() => {
                void loadLedger();
                void refreshCredits();
              }}
              className="flex items-center gap-1.5 text-[12px] text-white/50 hover:text-white"
            >
              <RefreshCw className="h-3.5 w-3.5" /> Refresh
            </button>
          </div>

          {ledger.status === "loading" && (
            <div className="flex h-32 items-center justify-center text-white/40">
              <Loader2 className="h-5 w-5 animate-spin" />
            </div>
          )}
          {ledger.status === "error" && (
            <div className="flex h-32 flex-col items-center justify-center gap-3 text-[13px] text-amber-200">
              We couldn&apos;t load your credit history. Your credits were not changed.
              <button type="button" onClick={() => void loadLedger()} className="rounded-lg border border-white/10 bg-white/5 px-3 py-1 text-white">
                Retry
              </button>
            </div>
          )}
          {ledger.status === "ready" && ledger.rows.length === 0 && (
            <div className="flex h-32 items-center justify-center text-[13px] text-white/45">
              No credit movements yet. Your first run, reply or build will show here.
            </div>
          )}
          {ledger.status === "ready" && ledger.rows.length > 0 && (
            <ul className="divide-y divide-white/[0.05]">
              {ledger.rows.map((t) => (
                <li key={t.id} className="flex items-center gap-4 px-5 py-3 text-[13px]">
                  <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${isCharge(t) ? "bg-white/5 text-white/60" : "bg-emerald-500/10 text-emerald-300"}`}>
                    {isCharge(t) ? <ArrowUpRight className="h-3.5 w-3.5" /> : <ArrowDownLeft className="h-3.5 w-3.5" />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-white/85">{t.description || TYPE_LABEL[t.type]}</p>
                    <p className="text-[11px] text-white/35">
                      {TYPE_LABEL[t.type] ?? t.type} · {when(t.createdAt)}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className={`font-semibold ${isCharge(t) ? "text-white/80" : "text-emerald-300"}`}>
                      {isCharge(t) ? "−" : "+"}
                      {fmt(Number(t.amount))}
                    </p>
                    <p className="text-[11px] text-white/35">balance {fmt(Number(t.balanceAfter))}</p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <BuyCreditsModal
        isOpen={buyOpen}
        onClose={() => setBuyOpen(false)}
        onPurchased={() => {
          void refreshCredits();
          void loadLedger();
        }}
      />
    </div>
  );
}
