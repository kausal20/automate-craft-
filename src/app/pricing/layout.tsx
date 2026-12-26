import type { Metadata } from "next";
import { FREE_PLAN } from "@/lib/plans";

export const metadata: Metadata = {
  title: "Pricing — AutomateCraft",
  description:
    `Simple, credit-based pricing for AI-powered automation. Start free with ${FREE_PLAN.monthlyCredits} credits a month — no credit card required. Scale with Starter, Plus, Pro, or Enterprise plans.`,
  openGraph: {
    title: "Pricing — AutomateCraft",
    description:
      `Simple, credit-based pricing for AI-powered automation. Start free with ${FREE_PLAN.monthlyCredits} credits a month.`,
  },
};

export default function PricingLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
