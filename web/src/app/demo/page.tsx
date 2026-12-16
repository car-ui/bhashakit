"use client";

import { useEffect, useMemo, useState } from "react";
import {
  INDIC_LANGUAGES,
  TranslateItemOut,
  UnitIO,
  buildOutputsApi,
  extractFile,
  openSamplePrApi,
  translateBatchApi,
} from "@/lib/api";
import { LangProgress, applyInlineEdit, runSamplePrecomputed } from "@/lib/runner";
import { downloadLanguagePackZip } from "@/lib/zip";
import { PhoneFrame } from "@/components/PhoneFrame";
import { ProgressPanel } from "@/components/ProgressPanel";
import { ReviewTable } from "@/components/ReviewTable";

const LIVE_SPOTLIGHT_KEYS = [
  "errors.upi_failed_error",
  "checkout.pay_now_button",
  "checkout.otp_label",
  "checkout.order_confirmed",
  "errors.expired_otp_error",
];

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
  const [sourceKind, setSourceKind] = useState<"none" | "saved" | "live">("none");
  const [liveFeed, setLiveFeed] = useState<{ lang: string; en: string; item: TranslateItemOut; ms: number }[]>([]);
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

  const handleRunSavedPreview = async () => {
    if (units.length === 0 || selectedLangs.length === 0) return;
    setRunning(true);
    setError("");
    setPrUrl("");
    setLiveFeed([]);
    setProgress({});
    setSourceKind("saved");
    try {
      await runSamplePrecomputed(units, selectedLangs, (lang, prog) => {
        setProgress((prev) => ({ ...prev, [lang]: prog }));
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load saved preview");
    } finally {
      setRunning(false);
    }
  };

  // Stream 5 critical strings live one by one so judges watch each arrive & pass meaning verification
  const handleRunLiveFive = async () => {
    if (units.length === 0 || selectedLangs.length === 0) return;
    const targetLang = selectedLangs[0];
    const picked = LIVE_SPOTLIGHT_KEYS.map((k) => units.find((u) => u.key === k)).filter(
      (u): u is UnitIO => Boolean(u),
    );
    const liveUnits = picked.length > 0 ? picked : units.slice(0, 5);

    setRunning(true);
    setError("");
    setPrUrl("");
    setLiveFeed([]);
    setSourceKind("live");
    const initProg: LangProgress = {
      lang: targetLang,
      total: liveUnits.length,
      done: 0,
      placeholdersSafe: 0,
      fixed: 0,
      flagged: 0,
      cached: 0,
      tooLong: 0,
      model: "",
      usedCacheFallback: false,
      isPrecomputed: false,
      results: [],
    };
    setProgress({ [targetLang]: initProg });

    try {
      let cur = { ...initProg, results: [] as TranslateItemOut[] };
      for (const u of liveUnits) {
        const t0 = performance.now();
        const res = await translateBatchApi(
          targetLang,
          [u],
          ["UPI", "OTP", "Cartly"],
          "real",
        );
        const ms = Math.round(performance.now() - t0);
        const item = res.results[0];
        if (item) {
          setLiveFeed((prev) => [...prev, { lang: targetLang, en: u.text, item, ms }]);
          const nextResults = [...cur.results, item];
          cur = {
            ...cur,
            done: nextResults.length,
            model: res.model,
            placeholdersSafe: nextResults.filter((r) => r.status !== "flagged").length,
            fixed: nextResults.filter((r) => r.status === "fixed").length,
            flagged: nextResults.filter((r) => r.status === "flagged").length,
            cached: nextResults.filter((r) => r.status === "cached").length,
            tooLong: nextResults.filter((r) => r.checks.some((c) => c.name === "too_long" && !c.ok)).length,
            results: nextResults,
          };
          setProgress({ [targetLang]: cur });
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Live translation failed");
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
      for (const r of prog.results) m[r.key] = r.status;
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
    try {
      const built = await buildOutputsApi("json", "locales/en.json", enRaw, translations, stats, flagged_keys);
      await downloadLanguagePackZip(built.files, built.report_md, "cartly-bhashakit-pack.zip");
    } catch {
      const files = Object.entries(translatedLocales).map(([lang, obj]) => ({
        path: `locales/${lang}.json`,
        content: JSON.stringify(obj, null, 2) + "\n",
      }));
      await downloadLanguagePackZip(files, "# BhashaKit Localization Report\n\nSaved preview pack.\n", "cartly-bhashakit-pack.zip");
    }
  };

  const handleOpenPr = async () => {
    setPrLoading(true);
    setError("");
    try {
      const { translations } = buildTranslationPayload();
      const pr = await openSamplePrApi(translations, "");
      setPrUrl(pr.pr_url);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not open PR");
    } finally {
      setPrLoading(false);
    }
  };

  const primaryLangName = INDIC_LANGUAGES.find((l) => l.code === selectedLangs[0])?.name || selectedLangs[0];

  return (
    <div className="space-y-6 pb-8">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#E6E3DC] pb-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-[-0.025em] text-[#141413] sm:text-3xl">
            Sample App Demo — Cartly
          </h1>
          <p className="mt-1 text-sm text-[#57554F]">
            Translate 5 payment &amp; checkout strings live (with real-time meaning check) or load the saved 82-string preview.
          </p>
        </div>
        {sourceKind !== "none" && (
          <span
            className={`rounded-lg border px-2.5 py-1 font-mono text-[11px] font-semibold ${
              sourceKind === "live"
                ? "border-emerald-200 bg-emerald-50 text-[#0F6E56]"
                : "border-[#DDD9D0] bg-white text-[#57554F]"
            }`}
          >
            {sourceKind === "live" ? "Live API + Meaning Check" : "Saved preview (precomputed)"}
          </span>
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="min-w-0 space-y-4 lg:col-span-5">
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
                    className={`flex items-center justify-between rounded-xl border px-3 py-2 text-left transition-all ${
                      active
                        ? "border-[#141413] bg-[#141413] text-white"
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
                onClick={handleRunLiveFive}
                disabled={running || units.length === 0}
                className="w-full rounded-xl bg-[#141413] px-4 py-2.5 text-sm font-semibold text-white shadow-[0_1px_2px_rgba(20,20,19,0.2)] transition-colors hover:bg-[#2B2B28] disabled:opacity-45"
              >
                {running && sourceKind === "live"
                  ? `Translating live (${liveFeed.length}/5)...`
                  : `Translate 5 strings live (${primaryLangName})`}
              </button>
              <button
                type="button"
                onClick={handleRunSavedPreview}
                disabled={running || units.length === 0}
                className="w-full rounded-xl border border-[#D6D3CB] bg-white px-4 py-2 text-xs font-semibold text-[#141413] transition-colors hover:border-[#B8B4AA] hover:bg-[#F8F7F4] disabled:opacity-45"
              >
                Load saved preview (all {units.length || 82} strings)
              </button>
            </div>

            {error && (
              <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                {error}
              </div>
            )}
          </div>

          {liveFeed.length > 0 && (
            <div className="rounded-2xl border border-[#E6E3DC] bg-white p-4 shadow-[0_1px_2px_rgba(20,20,19,0.03)]">
              <div className="mb-2.5 flex items-center justify-between">
                <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#0F6E56]">
                  Live stream ({liveFeed.length}/5 arrived)
                </span>
              </div>
              <div className="space-y-2">
                {liveFeed.map(({ en, item, ms }) => (
                  <div key={item.key} className="rounded-xl border border-[#EFECE6] bg-[#FAF9F6] p-2.5 text-xs">
                    <div className="flex items-center justify-between gap-2 text-[11px] text-[#7C7972]">
                      <span>{en}</span>
                      <span className="shrink-0 font-mono text-[10px] tabular-nums">{ms} ms</span>
                    </div>
                    <div className="mt-1 font-semibold text-[#141413]">{item.translation || "(flagged)"}</div>
                    {item.meaning?.reads_as && (
                      <div className="mt-1 text-[11px] text-[#0F6E56]">
                        Reads as: “{item.meaning.reads_as}” ({item.meaning.verdict})
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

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
                {prLoading ? "Verifying & Opening PR..." : "Open verified PR"}
              </button>
            </div>
          )}

          {prUrl && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-xs text-emerald-950">
              <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-emerald-700">
                GitHub Pull Request Live (Server-Verified)
              </div>
              <a href={prUrl} target="_blank" rel="noreferrer" className="mt-1 block break-all font-semibold underline">
                {prUrl}
              </a>
            </div>
          )}
        </div>

        <div className="min-w-0 lg:col-span-7">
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
