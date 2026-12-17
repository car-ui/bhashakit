"use client";

import { useState } from "react";
import { CheckPRResponse, GREEN_PR_URL, RED_PR_URL, checkPrApi } from "@/lib/api";

export function PRAuditPanel() {
  const [prUrl, setPrUrl] = useState<string>(RED_PR_URL);
  const [glossary, setGlossary] = useState<string>("UPI, OTP");
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string>("");
  const [report, setReport] = useState<CheckPRResponse | null>(null);
  const [copiedKey, setCopiedKey] = useState<string>("");

  const runAudit = async (urlOverride?: string) => {
    const target = (urlOverride || prUrl).trim();
    if (!target) return;
    if (urlOverride) setPrUrl(urlOverride);
    setLoading(true);
    setError("");
    setReport(null);
    try {
      const gList = glossary
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      const res = await checkPrApi(target, gList, true);
      setReport(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not audit pull request");
    } finally {
      setLoading(false);
    }
  };

  const copySuggestion = (key: string, fix: string) => {
    const snippet = `\`\`\`suggestion\n  "${key}": "${fix.replace(/"/g, '\\"')}",\n\`\`\``;
    navigator.clipboard?.writeText(snippet).catch(() => {});
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey(""), 2000);
  };

  const downloadText = (filename: string, content: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-[#E6E3DC] bg-white p-5 shadow-[0_1px_2px_rgba(20,20,19,0.03)]">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#C84B1F]">
              Live Pull Request Gate · Any Public GitHub PR
            </div>
            <h2 className="mt-1 text-base font-bold text-[#141413]">
              Audit Changed Indian-Language Strings in a Real Pull Request
            </h2>
            <p className="mt-0.5 text-xs text-[#57554F]">
              Paste any public GitHub PR URL. BhashaKit fetches the changed locale files, checks meaning, digits, and placeholders, and generates a re-verified replacement suggestion for every blocked line.
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => runAudit(RED_PR_URL)}
              disabled={loading}
              className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-900 hover:bg-rose-100 disabled:opacity-50"
            >
              Inspect Red PR #6
            </button>
            <button
              type="button"
              onClick={() => runAudit(GREEN_PR_URL)}
              disabled={loading}
              className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-[#0F6E56] hover:bg-emerald-100 disabled:opacity-50"
            >
              Inspect Green PR #7
            </button>
          </div>
        </div>

        <div className="mt-4 grid gap-2.5 sm:grid-cols-12">
          <input
            type="url"
            value={prUrl}
            onChange={(e) => setPrUrl(e.target.value)}
            placeholder="https://github.com/owner/repo/pull/6"
            className="rounded-xl border border-[#DCD8CF] bg-[#FAFAF8] px-3.5 py-2 font-mono text-xs text-[#141413] focus:border-[#141413] focus:bg-white focus:outline-none sm:col-span-7"
          />
          <input
            type="text"
            value={glossary}
            onChange={(e) => setGlossary(e.target.value)}
            placeholder="Glossary (e.g. UPI, OTP)"
            className="rounded-xl border border-[#DCD8CF] bg-[#FAFAF8] px-3 py-2 font-mono text-xs text-[#141413] focus:border-[#141413] focus:bg-white focus:outline-none sm:col-span-3"
          />
          <button
            type="button"
            onClick={() => runAudit()}
            disabled={loading || !prUrl.trim()}
            className="rounded-xl bg-[#141413] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#2B2B28] disabled:opacity-50 sm:col-span-2"
          >
            {loading ? "Auditing PR..." : "Audit PR"}
          </button>
        </div>

        {error && (
          <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
            {error}
          </div>
        )}
      </div>

      {report && (
        <div className="space-y-4">
          {/* PR Gate Verdict Banner */}
          <div
            className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 p-4 ${
              report.verdict === "blocked"
                ? "border-rose-300 bg-rose-50/80 text-rose-950"
                : report.verdict === "warn"
                  ? "border-amber-300 bg-amber-50/80 text-amber-950"
                  : "border-emerald-300 bg-emerald-50/80 text-emerald-950"
            }`}
          >
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`rounded-full px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-white ${
                    report.verdict === "blocked"
                      ? "bg-rose-700"
                      : report.verdict === "warn"
                        ? "bg-amber-600"
                        : "bg-[#0F6E56]"
                  }`}
                >
                  PR {report.verdict.toUpperCase()}
                </span>
                <a
                  href={report.pr_url}
                  target="_blank"
                  rel="noreferrer"
                  className="font-mono text-xs font-bold underline"
                >
                  {report.repo}#{report.pr_number}
                </a>
              </div>
              <div className="mt-1 text-sm font-bold">{report.pr_title}</div>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="flex flex-wrap gap-3 font-mono text-xs tabular-nums">
                <span>Checked: <strong>{report.summary.strings_checked}</strong></span>
                <span className="text-rose-700">Blocked: <strong>{report.summary.blocked}</strong></span>
                <span className="text-[#0F6E56]">Passed: <strong>{report.summary.passed}</strong></span>
              </div>
              {report.sarif_json && (
                <button
                  type="button"
                  onClick={() =>
                    downloadText(
                      `bhashakit-pr-${report.pr_number}.sarif`,
                      JSON.stringify(report.sarif_json, null, 2) + "\n",
                      "application/sarif+json;charset=utf-8",
                    )
                  }
                  className="rounded-lg border border-[#141413]/20 bg-white px-2.5 py-1 font-mono text-[10px] font-semibold text-[#141413] hover:bg-[#F5F4F0]"
                >
                  SARIF 2.1.0
                </button>
              )}
              {report.markdown_report && (
                <button
                  type="button"
                  onClick={() =>
                    downloadText(
                      `bhashakit-pr-${report.pr_number}-audit.md`,
                      report.markdown_report!,
                      "text/markdown;charset=utf-8",
                    )
                  }
                  className="rounded-lg border border-[#141413]/20 bg-white px-2.5 py-1 font-mono text-[10px] font-semibold text-[#141413] hover:bg-[#F5F4F0]"
                >
                  Markdown (.md)
                </button>
              )}
            </div>
          </div>

          {((report.summary.unchecked_strings ?? 0) > 0 || (report.summary.skipped_files?.length ?? 0) > 0) && (
            <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-2.5 text-xs text-amber-950">
              <strong className="font-mono text-[10px] uppercase tracking-wider text-amber-800">Coverage note: </strong>
              {(report.summary.unchecked_strings ?? 0) > 0 && (
                <span>{report.summary.unchecked_strings} additional string(s) exceeded the 30-string PR cap and were not checked. </span>
              )}
              {(report.summary.skipped_files?.length ?? 0) > 0 && (
                <span>
                  Skipped {report.summary.skipped_files!.length} file(s):{" "}
                  {report.summary.skipped_files!.map((sf) => `${sf.file} (${sf.reason})`).join(", ")}.
                </span>
              )}
            </div>
          )}

          {/* Line-by-line Findings */}
          <div className="space-y-2.5">
            {report.findings.map((f) => (
              <div
                key={`${f.file}:${f.key}`}
                className={`rounded-2xl border p-4 text-xs ${
                  f.status === "blocked"
                    ? "border-rose-300 bg-white shadow-[0_2px_8px_rgba(190,18,60,0.06)]"
                    : "border-[#E6E3DC] bg-white"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${
                        f.status === "blocked"
                          ? "bg-rose-700 text-white"
                          : f.status === "warn"
                            ? "bg-amber-600 text-white"
                            : "bg-emerald-50 text-[#0F6E56]"
                      }`}
                    >
                      {f.status}
                    </span>
                    <span className="font-mono text-[11px] font-semibold text-[#141413]">
                      {f.file}:{f.line}
                    </span>
                    <span className="rounded bg-[#F2F0EA] px-1.5 py-0.5 font-mono text-[10px] text-[#57554F]">
                      {f.key} ({f.lang})
                    </span>
                  </div>
                  <span className="font-mono text-[11px] text-[#7C7972] tabular-nums">Score: {f.confidence}/100</span>
                </div>

                <div className="mt-2.5 grid gap-2 sm:grid-cols-2">
                  <div className="rounded-xl bg-[#FAF9F6] p-2.5">
                    <div className="font-mono text-[10px] uppercase text-[#7C7972]">English source</div>
                    <div className="mt-0.5 font-medium text-[#141413]">{f.english}</div>
                  </div>
                  <div className="rounded-xl bg-[#FAF9F6] p-2.5">
                    <div className="font-mono text-[10px] uppercase text-[#7C7972]">PR translation</div>
                    <div className="mt-0.5 font-semibold text-[#141413]" lang={f.lang}>{f.translation}</div>
                  </div>
                </div>

                {f.meaning?.reads_as && (
                  <div
                    className={`mt-2.5 rounded-xl px-3 py-2 ${
                      f.status === "blocked" ? "bg-rose-50 text-rose-950" : "bg-emerald-50/70 text-emerald-950"
                    }`}
                  >
                    <span className="font-mono text-[10px] font-bold uppercase tracking-wider">Your user reads: </span>
                    <strong className="text-[13px]">“{f.meaning.reads_as}”</strong>
                    {f.meaning.reason && <span className="ml-2 text-[11px] opacity-85">— {f.meaning.reason}</span>}
                  </div>
                )}

                {f.suggested_fix && (
                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/60 px-3 py-2">
                    <div>
                      <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#0F6E56]">
                        {f.suggested_fix_verified ? "Re-verified replacement fix:" : "Suggested replacement:"}
                      </span>{" "}
                      <span className="font-semibold text-[#141413]" lang={f.lang}>{f.suggested_fix}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => copySuggestion(f.key, f.suggested_fix!)}
                      className="rounded-lg border border-emerald-300 bg-white px-2.5 py-1 font-mono text-[10px] font-semibold text-[#0F6E56] hover:bg-emerald-100"
                    >
                      {copiedKey === f.key ? "Copied!" : "Copy GitHub suggestion"}
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
