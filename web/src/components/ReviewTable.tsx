"use client";

import { useState } from "react";
import { INDIC_LANGUAGES, TranslateItemOut, UnitIO } from "@/lib/api";
import { LangProgress } from "@/lib/runner";

const STATUS_STYLES: Record<string, string> = {
  ok: "bg-emerald-50 text-emerald-700 border-emerald-200",
  fixed: "bg-amber-50 text-amber-700 border-amber-200",
  flagged: "bg-rose-50 text-rose-700 border-rose-200",
  cached: "bg-slate-100 text-slate-700 border-slate-200",
};

const TOKEN_HIGHLIGHT_RE = /(\{\{[^{}]+\}\}|%\d+\$[sdif]|%[sdif]|\{[A-Za-z0-9_]+\})/g;

function renderWithTokenPills(text: string) {
  const parts = text.split(TOKEN_HIGHLIGHT_RE);
  return parts.map((part, idx) =>
    idx % 2 === 1 ? (
      <span
        key={idx}
        className="mx-0.5 inline-block rounded border border-indigo-200 bg-indigo-50 px-1 py-0 font-mono text-[10px] font-semibold text-indigo-800"
      >
        {part}
      </span>
    ) : (
      <span key={idx}>{part}</span>
    ),
  );
}

export function ReviewTable({
  units,
  progress,
  onEditTranslation,
}: {
  units: UnitIO[];
  progress: Record<string, LangProgress>;
  onEditTranslation?: (lang: string, key: string, nextText: string) => void;
}) {
  const langs = Object.keys(progress);
  const [selectedLang, setSelectedLang] = useState<string>(langs[0] || "");
  const [filter, setFilter] = useState<string>("all");
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [draftText, setDraftText] = useState<string>("");

  const activeLang = langs.includes(selectedLang) ? selectedLang : langs[0] || "";
  if (!activeLang) return null;

  const langProg = progress[activeLang];
  const resultMap = new Map<string, TranslateItemOut>();
  for (const r of langProg?.results || []) {
    resultMap.set(r.key, r);
  }

  const rows = units
    .map((u) => ({ unit: u, res: resultMap.get(u.key) }))
    .filter((row) => {
      if (filter === "all") return true;
      return row.res?.status === filter;
    });

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-slate-900">Translation Review ({rows.length} rows)</h3>
          <p className="text-xs text-slate-500">Every string is checked for placeholders, target script, glossary terms, and length.</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-lg border border-slate-200 p-0.5 text-xs">
            {langs.map((code) => {
              const meta = INDIC_LANGUAGES.find((l) => l.code === code);
              return (
                <button
                  key={code}
                  type="button"
                  onClick={() => setSelectedLang(code)}
                  className={`rounded-md px-2.5 py-1 font-medium ${
                    activeLang === code ? "bg-indigo-700 text-white" : "text-slate-600 hover:bg-slate-100"
                  }`}
                >
                  {meta ? meta.name : code}
                </button>
              );
            })}
          </div>

          <select
            aria-label="Filter by status"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700"
          >
            <option value="all">All statuses</option>
            <option value="ok">OK</option>
            <option value="fixed">Auto-fixed</option>
            <option value="flagged">Flagged</option>
            <option value="cached">Cached</option>
          </select>
        </div>
      </div>

      <div className="max-h-[420px] overflow-auto rounded-xl border border-slate-200">
        <table className="w-full border-collapse text-left text-xs">
          <thead className="sticky top-0 bg-slate-50 text-slate-600">
            <tr>
              <th className="hidden border-b border-slate-200 px-3 py-2 font-semibold sm:table-cell">Key</th>
              <th className="border-b border-slate-200 px-2.5 py-2 font-semibold sm:px-3">English</th>
              <th className="border-b border-slate-200 px-2.5 py-2 font-semibold sm:px-3">Translation</th>
              <th className="border-b border-slate-200 px-2.5 py-2 font-semibold sm:px-3">Status</th>
              <th className="border-b border-slate-200 px-2.5 py-2 text-right font-semibold sm:px-3">Conf.</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map(({ unit, res }) => {
              const failedChecks = (res?.checks || []).filter((c) => !c.ok);
              const unverifiedCache = res?.status === "cached" && (res.checks || []).length === 0;
              const tooltip =
                failedChecks.length > 0
                  ? failedChecks.map((c) => `${c.name}: ${c.detail}`).join(" | ")
                  : unverifiedCache
                    ? "cached, not checked live"
                    : "All checks passed";
              return (
                <tr key={unit.key} className="hover:bg-slate-50">
                  <td className="hidden px-3 py-2 font-mono text-[11px] text-slate-600 sm:table-cell">{unit.key}</td>
                  <td className="px-2.5 py-2 text-slate-800 sm:px-3">{renderWithTokenPills(unit.text)}</td>
                  <td className="px-2.5 py-2 font-medium text-slate-900 sm:px-3">
                    {editingKey === unit.key ? (
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={draftText}
                          onChange={(e) => setDraftText(e.target.value)}
                          className="min-w-0 flex-1 rounded border border-indigo-400 bg-white px-2 py-1 text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            if (onEditTranslation) onEditTranslation(activeLang, unit.key, draftText);
                            setEditingKey(null);
                          }}
                          className="rounded bg-indigo-700 px-2 py-1 text-[10px] font-semibold text-white"
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingKey(null)}
                          className="rounded border border-slate-300 px-1.5 py-1 text-[10px] text-slate-600"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : res ? (
                      <div className="flex items-start justify-between gap-2">
                        <span>
                          {res.status === "flagged" ? (
                            <span className="italic text-rose-700">Omitted (flagged — fallback to English)</span>
                          ) : (
                            renderWithTokenPills(res.translation)
                          )}
                        </span>
                        {onEditTranslation && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingKey(unit.key);
                              setDraftText(res.status === "flagged" ? "" : res.translation);
                            }}
                            className="shrink-0 rounded border border-slate-200 px-1.5 py-0.5 text-[10px] font-medium text-slate-500 hover:border-indigo-300 hover:text-indigo-700"
                          >
                            Edit
                          </button>
                        )}
                      </div>
                    ) : (
                      <span className="text-slate-400">Pending...</span>
                    )}
                  </td>
                  <td className="px-3 py-2">
                    {res ? (
                      <span
                        title={tooltip}
                        className={`inline-block rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                          STATUS_STYLES[res.status] || STATUS_STYLES.cached
                        }`}
                      >
                        {unverifiedCache ? "cached (unverified)" : res.status}
                        {failedChecks.some((c) => c.name === "too_long") ? " (long)" : ""}
                      </span>
                    ) : (
                      <span className="text-slate-400">—</span>
                    )}
                  </td>
                  <td className="px-3 py-2 text-right font-mono text-[11px] text-slate-700">
                    {res && res.confidence !== undefined ? `${res.confidence}%` : "—"}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
