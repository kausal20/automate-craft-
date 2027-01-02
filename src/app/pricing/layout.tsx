import type { Metadata } from "next";
import { FREE_PLAN } from "@/lib/plans";

export const metadata: Metadata = {
  title: "Pricing — AutomateCraft",
  description:
    `Pay with credits for the agents you build and the work they do. Start free with ${FREE_PLAN.monthlyCredits} credits a month — no credit card required. Move up when your agents handle more calls, chats, and bookings.`,
  openGraph: {
    title: "Pricing — AutomateCraft",
    description:
      `Pay with credits for the agents you build and the work they do. Start free with ${FREE_PLAN.monthlyCredits} credits a month.`,
  },
};

export default function PricingLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
