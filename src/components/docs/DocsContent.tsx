"use client";

import { useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ArrowRight, BookOpen, Check, ChevronDown, Settings, Shield, Zap } from "lucide-react";
import { AGENT_BUILD_COST, AI_REPLY_COST, FREE_PLAN, STEP_COST } from "@/lib/plans";

const EASE = [0.22, 1, 0.36, 1] as const;

const guides = [
  { icon: Zap, title: "Getting Started", description: "Build your first agent in minutes: describe the job, review its plan, test it, and let it start.", href: "/signup", cta: "Start now" },
  { icon: BookOpen, title: "How Agent Plans Work", description: "See how a prompt becomes an agent: what it says, what it asks, which tools it uses, and when it hands over to you.", href: "/why-us", cta: "Learn more" },
  { icon: Settings, title: "Connecting Integrations", description: "Connect WhatsApp, Slack, Google Sheets, and 60+ other apps so your agents can message, book, and update records.", href: "/integrations", cta: "View integrations" },
  { icon: Shield, title: "Credits & Usage", description: "What building an agent costs, what its calls and chats cost, and how to spend credits wisely.", href: "/how-credits-work", cta: "View pricing" },
];

const faq = [
  { q: "How does AutomateCraft build an agent?", a: "You describe the job in plain English — for example, “call new leads and book meetings.” AutomateCraft builds the agent's plan: what it says, what it asks, which tools it needs, and when it hands over to a human. You review and test it before it talks to anyone." },
  { q: "What can my agent actually do?", a: "Chat agents answer customers on your website and WhatsApp. Voice and calling agents phone leads, book appointments, and follow up. Connect several agents as a team and they hand work to each other — a support agent can pass a hot lead to your sales agent, with full context." },
  { q: "Can I edit my agent after it's built?", a: "Yes. Change what it says, which tools it uses, or when it hands over to a human — just describe the change. Nothing goes live until you approve it." },
  { q: "What happens if my agent gets stuck?", a: "Your agent retries, logs exactly what happened, and hands over to a human with the full conversation — so a customer is never left talking to a stuck agent. You'll be notified when it needs you." },
  { q: "How do credits work?", a: `Each completed agent task costs ${STEP_COST} credit, an AI reply ${AI_REPLY_COST}, and building an agent ${AGENT_BUILD_COST} (its test run included). Previews and failures cost nothing. You get ${FREE_PLAN.signupCredits} free credits on signup.` },
];

const stripSteps = ["Describe the job", "Approve the plan", "Agent goes to work"];

