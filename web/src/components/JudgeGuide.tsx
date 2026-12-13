"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  GUIDE_STEPS,
  GuideStepId,
  readGuideProgress,
  resetGuideProgress,
  subscribeGuideProgress,
} from "@/lib/guide";

export function JudgeGuide() {
  const [open, setOpen] = useState(false);
  const [doneMap, setDoneMap] = useState<Record<GuideStepId, boolean>>({
    demo_localized: false,
    pr_or_pack: false,
    guard_tested: false,
    mbr_compared: false,
  });

  useEffect(() => {
    const sync = () => setDoneMap(readGuideProgress());
    const raf = window.requestAnimationFrame(sync);
    const unsub = subscribeGuideProgress(setDoneMap);
    return () => {
      window.cancelAnimationFrame(raf);
      unsub();
    };
  }, []);

  const completedCount = GUIDE_STEPS.filter((s) => doneMap[s.id]).length;
  const total = GUIDE_STEPS.length;
  const pct = Math.round((completedCount / total) * 100);

  return (
    <div className="fixed bottom-4 right-4 z-40 flex flex-col items-end gap-2">
      {open && (
        <div className="w-[320px] max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-[#262522] bg-[#161614] text-[#F5F4F0] shadow-[0_18px_40px_rgba(20,20,19,0.28)]">
          <div className="flex items-center justify-between border-b border-[#2A2926] px-4 py-3">
            <div>
              <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#D45224]">
                2-Minute Walkthrough
              </div>
              <div className="mt-0.5 text-sm font-bold text-white">Explore BhashaKit</div>
            </div>
            <div className="flex items-center gap-2">
              {completedCount > 0 && (
                <button
                  type="button"
                  onClick={() => resetGuideProgress()}
                  className="font-mono text-[10px] text-[#8C887F] hover:text-white"
                >
                  Reset
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close walkthrough guide"
                className="rounded-md border border-[#32312D] px-2 py-0.5 font-mono text-[11px] text-[#A8A49B] hover:bg-[#252420] hover:text-white"
              >
                ✕
              </button>
            </div>
          </div>

          <div className="px-4 pt-3">
            <div className="flex items-center justify-between font-mono text-[10px] text-[#A8A49B] tabular-nums">
              <span>{completedCount === total ? "All steps explored" : "Interactive checklist"}</span>
              <span>
                {completedCount}/{total}
              </span>
            </div>
            <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-[#2A2926]">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  completedCount === total ? "bg-[#34D399]" : "bg-[#D45224]"
                }`}
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>

          <div className="space-y-1.5 p-3">
            {GUIDE_STEPS.map((step) => {
              const done = doneMap[step.id];
              return (
                <Link
                  key={step.id}
                  href={step.href}
                  onClick={() => setOpen(false)}
                  className={`flex items-start justify-between gap-2.5 rounded-xl border p-2.5 transition-colors ${
                    done
                      ? "border-[#243B33] bg-[#162621]/70 hover:border-[#2F4E43]"
                      : "border-[#2A2926] bg-[#1D1C19] hover:border-[#42403A] hover:bg-[#24231F]"
                  }`}
                >
                  <div className="flex min-w-0 items-start gap-2.5">
                    <span
                      className={`mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md font-mono text-[10px] font-bold ${
                        done ? "bg-[#0F6E56] text-white" : "border border-[#3C3A35] text-[#A8A49B]"
                      }`}
                    >
                      {done ? "✓" : step.num}
                    </span>
                    <div className="min-w-0">
                      <div className={`text-xs font-semibold ${done ? "text-[#A7F3D0]" : "text-white"}`}>
                        {step.title}
                      </div>
                      <div className="mt-0.5 text-[11px] leading-snug text-[#9E9A90]">{step.subtitle}</div>
                    </div>
                  </div>
                  <span className="shrink-0 self-center font-mono text-[10px] text-[#D45224]">→</span>
                </Link>
              );
            })}
          </div>
        </div>
      )}

      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="inline-flex items-center gap-2 rounded-full border border-[#2A2926] bg-[#141413] px-3.5 py-2 text-xs font-semibold text-white shadow-[0_6px_20px_rgba(20,20,19,0.22)] transition-transform hover:scale-[1.02] hover:bg-[#232320]"
      >
        <span
          className={`h-2 w-2 rounded-full ${completedCount === total ? "bg-[#34D399]" : "bg-[#D45224]"}`}
          aria-hidden="true"
        />
        <span>Guide</span>
        <span className="rounded-full bg-white/10 px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-[#E6E3DC]">
          {completedCount}/{total}
        </span>
      </button>
    </div>
  );
}
