"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Check, MessageSquare, PhoneCall, Play, Users } from "lucide-react";
import Reveal from "@/components/Reveal";

type Demo = {
  id: string;
  tab: string;
  icon: typeof PhoneCall;
  prompt: string;
  plan: string[];
  resultTitle: string;
  resultLines: string[];
};

const DEMOS: Demo[] = [
  {
    id: "sales",
    tab: "Sales calling agent",
    icon: PhoneCall,
    prompt: "Call every new lead, explain our offer, and book a meeting.",
    plan: ["Reads your offer and prices", "Calls new leads within minutes", "Answers questions, handles “busy”", "Books into your calendar"],
    resultTitle: "Live call · Lead from your form",
    resultLines: ["“Hi, you asked about pricing — is now a good time?”", "Meeting booked for tomorrow, 11 am ✓"],
  },
  {
    id: "support",
    tab: "Support chat agent",
    icon: MessageSquare,
    prompt: "Answer customer questions on WhatsApp, day and night.",
    plan: ["Learns your prices and policies", "Replies in seconds, in your words", "Checks order status", "Hands tricky cases to you"],
    resultTitle: "WhatsApp · Customer chat",
    resultLines: ["“Hi, where is my order?”", "“It reaches you tomorrow by 2 pm. Want the tracking link?”"],
  },
  {
    id: "team",
    tab: "Agent team for my store",
    icon: Users,
    prompt: "Run my store: support, sales, and bookings together.",
    plan: ["Support agent answers shoppers", "Sales agent follows up buyers", "Booking agent confirms and reminds", "You see all work in one place"],
    resultTitle: "Agent Team · Handing off",
    resultLines: ["Support spots a buyer → hands to Sales", "Sales closes → Booking confirms ✓"],
  },
];

const PHASES = ["typing", "building", "working"] as const;