export default function DocsContent() {
  const reduceMotion = useReducedMotion() ?? false;
  const [open, setOpen] = useState(0);

  return (
    <main id="main-content" className="relative min-h-screen overflow-hidden bg-[#09090b] pb-20 pt-32">
      <motion.div
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-0 h-[500px] w-[640px] max-w-[92vw] -translate-x-1/2 rounded-full bg-accent/[0.09] blur-[120px]"
        animate={reduceMotion ? undefined : { x: ["-54%", "-46%", "-54%"], opacity: [0.7, 1, 0.7] }}
        transition={{ duration: 9, repeat: Infinity, ease: "easeInOut" }}
      />
      <div className="relative mx-auto max-w-5xl px-6 lg:px-8">
        <motion.div
          className="mb-12 text-center"
          initial={{ opacity: 0, y: reduceMotion ? 0 : 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: reduceMotion ? 0 : 0.7, ease: EASE }}
        >
          <span className="inline-flex items-center gap-2 rounded-full border border-accent/15 bg-accent/[0.06] px-4 py-1.5 text-[11px] font-bold uppercase tracking-[0.24em] text-accent">
            Documentation
          </span>
          <h1 className="mt-5 text-4xl font-semibold tracking-[-0.04em] text-white sm:text-5xl">
            Learn AutomateCraft
          </h1>
          <p className="mx-auto mt-4 max-w-xl text-[16px] leading-7 text-white/50">
            Everything you need to build agents that call, chat, and book for you.
          </p>
        </motion.div>

        <motion.div
          className="mb-12 flex flex-col items-center justify-center gap-3 rounded-[20px] border border-white/[0.07] bg-[#101114] px-6 py-5 sm:flex-row sm:gap-0"
          initial={{ opacity: 0, y: reduceMotion ? 0 : 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: reduceMotion ? 0 : 0.6, delay: reduceMotion ? 0 : 0.2, ease: EASE }}
        >
          {stripSteps.map((step, index) => (
            <div key={step} className="flex items-center">
              <motion.span
                className="inline-flex items-center gap-2 rounded-full border border-accent/25 bg-accent/[0.08] px-4 py-2 text-sm font-semibold text-white"
                animate={reduceMotion ? undefined : { borderColor: ["rgba(79,142,247,0.25)", "rgba(79,142,247,0.75)", "rgba(79,142,247,0.25)"] }}
                transition={{ duration: 3.6, repeat: Infinity, delay: index * 1.2, ease: "easeInOut" }}
              >
                <Check className="h-3.5 w-3.5 text-accent" />
                {step}
              </motion.span>
              {index < stripSteps.length - 1 ? (
                <motion.span
                  aria-hidden="true"
                  className="mx-3 hidden text-accent sm:block"
                  animate={reduceMotion ? undefined : { x: [0, 4, 0], opacity: [0.4, 1, 0.4] }}
                  transition={{ duration: 1.8, repeat: Infinity, delay: index * 0.4 }}
                >
                  <ArrowRight className="h-4 w-4" />
                </motion.span>
              ) : null}
            </div>
          ))}
        </motion.div>

        <div className="grid gap-4 sm:grid-cols-2">
          {guides.map((guide, index) => (
            <motion.div
              key={guide.title}
              initial={{ opacity: 0, y: reduceMotion ? 0 : 22 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: "-40px" }}
              transition={{ duration: reduceMotion ? 0 : 0.55, delay: reduceMotion ? 0 : index * 0.09, ease: EASE }}
            >
              <Link
                href={guide.href}
                className="group block h-full rounded-[20px] border border-white/[0.07] bg-[#101114] p-6 transition-all duration-300 hover:-translate-y-1 hover:border-accent/35 hover:shadow-[0_20px_50px_rgba(79,142,247,0.14)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
              >
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-accent/10 ring-1 ring-accent/15 transition-transform duration-300 group-hover:scale-110">
                  <guide.icon className="h-5 w-5 text-accent" />
                </div>
                <h3 className="mt-4 text-[15px] font-semibold text-white/85 transition-colors group-hover:text-white">
                  {guide.title}
                </h3>
                <p className="mt-2 text-[13px] leading-[1.6] text-white/45">{guide.description}</p>
                <span className="mt-4 inline-flex items-center gap-1.5 text-[12px] font-semibold text-accent/80 transition-colors group-hover:text-accent">
                  {guide.cta}
                  <ArrowRight className="h-3 w-3 transition-transform duration-200 group-hover:translate-x-1" />
                </span>
              </Link>
            </motion.div>
          ))}
        </div>

        <div className="mt-20">
          <motion.h2
            className="mb-8 text-2xl font-semibold tracking-tight text-white"
            initial={{ opacity: 0, y: reduceMotion ? 0 : 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: reduceMotion ? 0 : 0.5, ease: EASE }}
          >
            Frequently asked questions
          </motion.h2>
          <div className="space-y-3">
            {faq.map((item, index) => {
              const isOpen = open === index;
              return (
                <div key={item.q} className={`overflow-hidden rounded-[16px] border bg-[#101114] transition-colors duration-300 ${isOpen ? "border-accent/30" : "border-white/[0.07]"}`}>
                  <button
                    onClick={() => setOpen(isOpen ? -1 : index)}
                    aria-expanded={isOpen}
                    className="flex w-full items-center justify-between gap-4 px-6 py-5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
                  >
                    <span className="text-[14px] font-semibold text-white/85">{item.q}</span>
                    <motion.span animate={{ rotate: isOpen ? 180 : 0 }} transition={{ duration: reduceMotion ? 0 : 0.3 }}>
                      <ChevronDown className="h-4 w-4 shrink-0 text-accent" />
                    </motion.span>
                  </button>
                  <AnimatePresence initial={false}>
                    {isOpen ? (
                      <motion.div
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: "auto", opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: reduceMotion ? 0 : 0.35, ease: EASE }}
                      >
                        <p className="px-6 pb-5 text-[13px] leading-[1.7] text-white/50">{item.a}</p>
                      </motion.div>
                    ) : null}
                  </AnimatePresence>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </main>
  );
}
