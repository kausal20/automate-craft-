"use client";

import { motion, useReducedMotion } from "framer-motion";
import { CalendarCheck, MessageSquare, PhoneCall, Users } from "lucide-react";
import Reveal from "@/components/Reveal";

const EASE = [0.22, 1, 0.36, 1] as const;

function ChatScene({ reduce }: { reduce: boolean }) {
  return (
    <div className="flex h-full flex-col justify-center gap-3 px-5 py-6">
      <motion.div
        className="w-fit max-w-[80%] rounded-2xl rounded-bl-md bg-white/[0.07] px-4 py-2.5 text-sm text-white/75"
        initial={{ opacity: 0, y: reduce ? 0 : 10 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, margin: "-60px" }}
        transition={{ duration: reduce ? 0 : 0.45, ease: EASE }}
      >
        Hi, where is my order?
      </motion.div>
      <motion.div
        className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-md border border-accent/25 bg-accent/[0.12] px-4 py-2.5 text-sm leading-6 text-white"
        initial={{ opacity: 0, y: reduce ? 0 : 10 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, margin: "-60px" }}
        animate={reduce ? undefined : { opacity: [0, 1, 1, 0.25, 1] }}
        transition={{ duration: reduce ? 0 : 5.5, delay: reduce ? 0 : 0.55, repeat: reduce ? 0 : Infinity, times: [0, 0.12, 0.78, 0.9, 1], ease: EASE }}
      >
        It reaches you tomorrow by 2 pm. Want the tracking link?
      </motion.div>
    </div>
  );
}

const WAVE_BARS = [10, 18, 26, 34, 22, 40, 30, 46, 36, 24, 42, 32, 20, 38, 28, 44, 34, 22, 30, 18, 26, 14];

function VoiceScene({ reduce }: { reduce: boolean }) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-5 px-5 py-6">
      <div className="flex h-12 items-center gap-[3px]" aria-hidden="true">
        {WAVE_BARS.map((height, index) => (
          <motion.span
            key={index}
            className="w-[3px] rounded-full bg-accent"
            style={{ height }}
            animate={
              reduce
                ? undefined
                : { scaleY: [1, 0.45 + ((index * 7) % 10) / 14, 1] }
            }
            transition={{
              duration: 1.1,
              repeat: Infinity,
              delay: index * 0.055,
              ease: "easeInOut",
            }}
          />
        ))}
      </div>
      <p className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.22em] text-white/40">
        <motion.span
          className="h-1.5 w-1.5 rounded-full bg-accent"
          animate={reduce ? undefined : { opacity: [1, 0.25, 1] }}
          transition={{ duration: 1.4, repeat: Infinity, ease: "easeInOut" }}
        />
        Live call · Sales calling agent
      </p>
    </div>
  );
}

function TeamScene({ reduce }: { reduce: boolean }) {
  const pills = [
    { icon: MessageSquare, label: "Support agent", note: "hands off ↘", className: "self-start" },
    { icon: PhoneCall, label: "Sales agent", note: "", className: "self-end" },
    { icon: CalendarCheck, label: "Booking agent", note: "✓ books", className: "self-start ml-6" },
  ];
  return (
    <div className="flex h-full flex-col justify-center gap-3 px-5 py-6">
      {pills.map((pill, index) => (
        <motion.div
          key={pill.label}
          className={`flex items-center gap-3 ${pill.className}`}
          initial={{ opacity: 0, x: reduce ? 0 : index % 2 ? 18 : -18 }}
          whileInView={{ opacity: 1, x: 0 }}
          viewport={{ once: true, margin: "-60px" }}
          transition={{
            duration: reduce ? 0 : 0.5,
            delay: reduce ? 0 : 0.25 + index * 0.45,
            ease: EASE,
          }}
        >
          <motion.span animate={reduce ? undefined : { borderColor: ["rgba(255,255,255,0.1)", "rgba(79,142,247,0.65)", "rgba(255,255,255,0.1)"] }} transition={{ duration: 3.6, repeat: Infinity, delay: index * 1.2, ease: "easeInOut" }} className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.05] py-1.5 pl-1.5 pr-4 text-sm font-semibold text-white">
            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-accent/15 text-accent">
              <pill.icon className="h-3.5 w-3.5" />
            </span>
            {pill.label}
          </motion.span>
          {pill.note ? (
            <span className="text-xs font-medium text-accent/80">{pill.note}</span>
          ) : null}
        </motion.div>
      ))}
    </div>
  );
}

