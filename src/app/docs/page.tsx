import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, BookOpen, Zap, Shield, Settings } from "lucide-react";
import { AGENT_BUILD_COST, AI_REPLY_COST, FREE_PLAN, STEP_COST } from "@/lib/plans";

export const metadata: Metadata = {
  title: "Documentation",
  description:
    "Learn how to build chat, voice, and calling agents from a prompt, connect their tools, and put an agent team to work.",
};

const guides = [
  {
    icon: Zap,
    title: "Getting Started",
    description: "Build your first agent in minutes: describe the job, review its plan, test it, and let it start.",
    href: "/signup",
    cta: "Start now",
    color: "text-accent",
    bg: "bg-accent/8",
  },
  {
    icon: BookOpen,
    title: "How Agent Plans Work",
    description: "See how a prompt becomes an agent: what it says, what it asks, which tools it uses, and when it hands over to you.",
    href: "/why-us",
    cta: "Learn more",
    color: "text-emerald-400",
    bg: "bg-emerald-400/8",
  },
  {
    icon: Settings,
    title: "Connecting Integrations",
    description: "Connect WhatsApp, Slack, Google Sheets, and 60+ other apps so your agents can message, book, and update records.",
    href: "/integrations",
    cta: "View integrations",
    color: "text-violet-400",
    bg: "bg-violet-400/8",
  },
  {
    icon: Shield,
    title: "Credits & Usage",
    description: "What building an agent costs, what its calls and chats cost, and how to spend credits wisely.",
    href: "/how-credits-work",
    cta: "View pricing",
    color: "text-amber-400",
    bg: "bg-amber-400/8",
  },
];

const faq = [
  {
    q: "How does AutomateCraft build an agent?",
    a: "You describe the job in plain English — for example, “call new leads and book meetings.” AutomateCraft builds the agent's plan: what it says, what it asks, which tools it needs, and when it hands over to a human. You review and test it before it talks to anyone.",
  },
  {
    q: "What can my agent actually do?",
    a: "Chat agents answer customers on your website and WhatsApp. Voice and calling agents phone leads, book appointments, and follow up. Connect several agents as a team and they hand work to each other — a support agent can pass a hot lead to your sales agent, with full context.",
  },
  {
    q: "Can I edit my agent after it's built?",
    a: "Yes. Change what it says, which tools it uses, or when it hands over to a human — just describe the change. Nothing goes live until you approve it.",
  },
  {
    q: "What happens if my agent gets stuck?",
    a: "Your agent retries, logs exactly what happened, and hands over to a human with the full conversation — so a customer is never left talking to a stuck agent. You'll be notified when it needs you.",
  },
  {
    q: "How do credits work?",
    a: `Each completed agent task costs ${STEP_COST} credit, an AI reply ${AI_REPLY_COST}, and building an agent ${AGENT_BUILD_COST} (its test run included). Previews and failures cost nothing. You get ${FREE_PLAN.signupCredits} free credits on signup.`,
  },
];

export default function DocsPage() {
  return (
    <main id="main-content" className="relative min-h-screen bg-[#09090b] pt-28 pb-20">
      <div className="pointer-events-none absolute top-0 left-1/2 -translate-x-1/2 h-[500px] w-[600px] rounded-full bg-accent/[0.04] blur-[120px]" />

      <div className="relative mx-auto max-w-5xl px-6 lg:px-8">
        {/* Header */}
        <div className="mb-16 text-center">
          <span className="inline-flex items-center gap-2 rounded-full border border-accent/15 bg-accent/[0.06] px-4 py-1.5 text-[11px] font-bold uppercase tracking-[0.24em] text-accent">
            Documentation
          </span>
          <h1 className="mt-5 text-4xl font-semibold tracking-[-0.04em] text-white sm:text-5xl">
            Learn AutomateCraft
          </h1>
          <p className="mt-4 text-[16px] leading-7 text-white/35 max-w-xl mx-auto">
            Everything you need to build agents that call, chat, and book for you.
          </p>
        </div>

        {/* Guide cards */}
        <div className="grid gap-4 sm:grid-cols-2">
          {guides.map((guide) => (
            <Link
              key={guide.title}
              href={guide.href}
              className="group rounded-xl border border-white/[0.06] bg-white/[0.02] p-6 transition-all duration-200 hover:border-white/[0.1] hover:bg-white/[0.04]"
            >
              <div className={`flex h-10 w-10 items-center justify-center rounded-lg ${guide.bg}`}>
                <guide.icon className={`h-5 w-5 ${guide.color}`} />
              </div>
              <h3 className="mt-4 text-[15px] font-semibold text-white/80 group-hover:text-white transition-colors">
                {guide.title}
              </h3>
              <p className="mt-2 text-[13px] leading-[1.6] text-white/30">
                {guide.description}
              </p>
              <span className="mt-4 inline-flex items-center gap-1.5 text-[12px] font-semibold text-accent/70 group-hover:text-accent transition-colors">
                {guide.cta} <ArrowRight className="h-3 w-3" />
              </span>
            </Link>
          ))}
        </div>

        {/* FAQ */}
        <div className="mt-20">
          <h2 className="text-2xl font-semibold tracking-tight text-white mb-8">
            Frequently asked questions
          </h2>
          <div className="space-y-4">
            {faq.map((item) => (
              <div
                key={item.q}
                className="rounded-xl border border-white/[0.06] bg-white/[0.02] px-6 py-5"
              >
                <h3 className="text-[14px] font-semibold text-white/70">{item.q}</h3>
                <p className="mt-2 text-[13px] leading-[1.7] text-white/35">{item.a}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </main>
  );
}
