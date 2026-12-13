"use client";

import { useEffect, useState } from "react";
import { INDIC_LANGUAGES, TranslateItemOut, getTmStatsApi, translateBatchApi } from "@/lib/api";
import { markGuideStep } from "@/lib/guide";

const PRESETS = [
  { label: "UPI Payment", text: "Pay ₹{{amount}} via UPI to {{merchant}}", glossary: "UPI" },
  { label: "OTP Alert", text: "Enter the 6-digit OTP sent to {{phone}}", glossary: "OTP" },
  { label: "Order ETA", text: "Free delivery by {{date}} on orders above ₹499", glossary: "" },
];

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
      markGuideStep("mbr_compared");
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
    <div id="playground" className="scroll-mt-20 rounded-2xl border border-[#E6E3DC] bg-white p-6 shadow-[0_1px_2px_rgba(20,20,19,0.03)]">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#C84B1F]">
            Live Adaption Inference
          </div>
          <h2 className="mt-1 text-base font-bold text-[#141413]">
            Live Playground: Single Model vs Multi-Model MBR Consensus
          </h2>
          <p className="mt-0.5 text-xs text-[#7C7972]">
            Run any English UI string with placeholders side-by-side against Adaption AI right now.
          </p>
        </div>
        {tmTotal !== null && (
          <span className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1 font-mono text-[11px] font-semibold text-[#0F6E56] tabular-nums">
            Live TM Cache: {tmTotal} strings
          </span>
        )}
      </div>

      {/* Quick presets */}
      <div className="mt-3.5 flex flex-wrap items-center gap-1.5 text-[11px] text-[#7C7972]">
        <span>Presets:</span>
        {PRESETS.map((p) => (
          <button
            key={p.label}
            type="button"
            onClick={() => {
              setText(p.text);
              setGlossary(p.glossary);
            }}
            className="rounded-md border border-[#E6E3DC] bg-[#F8F7F4] px-2.5 py-0.5 font-medium text-[#141413] transition-colors hover:bg-[#ECEAE3]"
          >
            {p.label}
          </button>
        ))}
      </div>

      <div className="mt-3 grid gap-2.5 sm:grid-cols-12">
        <input
          type="text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Enter English UI text..."
          className="rounded-xl border border-[#DCD8CF] bg-[#FAFAF8] px-3.5 py-2.5 text-sm text-[#141413] focus:border-[#141413] focus:bg-white focus:outline-none sm:col-span-6"
        />
        <select
          value={lang}
          onChange={(e) => setLang(e.target.value)}
          className="rounded-xl border border-[#DCD8CF] bg-[#FAFAF8] px-3 py-2.5 text-sm text-[#141413] focus:border-[#141413] focus:bg-white focus:outline-none sm:col-span-2"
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
          className="rounded-xl border border-[#DCD8CF] bg-[#FAFAF8] px-3 py-2.5 text-sm text-[#141413] focus:border-[#141413] focus:bg-white focus:outline-none sm:col-span-2"
        />
        <button
          type="button"
          onClick={handleCompare}
          disabled={busy}
          className="rounded-xl bg-[#141413] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#2B2B28] disabled:opacity-45 sm:col-span-2"
        >
          {busy ? "Running..." : "Compare live"}
        </button>
      </div>

      {error && <p className="mt-2.5 text-xs text-rose-700">{error}</p>}

      {(singleOut || mbrOut) && (
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          {singleOut && (
            <div className="rounded-xl border border-[#E6E3DC] bg-[#F8F7F4] p-4">
              <div className="flex items-center justify-between text-xs text-[#57554F]">
                <span className="font-bold text-[#141413]">Fast Single Model</span>
                <span className="font-mono text-[11px] tabular-nums">
                  {singleOut.ms} ms · {singleOut.item.confidence}% conf
                </span>
              </div>
              <div className="mt-2.5 text-base font-bold text-[#141413]">{singleOut.item.translation}</div>
              <div className="mt-1.5 font-mono text-[11px] text-[#7C7972]">
                {singleOut.item.model} · status: {singleOut.item.status}
              </div>
            </div>
          )}
          {mbrOut && (
            <div className="rounded-xl border border-[#F2CEC1] bg-[#FDF2EE]/70 p-4">
              <div className="flex items-center justify-between text-xs text-[#A93D17]">
                <span className="font-bold">Multi-Model chrF MBR Consensus</span>
                <span className="font-mono text-[11px] tabular-nums">
                  {mbrOut.ms} ms · {mbrOut.item.confidence}% conf
                </span>
              </div>
              <div className="mt-2.5 text-base font-bold text-[#141413]">{mbrOut.item.translation}</div>
              <div className="mt-1.5 font-mono text-[11px] text-[#A93D17]">
                {mbrOut.item.model} · status: {mbrOut.item.status}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
