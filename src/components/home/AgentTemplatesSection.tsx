"use client";

import { useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ArrowUpRight, Check, LayoutTemplate, X } from "lucide-react";
import Reveal from "@/components/Reveal";
import { agentTemplates, type AgentTemplate } from "@/components/home/agent-templates";

export const USE_TEMPLATE_EVENT = "automatecraft:use-template";

function applyTemplate(template: AgentTemplate) {
  window.dispatchEvent(
    new CustomEvent(USE_TEMPLATE_EVENT, { detail: { prompt: template.prompt } }),
  );
  document.getElementById("home")?.scrollIntoView({ behavior: "smooth" });
}

export default function AgentTemplatesSection() {
  const reduceMotion = useReducedMotion();
  const [selected, setSelected] = useState<AgentTemplate | null>(null);

  return (
    <section className="relative border-t border-white/[0.04] bg-[#09090b] px-5 py-20 sm:px-8 lg:px-10">
      <div className="mx-auto max-w-6xl">
        <Reveal>
          <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-accent/15 bg-accent/[0.05] px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.22em] text-accent/80">
            <LayoutTemplate className="h-3.5 w-3.5" />
            Agent templates
          </div>
          <h2 className="max-w-2xl text-[2rem] font-semibold leading-[1.02] tracking-[-0.045em] text-white sm:text-[2.8rem]">
            Start from a ready agent, not a blank box.
          </h2>
          <p className="mt-5 max-w-xl text-[0.98rem] leading-7 text-white/45">
            Pick a template, see exactly what the agent does, then make it
            yours with one click. You can edit everything after.
          </p>
        </Reveal>

        <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {agentTemplates.map((template, index) => (
            <Reveal key={template.id} delay={index * 0.06}>
              <button
                type="button"
                onClick={() => setSelected(template)}
                className="group flex h-full w-full flex-col rounded-[24px] border border-white/[0.07] bg-[#101114] p-6 text-left transition-all duration-300 hover:-translate-y-1.5 hover:border-accent/40 hover:shadow-[0_24px_60px_rgba(79,142,247,0.16)] active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
              >
                <span className="inline-flex w-fit rounded-full bg-accent/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-accent ring-1 ring-accent/15">
                  {template.type}
                </span>
                <span className="mt-4 text-lg font-semibold tracking-[-0.02em] text-white">
                  {template.name}
                </span>
                <span className="mt-1 text-xs font-medium uppercase tracking-[0.08em] text-white/35">
                  {template.audience}
                </span>
                <span className="mt-3 flex-1 text-sm leading-6 text-white/45">
                  {template.job}
                </span>
                <span className="mt-5 inline-flex items-center gap-1 text-sm font-semibold text-accent">
                  See template
                  <ArrowUpRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                </span>
              </button>
            </Reveal>
          ))}
        </div>
      </div>

      <AnimatePresence>
        {selected ? (
          <motion.div
            className="fixed inset-0 z-[90] flex items-end justify-center bg-black/70 p-4 backdrop-blur-sm sm:items-center"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setSelected(null)}
          >
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label={selected.name}
              className="max-h-[88vh] w-full max-w-lg overflow-y-auto rounded-[24px] border border-white/10 bg-[#101114] p-6 shadow-[0_32px_80px_rgba(0,0,0,0.5)]"
              initial={{ opacity: 0, y: reduceMotion ? 0 : 24, scale: reduceMotion ? 1 : 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: reduceMotion ? 0 : 16, scale: reduceMotion ? 1 : 0.98 }}
              transition={{ duration: reduceMotion ? 0 : 0.25, ease: [0.22, 1, 0.36, 1] }}
              onClick={(event) => event.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-accent">
                    {selected.type}
                  </p>
                  <h3 className="mt-1 text-xl font-semibold tracking-[-0.02em] text-white">
                    {selected.name}
                  </h3>
                  <p className="mt-1 text-sm text-white/45">{selected.audience}</p>
                </div>
                <button
                  type="button"
                  aria-label="Close template"
                  onClick={() => setSelected(null)}
                  className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/5 text-white/70 transition hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="mt-5 space-y-4 text-sm leading-6 text-white/60">
                <p>
                  <span className="font-semibold text-white">Job: </span>
                  {selected.job}
                </p>
                <p className="rounded-2xl border border-white/[0.07] bg-black/25 p-4 italic text-white/70">
                  “{selected.firstLine}”
                </p>
                <div>
                  <p className="font-semibold text-white">It asks</p>
                  <ul className="mt-1 space-y-1">
                    {selected.questions.map((question) => (
                      <li key={question} className="flex gap-2">
                        <Check className="mt-1 h-4 w-4 shrink-0 text-accent" />
                        {question}
                      </li>
                    ))}
                  </ul>
                </div>
                <p>
                  <span className="font-semibold text-white">Tools: </span>
                  {selected.tools.join(" · ")}
                </p>
                <p>
                  <span className="font-semibold text-white">Never: </span>
                  {selected.guardrails.join("; ")}.
                </p>
                <p>
                  <span className="font-semibold text-white">Success: </span>
                  {selected.success}
                </p>
              </div>

              <button
                type="button"
                onClick={() => {
                  applyTemplate(selected);
                  setSelected(null);
                }}
                className="mt-6 inline-flex h-11 w-full items-center justify-center rounded-full bg-accent px-5 text-sm font-semibold text-white transition-all duration-200 hover:bg-[#5c95fb] active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
              >
                Use this template
              </button>
            </motion.div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </section>
  );
}
