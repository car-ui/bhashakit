"use client";

import { useEffect, useState } from "react";
import { INDIC_LANGUAGES, TranslateItemOut, getTmStatsApi, translateBatchApi } from "@/lib/api";

export function LivePlayground() {
  const [text, setText] = useState("Pay ₹{{amount}} via UPI to {{merchant}}");
  const [lang, setLang] = useState("hi");
  const [glossary, setGlossary] = useState("UPI");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [singleOut, setSingleOut] = useState<{ item: TranslateItemOut; model: string; ms: number } | null>(null);
  const [mbrOut, setMbrOut] = useState<{ item: TranslateItemOut; model: string; ms: number } | null>(null);
  const [tmTotal, setTmTotal] = useState<number | null>(null);

  useEffect(() => {
    getTmStatsApi()
      .then((s) => setTmTotal(s.total))
      .catch(() => {});
  }, []);

  const handleCompare = async () => {
    const clean = text.trim();
    if (!clean) return;
    setBusy(true);
    setError("");
    const gList = glossary
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const units = [
      { key: "playground.cta", path: ["playground", "cta"], text: clean, context: "button", max_len: null, icu: null },
    ];
    try {
      const t0 = performance.now();
      const [rSingle, rMbr] = await Promise.all([
        translateBatchApi(lang, units, gList, "real", undefined, false).then((r) => ({
          r,
          ms: Math.round(performance.now() - t0),
        })),
        translateBatchApi(lang, units, gList, "real", undefined, true).then((r) => ({
          r,
          ms: Math.round(performance.now() - t0),
        })),
      ]);
      if (rSingle.r.results[0]) {
        setSingleOut({ item: rSingle.r.results[0], model: rSingle.r.model, ms: rSingle.ms });
      }
      if (rMbr.r.results[0]) {
        setMbrOut({ item: rMbr.r.results[0], model: rMbr.r.model, ms: rMbr.ms });
      }
      getTmStatsApi()
        .then((s) => setTmTotal(s.total))
        .catch(() => {});
    } catch (err) {
      setError(err instanceof Error ? err.message : "Live API unavailable");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-2xl border border-indigo-200 bg-white p-6 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-bold text-slate-900">Live Playground: Single Model vs Multi-Model MBR Consensus</h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Test any English UI string with placeholders live against Adaption AI.
          </p>
        </div>
        {tmTotal !== null && (
          <span className="rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800">
            Live TM Cache: {tmTotal} strings
          </span>
        )}
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-12">
        <input
          type="text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Enter English UI text..."
          className="rounded-xl border border-slate-300 px-3 py-2 text-sm sm:col-span-6"
        />
        <select
          value={lang}
          onChange={(e) => setLang(e.target.value)}
          className="rounded-xl border border-slate-300 px-3 py-2 text-sm sm:col-span-2"
        >
          {INDIC_LANGUAGES.map((l) => (
            <option key={l.code} value={l.code}>
              {l.name} ({l.code})
            </option>
          ))}
        </select>
        <input
          type="text"
          value={glossary}
          onChange={(e) => setGlossary(e.target.value)}
          placeholder="Glossary (UPI, OTP)"
          className="rounded-xl border border-slate-300 px-3 py-2 text-sm sm:col-span-2"
        />
        <button
          type="button"
          onClick={handleCompare}
          disabled={busy}
          className="rounded-xl bg-indigo-700 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-800 disabled:opacity-50 sm:col-span-2"
        >
          {busy ? "Running..." : "Compare live"}
        </button>
      </div>

      {error && <p className="mt-2 text-xs text-rose-600">{error}</p>}

      {(singleOut || mbrOut) && (
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          {singleOut && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span className="font-semibold text-slate-700">Fast Single Model</span>
                <span>
                  {singleOut.ms} ms · {singleOut.item.confidence}% conf
                </span>
              </div>
              <div className="mt-2 text-base font-bold text-slate-900">{singleOut.item.translation}</div>
              <div className="mt-1 font-mono text-[11px] text-slate-500">
                {singleOut.item.model} · status: {singleOut.item.status}
              </div>
            </div>
          )}
          {mbrOut && (
            <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-4">
              <div className="flex items-center justify-between text-xs text-indigo-700">
                <span className="font-semibold">Multi-Model chrF MBR Consensus</span>
                <span>
                  {mbrOut.ms} ms · {mbrOut.item.confidence}% conf
                </span>
              </div>
              <div className="mt-2 text-base font-bold text-indigo-950">{mbrOut.item.translation}</div>
              <div className="mt-1 font-mono text-[11px] text-indigo-700">
                {mbrOut.item.model} · status: {mbrOut.item.status}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
