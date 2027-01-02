import { MessageSquare, PhoneCall, Users } from "lucide-react";
import Reveal from "@/components/Reveal";

const agentTypes = [
  {
    icon: MessageSquare,
    title: "Chat agents",
    description:
      "Support, sales, and FAQ agents for your website — built from one prompt, no code.",
  },
  {
    icon: PhoneCall,
    title: "Voice & calling agents",
    description:
      "Agents that talk and call for you: lead follow-ups, bookings, reminders, and more.",
  },
  {
    icon: Users,
    title: "Agent Teams",
    description:
      "Put your agents together and they work as one AI company for you — or use each agent on its own.",
  },
];

export default function AgentTeamsSection() {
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
              <div className="group h-full rounded-[24px] border border-white/[0.07] bg-[#101114] p-6 transition-all duration-300 hover:-translate-y-1 hover:border-accent/30 hover:shadow-[0_24px_60px_rgba(79,142,247,0.15)]">
                <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-accent/10 text-accent ring-1 ring-accent/15 transition-transform duration-300 group-hover:scale-105">
                  <agent.icon className="h-5 w-5" />
                </span>
                <h3 className="mt-5 text-lg font-semibold tracking-[-0.02em] text-white">
                  {agent.title}
                </h3>
                <p className="mt-2 text-sm leading-6 text-white/45">
                  {agent.description}
                </p>
              </div>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}