const agentTypes = [
  {
    badge: "Chat agents",
    title: "Chat agents",
    description:
      "Answer customers on your website and WhatsApp, day and night — in your words, with your prices and policies.",
    points: [
      "Support questions answered in seconds",
      "Order status, prices, and timings",
      "Hands tricky cases to a human, with a summary",
    ],
    Scene: ChatScene,
  },
  {
    badge: "Voice & calling",
    title: "Voice & calling agents",
    description:
      "Call new leads while they are still interested, explain your offer, answer questions, and book the meeting.",
    points: [
      "Every lead called, none forgotten",
      "Books straight into your calendar",
      "Stops politely the moment someone says no",
    ],
    Scene: VoiceScene,
  },
  {
    badge: "Agent Teams",
    title: "Agent Teams",
    description:
      "Your existing agents, working together as one AI company for you — while each one still works on its own.",
    points: [
      "Support spots a buyer, sales takes over",
      "Booking confirms, follow-up reminds",
      "You see the whole team's work in one place",
    ],
    Scene: TeamScene,
  },
];

export default function AgentTeamsSection() {
  const reduceMotion = useReducedMotion() ?? false;

  return (
    <section className="relative border-t border-white/[0.04] bg-[#09090b] px-5 py-20 sm:px-8 lg:px-10">
      <div className="mx-auto max-w-6xl">
        <Reveal>
          <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-accent/15 bg-accent/[0.05] px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.22em] text-accent/80">
            <Users className="h-3.5 w-3.5" />
            Agent Teams
          </div>
          <h2 className="max-w-2xl text-[2rem] font-semibold leading-[1.02] tracking-[-0.045em] text-white sm:text-[2.8rem]">
            One prompt. One agent. Or a whole AI team.
          </h2>
          <p className="mt-5 max-w-xl text-[0.98rem] leading-7 text-white/45">
            Describe the work and AutomateCraft builds the agent for it. Keep
            using agents one by one — or connect them into a team that works
            together for you.
          </p>
        </Reveal>

        <div className="mt-12 grid gap-4 md:grid-cols-3">
          {agentTypes.map((agent, index) => (
            <Reveal key={agent.title} delay={index * 0.08}>
              <div className="group h-full rounded-[24px] border border-white/[0.07] bg-[#101114] p-5 transition-all duration-300 hover:-translate-y-1 hover:border-accent/30 hover:shadow-[0_24px_60px_rgba(79,142,247,0.15)] sm:p-6">
                <div className="h-44 overflow-hidden rounded-[18px] border border-white/[0.06] bg-black/25">
                  <agent.Scene reduce={reduceMotion} />
                </div>
                <span className="mt-6 inline-flex rounded-full border border-accent/20 bg-accent/[0.06] px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-accent">
                  {agent.badge}
                </span>
                <h3 className="mt-4 text-xl font-semibold tracking-[-0.02em] text-white">
                  {agent.title}
                </h3>
                <p className="mt-2 text-sm leading-6 text-white/45">
                  {agent.description}
                </p>
                <ul className="mt-5 space-y-2.5 border-t border-white/[0.06] pt-5">
                  {agent.points.map((point) => (
                    <li key={point} className="flex gap-2.5 text-sm leading-6 text-white/55">
                      <span className="text-accent" aria-hidden="true">—</span>
                      {point}
                    </li>
                  ))}
                </ul>
              </div>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}
