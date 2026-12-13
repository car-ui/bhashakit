"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  INDIC_LANGUAGES,
  UnitIO,
  buildOutputsApi,
  extractFile,
  openSamplePrApi,
} from "@/lib/api";
import { markGuideStep } from "@/lib/guide";
import { LangProgress, applyInlineEdit, runSamplePrecomputed, runTranslation } from "@/lib/runner";
import { downloadLanguagePackZip } from "@/lib/zip";
import { PhoneFrame } from "@/components/PhoneFrame";
import { ProgressPanel } from "@/components/ProgressPanel";
import { ReviewTable } from "@/components/ReviewTable";

function setNested(obj: Record<string, unknown>, path: (string | number)[], val: string) {
  let cur: Record<string, unknown> = obj;
  for (let i = 0; i < path.length - 1; i++) {
    const seg = String(path[i]);
    if (!cur[seg] || typeof cur[seg] !== "object") cur[seg] = {};
    cur = cur[seg] as Record<string, unknown>;
  }
  cur[String(path[path.length - 1])] = val;
}

export default function DemoPage() {
  const [selectedLangs, setSelectedLangs] = useState<string[]>(["hi", "ta"]);
  const [enRaw, setEnRaw] = useState<string>("");
  const [enJson, setEnJson] = useState<Record<string, unknown> | null>(null);
  const [units, setUnits] = useState<UnitIO[]>([]);
  const [progress, setProgress] = useState<Record<string, LangProgress>>({});
  const [running, setRunning] = useState<boolean>(false);
  const [error, setError] = useState<string>("");
  const [prUrl, setPrUrl] = useState<string>("");
  const [prLoading, setPrLoading] = useState<boolean>(false);

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch("/sample/en.json");
        const raw = await res.text();
        setEnRaw(raw);
        setEnJson(JSON.parse(raw));
        const ex = await extractFile("en.json", raw);
        setUnits(ex.units);
      } catch {
        const res = await fetch("/sample/en.json").catch(() => null);
        if (res && res.ok) {
          const raw = await res.text();
          setEnRaw(raw);
          const parsed = JSON.parse(raw);
          setEnJson(parsed);
          const flatUnits: UnitIO[] = [];
          const walk = (node: unknown, path: string[]) => {
            if (typeof node === "string") {
              flatUnits.push({ key: path.join("."), text: node, context: "text", max_len: null, path, icu: null });
            } else if (node && typeof node === "object") {
              for (const [k, v] of Object.entries(node)) walk(v, [...path, k]);
            }
          };
          walk(parsed, []);
          setUnits(flatUnits);
        }
      }
    })();
  }, []);

  const toggleLang = (code: string) => {
    setSelectedLangs((prev) => {
      if (prev.includes(code)) return prev.length > 1 ? prev.filter((c) => c !== code) : prev;
      if (prev.length >= 3) return prev;
      return [...prev, code];
    });
  };

  const handleRunCached = async () => {
    if (units.length === 0 || selectedLangs.length === 0) return;
    setRunning(true);
    setError("");
    setPrUrl("");
    setProgress({});
    try {
      await runSamplePrecomputed(units, selectedLangs, (lang, prog) => {
        setProgress((prev) => ({ ...prev, [lang]: prog }));
      });
      markGuideStep("demo_localized");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load sample locales");
    } finally {
      setRunning(false);
    }
  };

  const handleRunLive = async () => {
    if (units.length === 0 || selectedLangs.length === 0) return;
    setRunning(true);
    setError("");
    setPrUrl("");
    setProgress({});
    try {
      await runTranslation(units, selectedLangs, ["UPI", "OTP", "Cartly", "GPay", "PhonePe", "Paytm"], "sample", (lang, prog) => {
        setProgress((prev) => ({ ...prev, [lang]: prog }));
      });
      markGuideStep("demo_localized");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Translation failed");
    } finally {
      setRunning(false);
    }
  };

  const translatedLocales = useMemo(() => {
    const out: Record<string, Record<string, unknown>> = {};
    for (const [lang, prog] of Object.entries(progress)) {
      if (prog.results.length === 0 || !enJson) continue;
      const clone = JSON.parse(JSON.stringify(enJson)) as Record<string, unknown>;
      const unitMap = new Map(units.map((u) => [u.key, u.path]));
      for (const r of prog.results) {
        if (r.status === "flagged" || !r.translation) continue;
        const p = unitMap.get(r.key);
        if (p) setNested(clone, p, r.translation);
      }
      out[lang] = clone;
    }
    return out;
  }, [progress, enJson, units]);

  const highlightMapByLang = useMemo(() => {
    const out: Record<string, Record<string, "ok" | "fixed" | "flagged" | "cached">> = {};
    for (const [lang, prog] of Object.entries(progress)) {
      const m: Record<string, "ok" | "fixed" | "flagged" | "cached"> = {};
      for (const r of prog.results) {
        m[r.key] = r.status;
      }
      out[lang] = m;
    }
    return out;
  }, [progress]);

  const allDone =
    Object.keys(progress).length > 0 &&
    Object.values(progress).every((p) => p.done === p.total && p.total > 0);

  const buildTranslationPayload = () => {
    const translations: Record<string, Record<string, string>> = {};
    const stats: Record<string, unknown> = {};
    const flagged_keys: Record<string, string[]> = {};
    for (const [lang, prog] of Object.entries(progress)) {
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
      stats[lang] = {
        total: prog.total,
        ok,
        fixed: prog.fixed,
        flagged: prog.flagged,
        cached: prog.cached,
        too_long: prog.tooLong,
        model: prog.model,
        avg_confidence,
        flagged_items: flaggedItems,
      };
    }
    return { translations, stats, flagged_keys };
  };

  const handleDownload = async () => {
    const { translations, stats, flagged_keys } = buildTranslationPayload();
    markGuideStep("pr_or_pack");
    try {
      const built = await buildOutputsApi("json", "locales/en.json", enRaw, translations, stats, flagged_keys);
      await downloadLanguagePackZip(built.files, built.report_md, "cartly-bhashakit-pack.zip");
    } catch {
      const files = Object.entries(translatedLocales).map(([lang, obj]) => ({
        path: `locales/${lang}.json`,
        content: JSON.stringify(obj, null, 2) + "\n",
      }));
      await downloadLanguagePackZip(files, "# BhashaKit Localization Report\n\nServed from precomputed cache.\n", "cartly-bhashakit-pack.zip");
    }
  };

  const handleOpenPr = async () => {
    setPrLoading(true);
    setError("");
    try {
      const { translations, stats, flagged_keys } = buildTranslationPayload();
      const built = await buildOutputsApi("json", "locales/en.json", enRaw, translations, stats, flagged_keys);
      const pr = await openSamplePrApi(translations, built.report_md);
      setPrUrl(pr.pr_url);
      markGuideStep("pr_or_pack");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not open PR");
    } finally {
      setPrLoading(false);
    }
  };

  return (
    <div className="space-y-6 pb-8">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#E6E3DC] pb-5">
        <div>
          <div className="font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-[#C84B1F]">
            Interactive Sample · {units.length || 82} UI Strings · 5 Screens
          </div>
          <h1 className="mt-1 text-2xl font-extrabold tracking-[-0.025em] text-[#141413] sm:text-3xl">
            Sample App Demo — Cartly
          </h1>
          <p className="mt-1 text-sm text-[#57554F]">
            Pick up to 3 Indian languages, preview every localized screen + Pseudo-L10n stress test, and open a real GitHub PR.
          </p>
        </div>
        <div className="flex items-center gap-2 font-mono text-[11px] text-[#7C7972]">
          <span className="rounded-md border border-[#E6E3DC] bg-white px-2.5 py-1">Glossary: UPI, OTP, Cartly</span>
        </div>
      </div>

      {/* Dynamic Next-Step Guidance Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E6E3DC] bg-white px-4 py-2.5 text-xs">
        <div className="flex items-start gap-2.5 sm:items-center">
          <span className="shrink-0 whitespace-nowrap rounded-md bg-[#FDF2EE] px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-[#C84B1F] tabular-nums">
            {prUrl ? "Step 3 / 3" : allDone ? "Step 2 / 3" : "Step 1 / 3"}
          </span>
          <span className="text-[#57554F]">
            {prUrl ? (
              <>
                Live PR opened! Edit any string inline below to teach Translation Memory, or test the deterministic guardrails.
              </>
            ) : allDone ? (
              <>
                Switch the phone preview to <strong className="text-[#141413]">Tamil</strong> or{" "}
                <strong className="text-[#141413]">Pseudo-L10n (+35%)</strong>, then click{" "}
                <strong className="text-[#C84B1F]">Open PR</strong> to ship live to GitHub.
              </>
            ) : (
              <>
                Click <strong className="text-[#141413]">Make it Bharat-ready</strong> to localize all {units.length || 82} Cartly strings into your chosen languages.
              </>
            )}
          </span>
        </div>
        <Link href="/model#guard-sandbox" className="shrink-0 font-mono text-[11px] font-semibold text-[#C84B1F] hover:underline">
          Try to break the guard →
        </Link>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-5">
          <div className="rounded-2xl border border-[#E6E3DC] bg-white p-5 shadow-[0_1px_2px_rgba(20,20,19,0.03)]">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-[#141413]">Select Languages (max 3)</h2>
              <span className="font-mono text-[11px] text-[#7C7972] tabular-nums">{selectedLangs.length}/3 selected</span>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-2">
              {INDIC_LANGUAGES.map((l) => {
                const active = selectedLangs.includes(l.code);
                return (
                  <button
                    key={l.code}
                    type="button"
                    onClick={() => toggleLang(l.code)}
                    className={`flex items-center justify-between rounded-xl border px-3 py-2.5 text-left transition-all ${
                      active
                        ? "border-[#141413] bg-[#141413] text-white shadow-[0_1px_2px_rgba(20,20,19,0.15)]"
                        : "border-[#E6E3DC] bg-[#FAFAF8] text-[#141413] hover:border-[#CFCBC1] hover:bg-white"
                    }`}
                  >
                    <div>
                      <div className="text-xs font-semibold">{l.name}</div>
                      <div className={`text-[12px] ${active ? "text-[#D6D3CB]" : "text-[#7C7972]"}`}>{l.native}</div>
                    </div>
                    <span
                      className={`h-2 w-2 rounded-full ${active ? "bg-[#D45224]" : "border border-[#CFCBC1] bg-transparent"}`}
                      aria-hidden="true"
                    />
                  </button>
                );
              })}
            </div>

            <div className="mt-4 space-y-2">
              <button
                type="button"
                onClick={handleRunCached}
                disabled={running || units.length === 0}
                className="w-full rounded-xl bg-[#141413] px-4 py-2.5 text-sm font-semibold text-white shadow-[0_1px_2px_rgba(20,20,19,0.2)] transition-colors hover:bg-[#2B2B28] disabled:opacity-45"
              >
                {running ? "Translating & Checking..." : "Make it Bharat-ready"}
              </button>
              <button
                type="button"
                onClick={handleRunLive}
                disabled={running || units.length === 0}
                className="w-full rounded-xl border border-[#D6D3CB] bg-white px-4 py-2 text-xs font-semibold text-[#141413] transition-colors hover:border-[#B8B4AA] hover:bg-[#F8F7F4] disabled:opacity-45"
              >
                Translate live now
              </button>
            </div>

            {error && (
              <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                {error}
              </div>
            )}
          </div>

          <ProgressPanel progress={progress} />

          {allDone && (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleDownload}
                className="flex-1 rounded-xl border border-[#D6D3CB] bg-white px-4 py-2.5 text-xs font-semibold text-[#141413] transition-colors hover:border-[#B8B4AA] hover:bg-[#F8F7F4]"
              >
                Download language pack
              </button>
              <button
                type="button"
                onClick={handleOpenPr}
                disabled={prLoading}
                className="flex-1 rounded-xl bg-[#C84B1F] px-4 py-2.5 text-xs font-semibold text-white shadow-[0_1px_2px_rgba(200,75,31,0.25)] transition-colors hover:bg-[#A93D17] disabled:opacity-50"
              >
                {prLoading ? "Opening PR..." : "Open PR"}
              </button>
            </div>
          )}

          {prUrl && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-xs text-emerald-950">
              <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-emerald-700">
                GitHub Pull Request Live
              </div>
              <a href={prUrl} target="_blank" rel="noreferrer" className="mt-1 block break-all font-semibold underline">
                {prUrl}
              </a>
            </div>
          )}
        </div>

        <div className="lg:col-span-7">
          <PhoneFrame
            enJson={enJson}
            translatedLocales={translatedLocales}
            highlightMapByLang={highlightMapByLang}
          />
        </div>
      </div>

      <ReviewTable
        units={units}
        progress={progress}
        onEditTranslation={(lang, key, nextText) => setProgress((prev) => applyInlineEdit(prev, lang, key, nextText))}
      />
    </div>
  );
}
