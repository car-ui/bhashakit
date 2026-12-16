"use client";

import { useState } from "react";
import { INDIC_LANGUAGES, TranslateItemOut, UnitIO } from "@/lib/api";
import { LangProgress } from "@/lib/runner";

const STATUS_STYLES: Record<string, string> = {
  ok: "bg-emerald-50 text-[#0F6E56] border-emerald-200",
  fixed: "bg-amber-50 text-amber-800 border-amber-200",
  flagged: "bg-rose-50 text-rose-800 border-rose-200",
  cached: "bg-[#F2F0EA] text-[#57554F] border-[#E6E3DC]",
};

const TOKEN_HIGHLIGHT_RE = /(\{\{[^{}]+\}\}|%\d+\$[sdif]|%[sdif]|\{[A-Za-z0-9_]+\})/g;

function renderWithTokenPills(text: string) {
  const parts = text.split(TOKEN_HIGHLIGHT_RE);
  return parts.map((part, idx) =>
    idx % 2 === 1 ? (
      <span
        key={idx}
        className="mx-0.5 inline-block rounded border border-[#F2CEC1] bg-[#FDF2EE] px-1 py-0 font-mono text-[10px] font-semibold text-[#A93D17]"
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
    <div className="rounded-2xl border border-[#E6E3DC] bg-white p-5 shadow-[0_1px_2px_rgba(20,20,19,0.03)]">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-[#141413]">Translation Review ({rows.length} rows)</h3>
          <p className="text-xs text-[#7C7972]">
            Every string is checked for placeholders, target script, glossary terms, and UI length. Inline edits feed Translation Memory.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-lg border border-[#E6E3DC] bg-[#F8F7F4] p-0.5 text-xs">
            {langs.map((code) => {
              const meta = INDIC_LANGUAGES.find((l) => l.code === code);
              return (
                <button
                  key={code}
                  type="button"
                  onClick={() => setSelectedLang(code)}
                  className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                    activeLang === code ? "bg-[#141413] text-white" : "text-[#57554F] hover:text-[#141413]"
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
            className="rounded-lg border border-[#DCD8CF] bg-white px-2.5 py-1 text-xs font-medium text-[#141413]"
          >
            <option value="all">All statuses</option>
            <option value="ok">OK</option>
            <option value="fixed">Auto-fixed</option>
            <option value="flagged">Flagged</option>
            <option value="cached">Cached</option>
          </select>
        </div>
      </div>

      <div className="max-h-[420px] overflow-auto rounded-xl border border-[#E6E3DC]">
        <table className="w-full border-collapse text-left text-xs">
          <thead className="sticky top-0 bg-[#F8F7F4] text-[#57554F]">
            <tr>
              <th className="hidden border-b border-[#E6E3DC] px-3 py-2.5 font-mono text-[10px] font-semibold uppercase tracking-wider sm:table-cell">Key</th>
              <th className="border-b border-[#E6E3DC] px-2.5 py-2.5 font-mono text-[10px] font-semibold uppercase tracking-wider sm:px-3">English</th>
              <th className="border-b border-[#E6E3DC] px-2.5 py-2.5 font-mono text-[10px] font-semibold uppercase tracking-wider sm:px-3">Translation</th>
              <th className="border-b border-[#E6E3DC] px-2.5 py-2.5 font-mono text-[10px] font-semibold uppercase tracking-wider sm:px-3">Status</th>
              <th className="border-b border-[#E6E3DC] px-2.5 py-2.5 text-right font-mono text-[10px] font-semibold uppercase tracking-wider sm:px-3">Conf.</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#EFECE6]">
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
                <tr key={unit.key} className="transition-colors hover:bg-[#FAF9F6]">
                  <td className="hidden px-3 py-2.5 font-mono text-[11px] text-[#7C7972] sm:table-cell">{unit.key}</td>
                  <td className="px-2.5 py-2.5 text-[#3F3E39] sm:px-3">{renderWithTokenPills(unit.text)}</td>
                  <td className="px-2.5 py-2.5 font-medium text-[#141413] sm:px-3">
                    {editingKey === unit.key ? (
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={draftText}
                          onChange={(e) => setDraftText(e.target.value)}
                          className="min-w-0 flex-1 rounded-md border border-[#141413] bg-white px-2 py-1 text-xs focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            if (onEditTranslation) onEditTranslation(activeLang, unit.key, draftText);
                            setEditingKey(null);
                          }}
                          className="rounded-md bg-[#141413] px-2 py-1 text-[10px] font-semibold text-white"
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingKey(null)}
                          className="rounded-md border border-[#DCD8CF] px-1.5 py-1 text-[10px] text-[#57554F]"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : res ? (
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <span>
                            {res.status === "flagged" ? (
                              <span className="italic text-rose-700">Omitted (flagged — fallback to English)</span>
                            ) : (
                              renderWithTokenPills(res.translation)
                            )}
                          </span>
                          {res.meaning?.reads_as && (
                            <div
                              className={`mt-0.5 text-[10.5px] ${
                                res.meaning.verdict === "different"
                                  ? "font-semibold text-rose-700"
                                  : "text-[#0F6E56]"
                              }`}
                            >
                              Reads as: “{res.meaning.reads_as}”
                            </div>
                          )}
                        </div>
                        {onEditTranslation && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingKey(unit.key);
                              setDraftText(res.status === "flagged" ? "" : res.translation);
                            }}
                            className="shrink-0 rounded border border-[#E6E3DC] px-1.5 py-0.5 text-[10px] font-medium text-[#7C7972] transition-colors hover:border-[#141413] hover:text-[#141413]"
                          >
                            Edit
                          </button>
                        )}
                      </div>
                    ) : (
                      <span className="text-[#A8A49B]">Pending...</span>
                    )}
                  </td>
                  <td className="px-3 py-2.5">
                    {res ? (
                      <span
                        title={tooltip}
                        className={`inline-block rounded-md border px-2 py-0.5 font-mono text-[10px] font-semibold ${
                          STATUS_STYLES[res.status] || STATUS_STYLES.cached
                        }`}
                      >
                        {unverifiedCache ? "cached (unverified)" : res.status}
                        {failedChecks.some((c) => c.name === "too_long") ? " (long)" : ""}
                      </span>
                    ) : (
                      <span className="text-[#A8A49B]">—</span>
                    )}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono text-[11px] text-[#57554F] tabular-nums">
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
