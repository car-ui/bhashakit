"use client";

import { useState } from "react";
import { CheckPairResponse, INDIC_LANGUAGES, checkPairApi } from "@/lib/api";

const SAMPLE_HI_EN = JSON.stringify(
  {
    payment_failed: "Payment failed. Do not pay again.",
    pay_upi: "Pay ₹500 via UPI",
    transfer_limit: "Daily transfer limit is ₹500.",
    otp_expiry: "OTP expires in 10 minutes.",
    refund_done: "Refund of ₹250 processed.",
  },
  null,
  2,
);

const SAMPLE_HI_TGT = JSON.stringify(
  {
    payment_failed: "भुगतान सफल रहा। कृपया दोबारा भुगतान करें।",
    pay_upi: "UPI से ₹५०० का भुगतान करें",
    transfer_limit: "दैनिक ट्रांसफर सीमा ₹5000 है।",
    otp_expiry: "OTP 10 मिनट में समाप्त हो जाएगा।",
  },
  null,
  2,
);

const SAMPLE_TE_EN = `<?xml version="1.0" encoding="utf-8"?>
<resources>
  <string name="otp_expiry">OTP expires in 10 minutes.</string>
  <string name="pay_upi">Pay ₹500 via UPI</string>
  <string name="order_confirmed">Order confirmed for %1$s.</string>
</resources>`;

const SAMPLE_TE_TGT = `<?xml version="1.0" encoding="utf-8"?>
<resources>
  <string name="otp_expiry">OTP 10 గంటల్లో గడువు ముగుస్తుంది.</string>
  <string name="pay_upi">UPI ద్వారా ₹5000 చెల్లించండి</string>
  <string name="order_confirmed">%1$s కోసం ఆర్డర్ నిర్ధారించబడింది.</string>
</resources>`;

function detectLangFromFilename(name: string): string | null {
  const m = name.match(/(?:^|[/_.-])(hi|bn|mr|te|ta|kn)(?:\.(?:json|arb|xlf|xliff)|\/strings\.xml|$)/i);
  return m ? m[1].toLowerCase() : null;
}

