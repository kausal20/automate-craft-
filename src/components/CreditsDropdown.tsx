"use client";

import { useState, useRef, useEffect } from "react";
import Link from "next/link";
import { AlertTriangle, Coins, Loader2 } from "lucide-react";
import { BuyCreditsModal } from "@/components/dashboard/BuyCreditsModal";
import { useCredits } from "@/components/providers/CreditsProvider";
import { creditWarningText, planDisplayName } from "@/lib/plans";

export { creditWarningText };

const fmt = (n: number) => new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 }).format(n);

export function CreditsDropdown() {
  const [isOpen, setIsOpen] = useState(false);
  const [isBuyCreditsOpen, setIsBuyCreditsOpen] = useState(false);
  const [animateValue, setAnimateValue] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const { credits, loading, refreshCredits } = useCredits();

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    if (isOpen) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [isOpen]);

  // Until the real balance is loaded, show a placeholder — never a fake 0.
  const known = credits.known;
  const availableCreditsStr = known ? fmt(Math.max(credits.totalCredits, 0)) : "—";
  const warning = creditWarningText(credits.creditState, known);
  const previousAvailableCreditsStr = useRef(availableCreditsStr);

  useEffect(() => {
    if (previousAvailableCreditsStr.current !== availableCreditsStr && known && !loading) {
      setAnimateValue(true);
      const timer = setTimeout(() => setAnimateValue(false), 600);
      previousAvailableCreditsStr.current = availableCreditsStr;
      return () => clearTimeout(timer);
    }
    previousAvailableCreditsStr.current = availableCreditsStr;
  }, [availableCreditsStr, known, loading]);

  const pillTone =
    known && credits.creditState === "empty"
      ? "from-red-600 to-red-700 shadow-[0_4px_16px_rgba(220,38,38,0.3)]"
      : known && credits.creditState === "low"
        ? "from-amber-500 to-amber-600 shadow-[0_4px_16px_rgba(245,158,11,0.3)]"
        : "from-accent to-blue-600 shadow-[0_4px_16px_rgba(59,130,246,0.3),0_10px_24px_rgba(59,130,246,0.15)]";

  return (
    <div className="relative z-50 flex" ref={dropdownRef}>
      {/* TRIGGER BUTTON — always visible */}
      <div className="group/credits relative">
        <button
          onClick={() => setIsOpen(!isOpen)}
          aria-label={known ? `${availableCreditsStr} credits${warning ? ` — ${warning}` : ""}` : "Loading credits"}
          className={`flex h-[34px] items-center gap-2 rounded-full bg-gradient-to-r px-3 py-1 transition-all duration-200 hover:translate-y-[-1px] active:scale-95 active:translate-y-0 ${pillTone}`}
        >
          <span className="flex h-5 w-5 items-center justify-center rounded-full bg-white/20">
            {!known ? (
              <Loader2 className="h-3 w-3 animate-spin text-white" />
            ) : warning ? (
              <AlertTriangle className="h-3 w-3 text-white" />
            ) : (
              <Coins className="h-3 w-3 text-white" />
            )}
          </span>
          <span className={`text-sm font-bold tracking-wide transition-all duration-300 ${animateValue ? "scale-110 text-emerald-200" : "text-white"}`}>
            {availableCreditsStr}
          </span>
        </button>
        {/* Tooltip (hidden while the panel is open) */}
        {!isOpen && (
          <div className="pointer-events-none absolute right-0 top-[calc(100%+8px)] opacity-0 group-hover/credits:opacity-100 transition-opacity duration-200 z-40">
            <div className="w-[240px] rounded-lg border border-white/[0.08] bg-[#111113]/95 backdrop-blur-xl px-3 py-1.5 text-[11px] font-medium leading-relaxed text-white/60 shadow-[0_8px_20px_rgba(0,0,0,0.5)]">
              {warning ?? "Credits are used only for runs and replies that succeed"}
            </div>
          </div>
        )}
      </div>

      {/* DROPDOWN PANEL */}
      {isOpen && (
        <div className="absolute right-0 top-[120%] w-[300px] origin-top-right rounded-[16px] border border-white/[0.08] bg-[#0c0c0e]/95 backdrop-blur-2xl p-4 shadow-[0_1px_0_0_rgba(255,255,255,0.03)_inset,0_24px_60px_rgba(0,0,0,0.7)] animate-in fade-in slide-in-from-top-2 duration-200">

          {/* HEADER */}
          <div className="flex items-start justify-between mb-4">
            <div>
              <p className="text-xs font-semibold text-white/50 uppercase tracking-widest mb-1.5">
                Available Credits
              </p>
              <div className="flex items-baseline gap-1.5">
                <span className="text-[28px] leading-none font-bold text-white tracking-tight">
                  {availableCreditsStr}
                </span>
                <Coins className="h-5 w-5 text-[#3b82f6]" />
              </div>
            </div>
            <div className="rounded-full bg-white/10 px-3 py-1 border border-white/5">
              <span className="text-xs font-bold text-white uppercase tracking-wider">
                {planDisplayName(credits.planId)}
              </span>
            </div>
          </div>

          {/* LOW / EMPTY WARNING */}
          {warning && (
            <p role="alert" className="mb-4 rounded-xl border border-amber-500/25 bg-amber-500/10 px-3 py-2 text-[12px] leading-relaxed text-amber-100">
              {warning}
            </p>
          )}

          {/* USAGE BAR — used this month out of the plan's monthly credits */}
          <div className="mb-4">
            <div className="flex justify-between text-[11px] mb-1.5">
              <span className="text-white/40 font-medium">This month</span>
              <span className="text-white/60 font-bold">
                {known ? `${fmt(credits.monthlyUsage)} of ${fmt(credits.monthlyGrant)} used` : "—"}
              </span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-500 ${
                  credits.creditState === "ok" ? "bg-gradient-to-r from-[#3B82F6] to-cyan-400" : "bg-gradient-to-r from-amber-400 to-red-500"
                }`}
                style={{ width: `${known ? credits.usagePercent : 0}%` }}
              />
            </div>
          </div>

          <div className="h-px w-full bg-white/10 my-4" />

          {/* CREDIT BREAKDOWN */}
          <div className="space-y-3 mb-5 text-[13px]">
            <div className="flex justify-between items-center">
              <span className="text-white/60 font-medium">Plan credits</span>
              <span className="text-white font-bold">{known ? fmt(credits.planCredits) : "—"}</span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-white/60 font-medium">Top-up credits</span>
              <span className="text-white font-bold">{known ? fmt(credits.extraCredits) : "—"}</span>
            </div>
            <div className="flex justify-between items-center border-t border-white/5 pt-3">
              <span className="text-white/80 font-semibold">Total</span>
              <span className="text-white font-bold">{availableCreditsStr}</span>
            </div>
          </div>

          {/* ACTIONS */}
          <div className="flex flex-col gap-2 pt-1">
            <button
              onClick={() => {
                setIsOpen(false);
                setIsBuyCreditsOpen(true);
              }}
              className="w-full rounded-xl bg-gradient-to-r from-accent to-blue-600 py-2.5 text-sm font-bold text-white shadow-[0_4px_16px_rgba(59,130,246,0.25)] transition-all duration-200 hover:translate-y-[-1px] active:translate-y-[1px]"
            >
              Buy More Credits
            </button>
            <Link
              href="/pricing"
              onClick={() => setIsOpen(false)}
              className="w-full rounded-xl border border-white/10 bg-white/5 py-2 text-center text-sm font-semibold text-white/80 hover:bg-white/10"
            >
              Upgrade plan
            </Link>
          </div>
        </div>
      )}

      <BuyCreditsModal
        isOpen={isBuyCreditsOpen}
        onClose={() => setIsBuyCreditsOpen(false)}
        onPurchased={() => {
          void refreshCredits();
        }}
      />
    </div>
  );
}
