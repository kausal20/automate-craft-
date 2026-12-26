"use client";

import { useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Loader2, X } from "lucide-react";
import { useCredits } from "@/components/providers/CreditsProvider";
import { TOP_UP } from "@/lib/plans";

type BuyCreditsModalProps = {
  isOpen: boolean;
  onClose: () => void;
  onPurchased?: (creditsAdded: number) => void;
};

function formatCredits(value: number) {
  return new Intl.NumberFormat("en-IN").format(value);
}

function formatPrice(value: number) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(value);
}

/**
 * The one top-up pack (TOP_UP in src/lib/plans.ts). The server decides the
 * amount and only grants after a verified payment; until payments open it
 * answers "Payments are opening soon", which is shown here as is.
 */
export function BuyCreditsModal({ isOpen, onClose, onPurchased }: BuyCreditsModalProps) {
  const { refreshCredits } = useCredits();
  const [submitting, setSubmitting] = useState(false);
  // One key per purchase attempt: a retried or double-clicked request is applied once.
  const purchaseKey = useRef<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleClose = (force = false) => {
    if (submitting && !force) {
      return;
    }
    setError(null);
    purchaseKey.current = null;
    onClose();
  };

  const handleBuyCredits = async () => {
    setError(null);
    setSubmitting(true);

    try {
      purchaseKey.current ??= crypto.randomUUID();
      const response = await fetch("/api/buy-credits", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": purchaseKey.current,
        },
        body: JSON.stringify({ packageId: TOP_UP.id }),
      });

      const json = (await response.json().catch(() => ({}))) as { error?: string; creditsAdded?: number };

      if (!response.ok) {
        throw new Error(json.error || "Could not complete credit purchase. Nothing was charged.");
      }

      purchaseKey.current = null; // the next purchase is a new one
      onPurchased?.(json.creditsAdded ?? TOP_UP.credits);
      await refreshCredits();
      handleClose(true);
    } catch (purchaseError) {
      setError(
        purchaseError instanceof Error ? purchaseError.message : "Could not complete credit purchase. Nothing was charged.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AnimatePresence>
      {isOpen ? (
        <div className="fixed inset-0 z-[10000] flex items-center justify-center px-4">
          <motion.button
            type="button"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => handleClose()}
            data-static-hover
            className="absolute inset-0 bg-black/70 backdrop-blur-sm"
            aria-label="Close buy credits dialog"
          />

          <motion.div
            initial={{ opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.98 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            className="relative z-10 w-full max-w-[460px] rounded-[28px] border border-white/10 bg-[#121212] p-5 text-white shadow-[0_28px_60px_rgba(0,0,0,0.55)]"
          >
            <div className="mb-5 flex items-center justify-between">
              <div>
                <h2 className="text-lg font-semibold tracking-tight text-white">Buy More Credits</h2>
                <p className="mt-1 text-sm text-white/55">Top up credits and keep your automations running.</p>
              </div>

              <button
                type="button"
                onClick={() => handleClose()}
                data-static-hover
                className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-white/10 bg-white/5 text-white/70"
                aria-label="Close buy credits modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="w-full rounded-[20px] border border-[#4F8EF7] bg-[#4F8EF7] px-6 py-5 text-left text-white">
              <div className="flex items-start justify-between gap-6">
                <div>
                  <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-white/70">Credits</p>
                  <p className="mt-2 text-[2rem] font-semibold leading-none tracking-[-0.05em]">
                    {formatCredits(TOP_UP.credits)}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-white/70">Price</p>
                  <p className="mt-2 text-[1.85rem] font-semibold leading-none tracking-[-0.05em] text-white">
                    {formatPrice(TOP_UP.priceInr)}
                  </p>
                </div>
              </div>
            </div>

            <p className="mt-3 px-1 text-sm text-white/45">
              Top-up credits are used after your monthly plan credits.
            </p>

            {error ? (
              <div role="alert" className="mt-4 rounded-2xl border border-amber-500/25 bg-amber-500/10 px-4 py-3 text-sm text-amber-100">
                {error}
              </div>
            ) : null}

            <div className="mt-5 flex flex-col gap-3 sm:flex-row">
              <button
                type="button"
                onClick={() => handleClose()}
                data-static-hover
                className="inline-flex h-12 flex-1 items-center justify-center rounded-[16px] border border-white/10 bg-white/5 px-5 text-sm font-semibold text-white"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => void handleBuyCredits()}
                disabled={submitting}
                data-static-hover
                className="inline-flex h-12 flex-[1.3] items-center justify-center rounded-[16px] bg-[#4F8EF7] px-5 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-60"
              >
                {submitting ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Processing...
                  </>
                ) : (
                  `Buy ${formatCredits(TOP_UP.credits)} credits for ${formatPrice(TOP_UP.priceInr)}`
                )}
              </button>
            </div>
          </motion.div>
        </div>
      ) : null}
    </AnimatePresence>
  );
}
