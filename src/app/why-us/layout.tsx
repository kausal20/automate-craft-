import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Why AutomateCraft — Agents, Not Just Automations",
  description:
    "Zapier and Make connect apps. AutomateCraft builds agents that talk to your customers — chat, voice, and calling agents from one prompt.",
  openGraph: {
    title: "Why AutomateCraft — Agents, Not Just Automations",
    description:
      "Other tools move data between apps. AutomateCraft agents call leads, answer customers, and book meetings.",
  },
};

export default function WhyUsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
