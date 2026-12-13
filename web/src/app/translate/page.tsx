"use client";

import { useEffect, useState } from "react";
import {
  ExtractResponse,
  INDIC_LANGUAGES,
  RepoCandidate,
  buildOutputsApi,
  extractFile,
  extractRepoFile,
  getTmStatsApi,
  saveTmFeedbackApi,
  scanCodeApi,
  scanRepo,
} from "@/lib/api";
import { LangProgress, applyInlineEdit, runTranslation } from "@/lib/runner";
import { BHASHAKIT_CI_WORKFLOW, downloadLanguagePackZip } from "@/lib/zip";
import { DiffPreview } from "@/components/DiffPreview";
import { ProgressPanel } from "@/components/ProgressPanel";
import { ReviewTable } from "@/components/ReviewTable";

type SourceTab = "repo" | "upload" | "paste" | "scan";

export default function TranslatePage() {
  const [tab, setTab] = useState<SourceTab>("repo");
  const [repoUrl, setRepoUrl] = useState("");
  const [candidates, setCandidates] = useState<RepoCandidate[]>([]);
  const [selectedCandidate, setSelectedCandidate] = useState<string>("");
  const [pasteFilename, setPasteFilename] = useState("en.json");
  const [pasteContent, setPasteContent] = useState("");
  const [jsxFilename, setJsxFilename] = useState("CheckoutCard.tsx");
  const [jsxContent, setJsxContent] = useState(
    `export function CheckoutCard({ count, amount }: { count: number; amount: string }) {\n  return (\n    <section>\n      <h2>Express UPI Checkout</h2>\n      <p>You have {count} items in your cart</p>\n      <input placeholder="Enter UPI ID (e.g. name@okaxis)" />\n      <button>Pay Now</button>\n    </section>\n  );\n}`,
  );
  const [extracted, setExtracted] = useState<ExtractResponse | null>(null);
  const [originalContent, setOriginalContent] = useState<string>("");

  const [selectedLangs, setSelectedLangs] = useState<string[]>(["hi"]);
  const [glossaryInput, setGlossaryInput] = useState("UPI, OTP");
  const [useConsensus, setUseConsensus] = useState(false);
  const [includeCi, setIncludeCi] = useState(true);
  const [builtPreview, setBuiltPreview] = useState<{ files: { path: string; content: string }[]; report_md: string } | null>(null);
  const [progress, setProgress] = useState<Record<string, LangProgress>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [tmTotal, setTmTotal] = useState<number | null>(null);

  useEffect(() => {
    getTmStatsApi()
      .then((s) => setTmTotal(s.total))
      .catch(() => {});
  }, []);

  const toggleLang = (code: string) => {
    setSelectedLangs((prev) => {
      if (prev.includes(code)) return prev.length > 1 ? prev.filter((c) => c !== code) : prev;
      if (prev.length >= 3) return prev;
      return [...prev, code];
    });
  };

  const handleScan = async () => {
    setBusy(true);
    setError("");
    setCandidates([]);
    setExtracted(null);
    try {
      const res = await scanRepo(repoUrl);
      setCandidates(res.candidates);
      if (res.candidates[0]) setSelectedCandidate(res.candidates[0].path);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Repo scan failed");
    } finally {
      setBusy(false);
    }
  };

  const handleExtractRepo = async () => {
    if (!selectedCandidate) return;
    setBusy(true);
    setError("");
    try {
      const res = await extractRepoFile(repoUrl, selectedCandidate);
      setExtracted(res);
      setOriginalContent("");
      setProgress({});
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not extract repo file");
    } finally {
      setBusy(false);
    }
  };

  const handleFileUpload = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    setError("");
    try {
      const text = await file.text();
      const res = await extractFile(file.name, text);
      setExtracted(res);
      setOriginalContent(text);
      setProgress({});
    } catch (err) {
      setError(err instanceof Error ? err.message : "Extraction failed");
    } finally {
      setBusy(false);
    }
  };

  const handleExtractPaste = async () => {
    setBusy(true);
    setError("");
    try {
      const res = await extractFile(pasteFilename, pasteContent);
      setExtracted(res);
      setOriginalContent(pasteContent);
      setProgress({});
    } catch (err) {
      setError(err instanceof Error ? err.message : "Extraction failed");
    } finally {
      setBusy(false);
    }
  };

  const handleScanJsx = async () => {
    if (!jsxContent.trim()) return;
    setBusy(true);
    setError("");
    try {
      const scan = await scanCodeApi(jsxFilename || "Component.tsx", jsxContent);
      if (scan.count === 0) {
        setError("No hardcoded English UI strings detected in this JSX/TSX snippet.");
        return;
      }
      const generatedJson = JSON.stringify(scan.suggested_en_json, null, 2) + "\n";
      const res = await extractFile("en.json", generatedJson);
      setExtracted(res);
      setOriginalContent(generatedJson);
      setProgress({});
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not scan JSX/TSX code");
    } finally {
      setBusy(false);
    }
  };

  const addGlossaryTerm = (term: string) => {
    const existing = glossaryInput
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (!existing.includes(term)) {
      setGlossaryInput([...existing, term].join(", "));
    }
  };

  const handleRun = async () => {
    if (!extracted || extracted.units.length === 0) return;
    setBusy(true);
    setError("");
    setBuiltPreview(null);
    const glossary = glossaryInput.split(",").map((s) => s.trim()).filter(Boolean);
    try {
      const doneState = await runTranslation(
        extracted.units,
        selectedLangs,
        glossary,
        "real",
        (lang, prog) => {
          setProgress((prev) => ({ ...prev, [lang]: prog }));
        },
        useConsensus,
      );
      await buildPreviewForState(doneState);
      getTmStatsApi()
        .then((s) => setTmTotal(s.total))
        .catch(() => {});
    } catch (err) {
      setError(err instanceof Error ? err.message : "Translation failed");
    } finally {
      setBusy(false);
    }
  };

  const allDone =
    Object.keys(progress).length > 0 &&
    Object.values(progress).every((p) => p.done === p.total && p.total > 0);

  const buildPreviewForState = async (stateMap: Record<string, LangProgress>) => {
    if (!extracted) return null;
    const translations: Record<string, Record<string, string>> = {};
    const stats: Record<string, unknown> = {};
    const flagged_keys: Record<string, string[]> = {};
    for (const [lang, prog] of Object.entries(stateMap)) {
      const tmap: Record<string, string> = {};
      const flaggedItems: { key: string; reason: string }[] = [];
      const fKeys: string[] = [];
      let ok = 0;
      let confSum = 0;
      let confCount = 0;
      for (const r of prog.results) {
        if (r.confidence !== undefined) {
          confSum += r.confidence;
          confCount += 1;
        }
        if (r.status === "flagged") {
          const reason = r.checks.filter((c) => !c.ok).map((c) => c.detail).join("; ");
          flaggedItems.push({ key: r.key, reason });
          fKeys.push(r.key);
          continue;
        }
        tmap[r.key] = r.translation;
        if (r.status === "ok") ok++;
      }
      translations[lang] = tmap;
      flagged_keys[lang] = fKeys;
      const avg_confidence = confCount > 0 ? Math.round(confSum / confCount) : undefined;
      stats[lang] = { total: prog.total, ok, fixed: prog.fixed, flagged: prog.flagged, cached: prog.cached, too_long: prog.tooLong, model: prog.model, avg_confidence, flagged_items: flaggedItems };
    }
    const sourceText = originalContent || JSON.stringify(Object.fromEntries(extracted.units.map((u) => [u.key, u.text])), null, 2);
    const built = await buildOutputsApi(extracted.format, extracted.file_path, sourceText, translations, stats, flagged_keys);
    setBuiltPreview(built);
    return built;
  };

  const handleDownload = async () => {
    const built = builtPreview || (await buildPreviewForState(progress));
    if (!built) return;
    await downloadLanguagePackZip(built.files, built.report_md, "bhashakit-repo-pack.zip", includeCi);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-slate-900">Translate Your App or Repo</h1>
        <p className="text-sm text-slate-600">
          Supports i18next / next-intl JSON, Flutter <code>.arb</code>, Android <code>res/values/strings.xml</code>, XLIFF <code>.xlf/.xliff</code>, and hardcoded JSX/TSX scanning (up to 500 strings, max 3 languages).
        </p>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-4 flex flex-wrap gap-2 border-b border-slate-200 pb-3">
          {(
            [
              ["repo", "GitHub repo"],
              ["upload", "Upload file"],
              ["paste", "Paste"],
              ["scan", "Scan JSX/TSX"],
            ] as [SourceTab, string][]
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setTab(id);
                setError("");
              }}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold ${
                tab === id ? "bg-indigo-700 text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {tab === "repo" && (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-2">
              <input
                type="url"
                value={repoUrl}
                onChange={(e) => setRepoUrl(e.target.value)}
                placeholder="https://github.com/owner/repo"
                className="min-w-0 flex-1 rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
              />
              <button
                type="button"
                onClick={handleScan}
                disabled={busy || !repoUrl.trim()}
                className="rounded-xl bg-indigo-700 px-5 py-2 text-sm font-semibold text-white hover:bg-indigo-800 disabled:opacity-50"
              >
                Scan
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
              <span>Try an example:</span>
              {[
                { label: "excalidraw/excalidraw", url: "https://github.com/excalidraw/excalidraw" },
                { label: "louislam/uptime-kuma", url: "https://github.com/louislam/uptime-kuma" },
              ].map((ex) => (
                <button
                  key={ex.url}
                  type="button"
                  onClick={() => setRepoUrl(ex.url)}
                  className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[11px] text-indigo-700 hover:bg-indigo-50"
                >
                  {ex.label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => {
                  setTab("paste");
                  setPasteFilename("res/values/strings.xml");
                  setPasteContent(
                    `<resources>\n  <string name="app_name">Cartly</string>\n  <string name="pay_upi">Pay via UPI (GPay, PhonePe)</string>\n  <string name="greeting">Welcome back, %1$s!</string>\n</resources>`,
                  );
                  setError("");
                }}
                className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
              >
                Sample Android strings.xml
              </button>
              <span className="text-slate-400">· Public GitHub repos with JSON, strings.xml, or .xlf/.xliff</span>
            </div>

            {candidates.length > 0 && (
              <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
                <div className="text-xs font-semibold text-slate-700">Found locale files:</div>
                {candidates.map((c) => (
                  <label key={c.path} className="flex cursor-pointer items-center gap-2 text-xs text-slate-800">
                    <input
                      type="radio"
                      name="candidate"
                      checked={selectedCandidate === c.path}
                      onChange={() => setSelectedCandidate(c.path)}
                    />
                    <span className="font-mono">{c.path}</span>
                    <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[10px]">{c.format}</span>
                  </label>
                ))}
                <button
                  type="button"
                  onClick={handleExtractRepo}
                  disabled={busy}
                  className="mt-2 rounded-lg bg-slate-900 px-4 py-1.5 text-xs font-semibold text-white"
                >
                  Extract selected file
                </button>
              </div>
            )}
          </div>
        )}

        {tab === "upload" && (
          <div className="space-y-2">
            <input
              type="file"
              accept=".json,.arb,.xml,.xlf,.xliff"
              onChange={(e) => handleFileUpload(e.target.files?.[0])}
              className="block w-full text-sm text-slate-600 file:mr-4 file:rounded-xl file:border-0 file:bg-indigo-50 file:px-4 file:py-2 file:text-xs file:font-semibold file:text-indigo-700 hover:file:bg-indigo-100"
            />
          </div>
        )}

        {tab === "paste" && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
              <span>Quick load sample:</span>
              <button
                type="button"
                onClick={() => {
                  setPasteFilename("locales/en.json");
                  setPasteContent(
                    JSON.stringify(
                      {
                        checkout: {
                          title: "Express UPI Checkout",
                          pay_button: "Pay ₹{{amount}} via UPI",
                          items: "{count, plural, =0{Cart is empty} one{1 item} other{{count} items}}",
                        },
                      },
                      null,
                      2,
                    ),
                  );
                }}
                className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 font-medium text-indigo-700 hover:bg-indigo-50"
              >
                React i18next JSON
              </button>
              <button
                type="button"
                onClick={() => {
                  setPasteFilename("lib/l10n/app_en.arb");
                  setPasteContent(
                    JSON.stringify(
                      {
                        "@@locale": "en",
                        payNow: "Pay {amount} via UPI",
                        "@payNow": { description: "Primary UPI checkout button" },
                        otpHint: "Enter the 6-digit OTP sent to {phone}",
                        "@otpHint": { description: "OTP verification input hint" },
                      },
                      null,
                      2,
                    ),
                  );
                }}
                className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 font-medium text-indigo-700 hover:bg-indigo-50"
              >
                Flutter .arb
              </button>
              <button
                type="button"
                onClick={() => {
                  setPasteFilename("res/values/strings.xml");
                  setPasteContent(
                    `<resources>\n  <string name="app_name">Cartly</string>\n  <string name="pay_upi">Pay via UPI (GPay, PhonePe)</string>\n  <string name="greeting">Welcome back, %1$s!</string>\n</resources>`,
                  );
                }}
                className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 font-medium text-indigo-700 hover:bg-indigo-50"
              >
                Android XML
              </button>
              <button
                type="button"
                onClick={() => {
                  setPasteFilename("messages.xliff");
                  setPasteContent(
                    `<?xml version="1.0" encoding="UTF-8"?>\n<xliff version="1.2">\n  <file source-language="en" datatype="plaintext" original="messages">\n    <body>\n      <trans-unit id="pay_btn"><source>Pay via UPI</source></trans-unit>\n      <trans-unit id="order_ok"><source>Order confirmed for {{name}}</source></trans-unit>\n    </body>\n  </file>\n</xliff>`,
                  );
                }}
                className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 font-medium text-indigo-700 hover:bg-indigo-50"
              >
                XLIFF 1.2
              </button>
            </div>
            <input
              type="text"
              value={pasteFilename}
              onChange={(e) => setPasteFilename(e.target.value)}
              placeholder="en.json, app_en.arb, strings.xml, or messages.xliff"
              className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-mono"
            />
            <textarea
              rows={6}
              value={pasteContent}
              onChange={(e) => setPasteContent(e.target.value)}
              placeholder='{"welcome": "Welcome to our app"}'
              className="w-full rounded-xl border border-slate-300 p-3 font-mono text-xs"
            />
            <button
              type="button"
              onClick={handleExtractPaste}
              disabled={busy || !pasteContent.trim()}
              className="rounded-xl bg-indigo-700 px-4 py-2 text-xs font-semibold text-white"
            >
              Extract strings
            </button>
          </div>
        )}

        {tab === "scan" && (
          <div className="space-y-3">
            <input
              type="text"
              value={jsxFilename}
              onChange={(e) => setJsxFilename(e.target.value)}
              placeholder="CheckoutCard.tsx"
              className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-mono"
            />
            <textarea
              rows={7}
              value={jsxContent}
              onChange={(e) => setJsxContent(e.target.value)}
              placeholder="Paste React/Next.js JSX or TSX component..."
              className="w-full rounded-xl border border-slate-300 p-3 font-mono text-xs"
            />
            <button
              type="button"
              onClick={handleScanJsx}
              disabled={busy || !jsxContent.trim()}
              className="rounded-xl bg-indigo-700 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-800 disabled:opacity-50"
            >
              Scan JSX &amp; extract keys
            </button>
          </div>
        )}

        {error && (
          <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
            {error}
          </div>
        )}
      </div>

      {extracted && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <div>
              Extracted <strong>{extracted.count}</strong> strings from{" "}
              <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs">{extracted.file_path}</code>{" "}
              <span className="rounded bg-indigo-50 px-2 py-0.5 text-xs font-semibold text-indigo-700">
                {extracted.format}
              </span>
            </div>
          </div>

          {extracted.warnings && extracted.warnings.length > 0 && (
            <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
              {extracted.warnings.join(" ")}
            </div>
          )}

          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <div>
              <div className="mb-2 text-xs font-semibold text-slate-700">Target languages (max 3)</div>
              <div className="flex flex-wrap gap-1.5">
                {INDIC_LANGUAGES.map((l) => (
                  <button
                    key={l.code}
                    type="button"
                    onClick={() => toggleLang(l.code)}
                    className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium ${
                      selectedLangs.includes(l.code)
                        ? "border-indigo-700 bg-indigo-50 text-indigo-800"
                        : "border-slate-200 text-slate-700"
                    }`}
                  >
                    {l.name} ({l.native})
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="mb-2 text-xs font-semibold text-slate-700">Protected glossary terms (comma-separated)</div>
              <input
                type="text"
                value={glossaryInput}
                onChange={(e) => setGlossaryInput(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-xs"
              />
              {extracted.audit && extracted.audit.suggested_glossary.length > 0 && (
                <div className="mt-2 flex flex-wrap items-center gap-1">
                  <span className="text-[11px] text-slate-500">Auto-detected:</span>
                  {extracted.audit.suggested_glossary.slice(0, 6).map((term) => (
                    <button
                      key={term}
                      type="button"
                      onClick={() => addGlossaryTerm(term)}
                      className="rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700 hover:bg-indigo-100"
                    >
                      + {term}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {extracted.audit && (
            <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-900">Pre-flight i18n Audit</span>
                <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 font-semibold text-emerald-800">
                  Source Health: {extracted.audit.score}/100
                </span>
              </div>
              {extracted.audit.issues.length === 0 ? (
                <p className="mt-1 text-slate-600">Clean source strings—no mixed placeholders or formatting issues found.</p>
              ) : (
                <ul className="mt-1.5 space-y-1 text-slate-700">
                  {extracted.audit.issues.map((iss, i) => (
                    <li key={i}>• {iss.message}</li>
                  ))}
                </ul>
              )}
            </div>
          )}

          <div className="mt-4 flex flex-wrap items-center gap-3">
            <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50/70 px-3 py-1.5 text-xs font-medium text-indigo-900">
              <input
                type="checkbox"
                checked={useConsensus}
                onChange={(e) => setUseConsensus(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-indigo-300 text-indigo-700"
              />
              <span>5-Model chrF MBR Consensus (72.68 chrF)</span>
            </label>
            {tmTotal !== null && (
              <span className="rounded-full border border-slate-200 bg-slate-100 px-2.5 py-1 text-[11px] font-medium text-slate-700">
                TM Cache: {tmTotal} strings
              </span>
            )}
            <button
              type="button"
              onClick={handleRun}
              disabled={busy}
              className="rounded-xl bg-indigo-700 px-5 py-2 text-sm font-semibold text-white hover:bg-indigo-800 disabled:opacity-50"
            >
              {busy ? "Translating..." : "Run translation"}
            </button>
            {allDone && (
              <>
                <button
                  type="button"
                  onClick={handleDownload}
                  className="rounded-xl bg-amber-500 px-5 py-2 text-sm font-semibold text-white hover:bg-amber-600"
                >
                  Download language pack
                </button>
                <label className="flex cursor-pointer items-center gap-1.5 text-xs text-slate-600">
                  <input
                    type="checkbox"
                    checked={includeCi}
                    onChange={(e) => setIncludeCi(e.target.checked)}
                    className="rounded border-slate-300 text-indigo-700"
                  />
                  Include GitHub CI check workflow
                </label>
              </>
            )}
          </div>
        </div>
      )}

      <ProgressPanel progress={progress} />
      {builtPreview && (
        <DiffPreview
          files={
            includeCi
              ? [...builtPreview.files, { path: ".github/workflows/bhashakit-check.yml", content: BHASHAKIT_CI_WORKFLOW }]
              : builtPreview.files
          }
          reportMd={builtPreview.report_md}
        />
      )}
      {extracted && (
        <ReviewTable
          units={extracted.units}
          progress={progress}
          onEditTranslation={async (lang, key, nextText) => {
            const next = applyInlineEdit(progress, lang, key, nextText);
            setProgress(next);
            await buildPreviewForState(next);
            const unit = extracted.units.find((u) => u.key === key);
            if (unit) {
              const glossary = glossaryInput.split(",").map((s) => s.trim()).filter(Boolean);
              saveTmFeedbackApi(lang, unit.text, nextText, unit.context, glossary)
                .then((res) => setTmTotal(res.tm_stats.total))
                .catch(() => {});
            }
          }}
        />
      )}
    </div>
  );
}
