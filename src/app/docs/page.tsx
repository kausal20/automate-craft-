import type { Metadata } from "next";
import Navbar from "@/components/Navbar";
import DocsContent from "@/components/docs/DocsContent";

export const metadata: Metadata = {
  title: "Documentation",
  description:
    "Learn how to build chat, voice, and calling agents from a prompt, connect their tools, and put an agent team to work.",
};

export default function DocsPage() {
  return (
    <>
      <Navbar />
      <DocsContent />
    </>
  );
}
