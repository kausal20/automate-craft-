"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import { BuyCreditsModal } from "@/components/dashboard/BuyCreditsModal";
import { useCredits } from "@/components/providers/CreditsProvider";
import { creditWarningText } from "@/lib/plans";

/**
 * Chat banner for the low (80% used) and empty states, with the two ways out:
 * top up or upgrade. Shows nothing while the balance is unknown or fine.
 */
export function CreditNotice() {
  const { credits, refreshCredits } = useCredits();
  const [buyOpen, setBuyOpen] = useState(false);
  const warning = creditWarningText(credits.creditState, credits.known);

  // Chat replies change the balance. Re-read it every 20 seconds while the chat
  // is open (the realtime update covers instant changes when it is enabled), so
  // running out turns into this prompt rather than only a raw error.
  useEffect(() => {
    const timer = window.setInterval(() => void refreshCredits(), 20_000);
    return () => window.clearInterval(timer);
  }, [refreshCredits]);

  if (!warning) return null;

  return (
    <>
      <div
        role="alert"
        className={`mx-3 mt-3 flex flex-wrap items-center gap-3 rounded-xl border px-4 py-2.5 text-[13px] ${
          credits.creditState === "empty"
            ? "border-red-500/30 bg-red-500/10 text-red-100"
            : "border-amber-500/25 bg-amber-500/10 text-amber-100"
        }`}
      >
        <AlertTriangle className="h-4 w-4 shrink-0" />
        <span className="min-w-0 flex-1">{warning}</span>
        <button
          type="button"
          onClick={() => setBuyOpen(true)}
          className="rounded-lg bg-white/15 px-3 py-1 text-[12px] font-semibold text-white hover:bg-white/25"
        >
          Top up
        </button>
        <Link href="/pricing" className="rounded-lg border border-white/20 px-3 py-1 text-[12px] font-semibold text-white hover:bg-white/10">
          Upgrade
        </Link>
      </div>
      <BuyCreditsModal isOpen={buyOpen} onClose={() => setBuyOpen(false)} onPurchased={() => void refreshCredits()} />
    </>
  );
}
