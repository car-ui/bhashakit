"use client";

import { useState } from "react";

export interface EvalExample {
  lang: string;
  en: string;
  ref: string;
  outputs: Record<string, string>;
}

const KEY_SYSTEMS: { id: string; label: string; highlight?: boolean }[] = [
  { id: "bhashakit+mbr:8model-hybrid-consensus", label: "8-Model Hybrid MBR (73.26)", highlight: true },
  { id: "bhashakit+fewshot_t65:glm-5.2", label: "Top Single Adaption (glm-5.2)" },
  { id: "finetuned:sarvam-translate-4b", label: "Sarvam-4B BF16 LoRA (GPU)" },
  { id: "bhashakit+gpu:nllb-200-1.3b", label: "Meta NLLB-200 1.3B" },
  { id: "base:qwen3.5-4b", label: "Untuned Qwen3.5-4B Base" },
];

export function SampleComparisons({ examples }: { examples: EvalExample[] }) {
  const [selectedLang, setSelectedLang] = useState<string>("all");
  const [expanded, setExpanded] = useState<Record<number, boolean>>({});

  if (examples.length === 0) return null;

  const langs = Array.from(new Set(examples.map((e) => e.lang)));
  const visible = selectedLang === "all" ? examples : examples.filter((e) => e.lang === selectedLang);

  return (
    <div className="rounded-2xl border border-[#E6E3DC] bg-white p-6 shadow-[0_1px_2px_rgba(20,20,19,0.03)]">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#7C7972]">
            Qualitative Audit
          </div>
          <h2 className="mt-0.5 text-base font-bold text-[#141413]">Sample Held-Out Comparisons</h2>
          <p className="mt-0.5 text-xs text-[#7C7972]">
            Comparing champion MBR consensus against single-model, LoRA fine-tune, NLLB-200, and untuned 4B base.
          </p>
        </div>

        <div className="flex flex-wrap gap-1 rounded-lg border border-[#E6E3DC] bg-[#F8F7F4] p-0.5 font-mono text-[11px]">
          <button
            type="button"
            onClick={() => setSelectedLang("all")}
            className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
              selectedLang === "all" ? "bg-[#141413] text-white" : "text-[#57554F] hover:text-[#141413]"
            }`}
          >
            All ({examples.length})
          </button>
          {langs.map((lc) => (
            <button
              key={lc}
              type="button"
              onClick={() => setSelectedLang(lc)}
              className={`rounded-md px-2 py-1 uppercase font-medium transition-colors ${
                selectedLang === lc ? "bg-[#141413] text-white" : "text-[#57554F] hover:text-[#141413]"
              }`}
            >
              {lc}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-4 grid gap-4 md:grid-cols-2">
        {visible.map((ex, idx) => {
          const isOpen = !!expanded[idx];
          const allEntries = Object.entries(ex.outputs);
          const summaryRows = KEY_SYSTEMS.filter((ks) => ex.outputs[ks.id] !== undefined);
          return (
            <div key={`${ex.lang}-${idx}`} className="flex min-w-0 flex-col justify-between rounded-xl border border-[#E6E3DC] bg-[#FAFAF8] p-4 text-xs">
              <div>
                <div className="flex items-start justify-between gap-2 border-b border-[#ECEAE3] pb-2.5">
                  <div className="font-semibold text-[#141413]">{ex.en}</div>
                  <span className="shrink-0 rounded-md bg-[#141413] px-2 py-0.5 font-mono text-[10px] font-semibold uppercase text-white">
                    {ex.lang}
                  </span>
                </div>

                <div className="mt-2.5 rounded-lg border border-emerald-200/80 bg-emerald-50/70 px-3 py-2">
                  <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#0F6E56]">
                    Human Reference
                  </div>
                  <div className="mt-0.5 font-semibold text-[#141413]">{ex.ref}</div>
                </div>

                <div className="mt-2.5 space-y-1.5">
                  {!isOpen
                    ? summaryRows.map((ks) => (
                        <div
                          key={ks.id}
                          className={`rounded-lg border px-3 py-1.5 ${
                            ks.highlight
                              ? "border-[#F2CEC1] bg-[#FDF2EE]/75"
                              : "border-[#E6E3DC] bg-white"
                          }`}
                        >
                          <div
                            className={`font-mono text-[10px] font-semibold ${
                              ks.highlight ? "text-[#A93D17]" : "text-[#7C7972]"
                            }`}
                          >
                            {ks.label}
                          </div>
                          <div className="mt-0.5 text-[#141413]">{ex.outputs[ks.id]}</div>
                        </div>
                      ))
                    : allEntries.map(([sysId, pred]) => (
                        <div key={sysId} className="rounded-lg border border-[#E6E3DC] bg-white px-2.5 py-1.5">
                          <span className="font-mono text-[10px] text-[#7C7972]">{sysId}:</span>{" "}
                          <span className="text-[#141413]">{pred}</span>
                        </div>
                      ))}
                </div>
              </div>

              {allEntries.length > summaryRows.length && (
                <button
                  type="button"
                  onClick={() => setExpanded((prev) => ({ ...prev, [idx]: !prev[idx] }))}
                  className="mt-3 self-start font-mono text-[11px] font-semibold text-[#C84B1F] hover:underline"
                >
                  {isOpen ? "Show key 5 systems" : `Show all ${allEntries.length} systems →`}
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