export default function LiveAgentDemoSection() {
  const reduceMotion = useReducedMotion() ?? false;
  const [active, setActive] = useState(0);
  const [phase, setPhase] = useState(0);
  const [typed, setTyped] = useState(0);
  const [stepsDone, setStepsDone] = useState(0);
  const demo = DEMOS[active];

  useEffect(() => {
    if (reduceMotion) {
      setPhase(2);
      setTyped(demo.prompt.length);
      setStepsDone(demo.plan.length);
      return;
    }
    setPhase(0);
    setTyped(0);
    setStepsDone(0);
    const timers: ReturnType<typeof setTimeout>[] = [];
    const typeMs = 26;
    for (let i = 1; i <= demo.prompt.length; i++) {
      timers.push(setTimeout(() => setTyped(i), i * typeMs));
    }
    const buildStart = demo.prompt.length * typeMs + 450;
    timers.push(setTimeout(() => setPhase(1), buildStart));
    demo.plan.forEach((_, i) => {
      timers.push(setTimeout(() => setStepsDone(i + 1), buildStart + 500 + i * 620));
    });
    const workStart = buildStart + 500 + demo.plan.length * 620 + 350;
    timers.push(setTimeout(() => setPhase(2), workStart));
    timers.push(setTimeout(() => setActive((a) => (a + 1) % DEMOS.length), workStart + 4200));
    return () => timers.forEach(clearTimeout);
  }, [active, demo, reduceMotion]);

  return (
    <section className="relative border-t border-white/[0.04] bg-[#09090b] px-5 py-20 sm:px-8 lg:px-10">
      <div className="mx-auto max-w-6xl">
        <Reveal>
          <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-accent/15 bg-accent/[0.05] px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.22em] text-accent/80">
            <Play className="h-3.5 w-3.5" />
            See it work
          </div>
          <h2 className="max-w-2xl text-[2rem] font-semibold leading-[1.02] tracking-[-0.045em] text-white sm:text-[2.8rem]">
            Watch an agent get built. Then watch it work.
          </h2>
          <p className="mt-5 max-w-xl text-[0.98rem] leading-7 text-white/45">
            Pick a job. This is the same flow you get: one prompt, a clear
            plan you approve, then an agent doing real work.
          </p>
        </Reveal>

        <div className="mt-10 flex flex-wrap gap-2" role="tablist" aria-label="Agent demos">
          {DEMOS.map((item, index) => (
            <button
              key={item.id}
              role="tab"
              aria-selected={index === active}
              onClick={() => setActive(index)}
              className={`inline-flex items-center gap-2 rounded-full border px-4 py-2 text-sm font-semibold transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 ${
                index === active
                  ? "border-accent/50 bg-accent/[0.14] text-white"
                  : "border-white/10 bg-white/[0.03] text-white/55 hover:border-accent/30 hover:text-white"
              }`}
            >
              <item.icon className="h-4 w-4 text-accent" />
              {item.tab}
            </button>
          ))}
        </div>

        <div className="mt-6 grid gap-4 lg:grid-cols-2">
          <div className="rounded-[24px] border border-white/[0.07] bg-[#101114] p-6">
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-white/30">
              1 · You describe the job
            </p>
            <div className="mt-4 min-h-20 rounded-2xl border border-white/[0.06] bg-black/25 p-4 text-[0.98rem] leading-7 text-white/85">
              {demo.prompt.slice(0, typed)}
              <motion.span
                aria-hidden="true"
                className="ml-0.5 inline-block h-4 w-[2px] translate-y-0.5 bg-accent"
                animate={reduceMotion ? undefined : { opacity: [1, 0, 1] }}
                transition={{ duration: 0.9, repeat: Infinity }}
              />
            </div>

            <p className="mt-7 text-[11px] font-semibold uppercase tracking-[0.2em] text-white/30">
              2 · AutomateCraft builds the plan
            </p>
            <ul className="mt-4 space-y-3">
              {demo.plan.map((step, index) => {
                const done = index < stepsDone;
                return (
                  <li key={step} className="flex items-center gap-3 text-sm">
                    <span
                      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border transition-all duration-300 ${
                        done
                          ? "border-accent/50 bg-accent/[0.16] text-accent"
                          : "border-white/10 text-transparent"
                      }`}
                    >
                      <Check className="h-3.5 w-3.5" />
                    </span>
                    <span className={done ? "text-white/85" : "text-white/35"}>{step}</span>
                  </li>
                );
              })}
            </ul>
          </div>

          <div className="relative flex flex-col overflow-hidden rounded-[24px] border border-white/[0.07] bg-[#101114] p-6">
            <motion.div
              aria-hidden="true"
              className="pointer-events-none absolute -right-16 -top-16 h-48 w-48 rounded-full bg-accent/[0.1] blur-[70px]"
              animate={reduceMotion ? undefined : { opacity: [0.6, 1, 0.6] }}
              transition={{ duration: 5, repeat: Infinity, ease: "easeInOut" }}
            />
            <p className="relative text-[11px] font-semibold uppercase tracking-[0.2em] text-white/30">
              3 · Your agent goes to work
            </p>
            <AnimatePresence mode="wait">
              {phase === 2 ? (
                <motion.div
                  key={`${demo.id}-work`}
                  initial={{ opacity: 0, y: reduceMotion ? 0 : 16 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: reduceMotion ? 0 : 0.5, ease: [0.22, 1, 0.36, 1] }}
                  className="relative mt-5 flex flex-1 flex-col justify-center"
                >
                  <p className="flex items-center gap-2 text-sm font-semibold text-white">
                    <motion.span
                      className="h-2 w-2 rounded-full bg-emerald-400"
                      animate={reduceMotion ? undefined : { opacity: [1, 0.3, 1] }}
                      transition={{ duration: 1.4, repeat: Infinity }}
                    />
                    {demo.resultTitle}
                  </p>
                  <div className="mt-5 space-y-3">
                    {demo.resultLines.map((line, index) => (
                      <motion.p
                        key={line}
                        initial={{ opacity: 0, y: reduceMotion ? 0 : 12 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: reduceMotion ? 0 : 0.45, delay: reduceMotion ? 0 : 0.35 + index * 0.7 }}
                        className={`w-fit max-w-[92%] rounded-2xl px-4 py-3 text-sm leading-6 ${
                          index === 0
                            ? "rounded-bl-md bg-white/[0.07] text-white/80"
                            : "ml-auto rounded-br-md border border-accent/25 bg-accent/[0.12] text-white"
                        }`}
                      >
                        {line}
                      </motion.p>
                    ))}
                  </div>
                  <p className="mt-6 text-xs leading-5 text-white/35">
                    Demo preview — your real agent uses your prices, your
                    calendar, and asks you before anything important.
                  </p>
                </motion.div>
              ) : (
                <motion.p
                  key={`${demo.id}-wait`}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="relative mt-5 flex flex-1 items-center text-sm leading-6 text-white/40"
                >
                  {PHASES[phase] === "typing"
                    ? "Listening to the job…"
                    : "Building your agent plan…"}
                </motion.p>
              )}
            </AnimatePresence>
          </div>
        </div>
      </div>
    </section>
  );
}