function downloadBlob(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function PairAuditPanel() {
  const [sourceFilename, setSourceFilename] = useState("en.json");
  const [sourceContent, setSourceContent] = useState(SAMPLE_HI_EN);
  const [targetFilename, setTargetFilename] = useState("hi.json");
  const [targetContent, setTargetContent] = useState(SAMPLE_HI_TGT);
  const [lang, setLang] = useState("hi");
  const [glossary, setGlossary] = useState("UPI, OTP");
  const [checkMeaning, setCheckMeaning] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [report, setReport] = useState<CheckPairResponse | null>(null);
  const [copiedId, setCopiedId] = useState("");

  const handleUpload = async (which: "source" | "target", file: File | undefined) => {
    if (!file) return;
    const text = await file.text();
    if (which === "source") {
      setSourceFilename(file.name);
      setSourceContent(text);
    } else {
      setTargetFilename(file.name);
      setTargetContent(text);
      const detected = detectLangFromFilename(file.name);
      if (detected) setLang(detected);
    }
    setError("");
  };

  const loadSample = (kind: "hi-json" | "te-xml") => {
    setError("");
    setReport(null);
    if (kind === "hi-json") {
      setSourceFilename("en.json");
      setSourceContent(SAMPLE_HI_EN);
      setTargetFilename("hi.json");
      setTargetContent(SAMPLE_HI_TGT);
      setLang("hi");
    } else {
      setSourceFilename("values/strings.xml");
      setSourceContent(SAMPLE_TE_EN);
      setTargetFilename("values-te/strings.xml");
      setTargetContent(SAMPLE_TE_TGT);
      setLang("te");
    }
  };

  const runAudit = async () => {
    if (!sourceContent.trim() || !targetContent.trim()) return;
    setLoading(true);
    setError("");
    setReport(null);
    try {
      const gList = glossary
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      const res = await checkPairApi({
        source_filename: sourceFilename.trim() || "en.json",
        source_content: sourceContent,
        target_filename: targetFilename.trim() || `${lang}.json`,
        target_content: targetContent,
        lang,
        glossary: gList,
        suggest_fixes: true,
        check_meaning: checkMeaning,
      });
      setReport(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not audit locale pair");
    } finally {
      setLoading(false);
    }
  };

  const copyText = (id: string, value: string) => {
    navigator.clipboard?.writeText(value).catch(() => {});
    setCopiedId(id);
    window.setTimeout(() => setCopiedId(""), 2000);
  };

  const orderedFindings = report
    ? [...report.findings].sort((a, b) => {
        const rank: Record<string, number> = { blocked: 0, missing: 1, warn: 2, passed: 3 };
        return (rank[a.status] ?? 9) - (rank[b.status] ?? 9);
      })
    : [];

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-[#E6E3DC] bg-white p-5 shadow-[0_1px_2px_rgba(20,20,19,0.03)]">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#C84B1F]">
              Upload-a-Pair Localization Audit · SARIF 2.1.0 &amp; Markdown
            </div>
            <h2 className="mt-1 text-base font-bold text-[#141413]">
              Audit Existing English + Indic Locale Files &amp; Export CI Reports
            </h2>
            <p className="mt-0.5 text-xs text-[#57554F]">
              Upload or paste any English source and Indian-language file (JSON, Flutter <code className="rounded bg-[#F2F0EA] px-1">.arb</code>, Android <code className="rounded bg-[#F2F0EA] px-1">strings.xml</code>, or XLIFF). Checks every key for reversed meaning, swapped digits/time units, missing keys, and generates re-verified fixes + SARIF 2.1.0 &amp; Markdown reports.
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => loadSample("hi-json")}
              className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-900 hover:bg-rose-100"
            >
              Sample Hindi Payment JSON
            </button>
            <button
              type="button"
              onClick={() => loadSample("te-xml")}
              className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-900 hover:bg-amber-100"
            >
              Sample Telugu Android XML
            </button>
          </div>
        </div>

        {/* Two-file input grid */}
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <div className="min-w-0 space-y-2 rounded-xl border border-[#E6E3DC] bg-[#FAF9F6] p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#57554F]">
                1. English Source File
              </label>
              <label className="cursor-pointer rounded-md border border-[#DCD8CF] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#141413] hover:bg-[#F2F0EA]">
                Upload file
                <input
                  type="file"
                  accept=".json,.arb,.xml,.xlf,.xliff"
                  className="sr-only"
                  onChange={(e) => handleUpload("source", e.target.files?.[0])}
                />
              </label>
            </div>
            <input
              type="text"
              value={sourceFilename}
              onChange={(e) => setSourceFilename(e.target.value)}
              placeholder="en.json or values/strings.xml"
              className="w-full rounded-lg border border-[#DCD8CF] bg-white px-2.5 py-1.5 font-mono text-xs text-[#141413] focus:border-[#141413] focus:outline-none"
            />
            <textarea
              value={sourceContent}
              onChange={(e) => setSourceContent(e.target.value)}
              rows={7}
              spellCheck={false}
              className="w-full rounded-lg border border-[#DCD8CF] bg-white p-2.5 font-mono text-[11px] text-[#141413] focus:border-[#141413] focus:outline-none"
            />
          </div>

          <div className="min-w-0 space-y-2 rounded-xl border border-[#E6E3DC] bg-[#FAF9F6] p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#57554F]">
                2. Target Indic File
              </label>
              <label className="cursor-pointer rounded-md border border-[#DCD8CF] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#141413] hover:bg-[#F2F0EA]">
                Upload file
                <input
                  type="file"
                  accept=".json,.arb,.xml,.xlf,.xliff"
                  className="sr-only"
                  onChange={(e) => handleUpload("target", e.target.files?.[0])}
                />
              </label>
            </div>
            <input
              type="text"
              value={targetFilename}
              onChange={(e) => {
                setTargetFilename(e.target.value);
                const detected = detectLangFromFilename(e.target.value);
                if (detected) setLang(detected);
              }}
              placeholder="hi.json or values-te/strings.xml"
              className="w-full rounded-lg border border-[#DCD8CF] bg-white px-2.5 py-1.5 font-mono text-xs text-[#141413] focus:border-[#141413] focus:outline-none"
            />
            <textarea
              value={targetContent}
              onChange={(e) => setTargetContent(e.target.value)}
              rows={7}
              spellCheck={false}
              lang={lang}
              className="w-full rounded-lg border border-[#DCD8CF] bg-white p-2.5 font-mono text-[11px] text-[#141413] focus:border-[#141413] focus:outline-none"
            />
          </div>
        </div>

        {/* Controls bar */}
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <label htmlFor="pair-lang" className="font-mono text-[11px] font-semibold text-[#57554F]">
              Language:
            </label>
            <select
              id="pair-lang"
              value={lang}
              onChange={(e) => setLang(e.target.value)}
              className="rounded-xl border border-[#DCD8CF] bg-[#FAFAF8] px-3 py-2 text-xs font-semibold text-[#141413] focus:border-[#141413] focus:outline-none"
            >
              {INDIC_LANGUAGES.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.name} ({l.native}) — {l.code}
                </option>
              ))}
            </select>
          </div>

          <input
            type="text"
            value={glossary}
            onChange={(e) => setGlossary(e.target.value)}
            placeholder="Glossary (e.g. UPI, OTP)"
            className="min-w-[160px] flex-1 rounded-xl border border-[#DCD8CF] bg-[#FAFAF8] px-3 py-2 font-mono text-xs text-[#141413] focus:border-[#141413] focus:bg-white focus:outline-none"
          />

          <label className="flex cursor-pointer items-center gap-1.5 text-xs text-[#57554F]">
            <input
              type="checkbox"
              checked={checkMeaning}
              onChange={(e) => setCheckMeaning(e.target.checked)}
              className="h-3.5 w-3.5 accent-[#141413]"
            />
            Cross-family meaning check
          </label>

          <button
            type="button"
            onClick={runAudit}
            disabled={loading || !sourceContent.trim() || !targetContent.trim()}
            className="rounded-xl bg-[#141413] px-5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#2B2B28] disabled:opacity-50"
          >
            {loading ? "Auditing pair..." : "Audit Locale Pair"}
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
          {/* Verdict + Export Strip */}
          <div
            className={`space-y-3 rounded-2xl border-2 p-4 ${
              report.verdict === "blocked"
                ? "border-rose-300 bg-rose-50/80 text-rose-950"
                : report.verdict === "warn"
                  ? "border-amber-300 bg-amber-50/80 text-amber-950"
                  : "border-emerald-300 bg-emerald-50/80 text-emerald-950"
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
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
                    AUDIT {report.verdict.toUpperCase()}
                  </span>
                  <span className="font-mono text-xs font-semibold">
                    {report.source_file} → {report.target_file}
                  </span>
                  <span className="rounded bg-white/70 px-1.5 py-0.5 font-mono text-[10px] uppercase">
                    {report.format} · {report.lang}
                  </span>
                </div>
                {report.summary.truncated && (
                  <p className="mt-1 text-[11px] opacity-80">
                    Audited first {report.summary.strings_checked} of {report.summary.total_source_strings} source strings.
                  </p>
                )}
              </div>

              <div className="flex flex-wrap gap-3 font-mono text-xs tabular-nums">
                <span>Checked: <strong>{report.summary.strings_checked}</strong></span>
                <span className="text-rose-700">Blocked: <strong>{report.summary.blocked}</strong></span>
                {report.summary.missing > 0 && (
                  <span className="text-rose-700">Missing: <strong>{report.summary.missing}</strong></span>
                )}
                <span className="text-[#0F6E56]">Passed: <strong>{report.summary.passed}</strong></span>
              </div>
            </div>

            {/* Export buttons */}
            <div className="flex flex-wrap items-center gap-2 border-t border-black/10 pt-3">
              <button
                type="button"
                onClick={() =>
                  downloadBlob(
                    `bhashakit-audit-${report.lang}.sarif`,
                    JSON.stringify(report.sarif_json, null, 2) + "\n",
                    "application/sarif+json;charset=utf-8",
                  )
                }
                className="rounded-lg bg-[#141413] px-3 py-1.5 font-mono text-[11px] font-semibold text-white hover:bg-[#2B2B28]"
              >
                Download SARIF 2.1.0 (.sarif)
              </button>
              <button
                type="button"
                onClick={() =>
                  downloadBlob(
                    `bhashakit-audit-${report.lang}.md`,
                    report.markdown_report,
                    "text/markdown;charset=utf-8",
                  )
                }
                className="rounded-lg border border-[#141413]/25 bg-white px-3 py-1.5 font-mono text-[11px] font-semibold text-[#141413] hover:bg-[#F5F4F0]"
              >
                Download Markdown (.md)
              </button>
              <button
                type="button"
                onClick={() => copyText("md-report", report.markdown_report)}
                className="rounded-lg border border-[#141413]/25 bg-white px-3 py-1.5 font-mono text-[11px] font-semibold text-[#141413] hover:bg-[#F5F4F0]"
              >
                {copiedId === "md-report" ? "Copied Markdown!" : "Copy Markdown"}
              </button>
              {report.fixed_target_content && (
                <button
                  type="button"
                  onClick={() => {
                    const base = report.target_file.split("/").pop() || `${report.lang}.json`;
                    downloadBlob(base, report.fixed_target_content!, "text/plain;charset=utf-8");
                  }}
                  className="rounded-lg border border-emerald-400 bg-[#0F6E56] px-3 py-1.5 font-mono text-[11px] font-semibold text-white hover:bg-[#0B5945]"
                >
                  Download Fixed {report.target_file.split("/").pop()} ({report.summary.fixes_verified} verified)
                </button>
              )}
            </div>
          </div>

          {/* Findings List */}
          <div className="space-y-2.5">
            {orderedFindings.map((f) => (
              <div
                key={`${f.file}:${f.key}`}
                className={`rounded-2xl border p-4 text-xs ${
                  f.status === "blocked" || f.status === "missing"
                    ? "border-rose-300 bg-white shadow-[0_2px_8px_rgba(190,18,60,0.06)]"
                    : "border-[#E6E3DC] bg-white"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${
                        f.status === "blocked" || f.status === "missing"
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
                    <div className="font-mono text-[10px] uppercase text-[#7C7972]">Target translation</div>
                    <div className="mt-0.5 font-semibold text-[#141413]" lang={f.lang}>
                      {f.translation || <span className="italic text-rose-700">Missing from target file</span>}
                    </div>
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

                {f.status !== "passed" && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {f.checks
                      .filter((c) => !c.ok)
                      .map((c, idx) => (
                        <span
                          key={`${c.name}-${idx}`}
                          className={`rounded-md px-2 py-0.5 text-[11px] ${
                            c.severity === "block"
                              ? "bg-rose-50 font-medium text-rose-900"
                              : "bg-amber-50 text-amber-900"
                          }`}
                        >
                          {c.detail}
                        </span>
                      ))}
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
                      onClick={() => copyText(f.key, f.suggested_fix!)}
                      className="rounded-lg border border-emerald-300 bg-white px-2.5 py-1 font-mono text-[10px] font-semibold text-[#0F6E56] hover:bg-emerald-100"
                    >
                      {copiedId === f.key ? "Copied!" : "Copy fix"}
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
