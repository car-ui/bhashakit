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
          <div key={p.lang} className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm">
            <div className="mb-2 flex items-center justify-between text-sm">
              <div className="font-semibold text-slate-900">
                {langMeta ? `${langMeta.name} (${langMeta.native})` : p.lang}
              </div>
              <div className="flex items-center gap-2 text-xs text-slate-600">
                {p.isPrecomputed && (
                  <span className="rounded-full bg-indigo-50 px-2 py-0.5 font-medium text-indigo-700">
                    precomputed cache
                  </span>
                )}
                {p.usedCacheFallback && (
                  <span className="rounded-full bg-amber-100 px-2 py-0.5 font-medium text-amber-800">
                    served from cache (not live-checked)
                  </span>
                )}
                <span className="font-semibold text-indigo-700">{pct}%</span>
              </div>
            </div>

            <div className="mb-2.5 h-2 w-full overflow-hidden rounded-full bg-slate-100">
              <div
                className="h-full rounded-full bg-indigo-600 transition-all duration-300"
                style={{ width: `${pct}%` }}
              />
            </div>

            <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-600">
              <span>Found: <strong className="text-slate-900">{p.total}</strong></span>
              <span>Translated: <strong className="text-slate-900">{p.done}/{p.total}</strong></span>
              {!p.isPrecomputed && !p.usedCacheFallback && (
                <span>Placeholders safe: <strong className="text-emerald-700">{p.placeholdersSafe}/{p.done || p.total}</strong></span>
              )}
              <span>Auto-fixed: <strong className="text-amber-700">{p.fixed}</strong></span>
              <span>Flagged: <strong className="text-rose-700">{p.flagged}</strong></span>
              <span>Cached: <strong className="text-slate-800">{p.cached}</strong></span>
            </div>
          </div>
        );
      })}
    </div>
  );
}
