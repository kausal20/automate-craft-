import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Let's Talk — AutomateCraft",
  description:
    "Tell us the job — calling leads, answering customers, booking meetings. We'll design the right agent or agent team for your business.",
  openGraph: {
    title: "Let's Talk — AutomateCraft",
    description:
      "Tell us what your agent should do, and we'll design it with you.",
  },
};

export default function LetsTalkLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
