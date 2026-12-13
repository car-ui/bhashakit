"use client";

import { INDIC_LANGUAGES } from "@/lib/api";
import { LangProgress } from "@/lib/runner";

export function ProgressPanel({ progress }: { progress: Record<string, LangProgress> }) {
  const entries = Object.values(progress);
  if (entries.length === 0) return null;

  return (
    <div className="space-y-3">
      {entries.map((p) => {
        const langMeta = INDIC_LANGUAGES.find((l) => l.code === p.lang);
        const pct = p.total > 0 ? Math.round((p.done / p.total) * 100) : 0;
        return (
          <div key={p.lang} className="rounded-xl border border-[#E6E3DC] bg-white p-4 shadow-[0_1px_2px_rgba(20,20,19,0.03)]">
            <div className="mb-2 flex items-center justify-between text-sm">
              <div className="font-bold text-[#141413]">
                {langMeta ? `${langMeta.name} (${langMeta.native})` : p.lang}
              </div>
              <div className="flex items-center gap-2 text-xs text-[#57554F]">
                {p.isPrecomputed && (
                  <span className="rounded-md border border-[#E6E3DC] bg-[#F8F7F4] px-2 py-0.5 font-mono text-[10px] font-medium text-[#57554F]">
                    precomputed cache
                  </span>
                )}
                {p.usedCacheFallback && (
                  <span className="rounded-md bg-amber-50 px-2 py-0.5 font-mono text-[10px] font-medium text-amber-800">
                    served from cache (not live-checked)
                  </span>
                )}
                <span className="font-mono font-bold text-[#141413] tabular-nums">{pct}%</span>
              </div>
            </div>

            <div className="mb-3 h-1.5 w-full overflow-hidden rounded-full bg-[#ECEAE3]">
              <div
                className={`h-full rounded-full transition-all duration-300 ${pct === 100 ? "bg-[#0F6E56]" : "bg-[#C84B1F]"}`}
                style={{ width: `${pct}%` }}
              />
            </div>

            <div className="flex flex-wrap gap-x-3.5 gap-y-1 font-mono text-[11px] text-[#7C7972] tabular-nums">
              <span>Found: <strong className="text-[#141413]">{p.total}</strong></span>
              <span>Translated: <strong className="text-[#141413]">{p.done}/{p.total}</strong></span>
              {!p.isPrecomputed && !p.usedCacheFallback && (
                <span>Placeholders safe: <strong className="text-[#0F6E56]">{p.placeholdersSafe}/{p.done || p.total}</strong></span>
              )}
              <span>Auto-fixed: <strong className="text-amber-700">{p.fixed}</strong></span>
              <span>Flagged: <strong className="text-rose-700">{p.flagged}</strong></span>
              <span>Cached: <strong className="text-[#141413]">{p.cached}</strong></span>
            </div>
          </div>
        );
      })}
    </div>
  );
}
