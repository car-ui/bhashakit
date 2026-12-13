"use client";

import { useMemo, useState } from "react";
import { INDIC_LANGUAGES } from "@/lib/api";
import { markGuideStep } from "@/lib/guide";

interface AttackPreset {
  id: string;
  label: string;
  lang: string;
  source: string;
  candidate: string;
  glossary: string;
  maxLen: number;
}

const PRESETS: AttackPreset[] = [
  {
    id: "dropped_placeholder",
    label: "Dropped {{amount}}",
    lang: "hi",
    source: "Pay ₹{{amount}} via UPI",
    candidate: "UPI से भुगतान करें",
    glossary: "UPI",
    maxLen: 40,
  },
  {
    id: "glossary_leak",
    label: "Translated UPI glossary",
    lang: "hi",
    source: "Pay ₹{{amount}} via UPI",
    candidate: "यूपीआई से ₹{{amount}} का भुगतान करें",
    glossary: "UPI",
    maxLen: 45,
  },
  {
    id: "hinglish_leak",
    label: "Hinglish script leak",
    lang: "hi",
    source: "Enter the 6-digit OTP sent to {{phone}}",
    candidate: "{{phone}} par bheja gaya 6-digit OTP enter karo",
    glossary: "OTP",
    maxLen: 60,
  },
  {
    id: "broken_icu",
    label: "Broken ICU plural",
    lang: "hi",
    source: "{count, plural, one{1 item} other{{count} items}}",
    candidate: "{count, बहुवचन, one{1 आइटम} other{{count} आइटम}",
    glossary: "",
    maxLen: 70,
  },
  {
    id: "button_overflow",
    label: "3× button overflow",
    lang: "ta",
    source: "Pay Now",
    candidate: "உடனடியாக பாதுகாப்பான முறையில் இப்போது பணம் செலுத்துங்கள்",
    glossary: "",
    maxLen: 18,
  },
  {
    id: "clean_pass",
    label: "Valid Hindi (passes)",
    lang: "hi",
    source: "Pay ₹{{amount}} via UPI",
    candidate: "UPI से ₹{{amount}} का भुगतान करें",
    glossary: "UPI",
    maxLen: 45,
  },
];

const SCRIPT_RANGES: Record<string, { name: string; re: RegExp }> = {
  hi: { name: "Devanagari", re: /[\u0900-\u097F]/ },
  mr: { name: "Devanagari", re: /[\u0900-\u097F]/ },
  bn: { name: "Bengali", re: /[\u0980-\u09FF]/ },
  te: { name: "Telugu", re: /[\u0C00-\u0C7F]/ },
  ta: { name: "Tamil", re: /[\u0B80-\u0BFF]/ },
  kn: { name: "Kannada", re: /[\u0C80-\u0CFF]/ },
};

const PLACEHOLDER_RE = /(\{\{[^{}]+\}\}|%\d+\$[sdif]|%[sdif]|<xliff:g[^>]*>.*?<\/xliff:g>)/g;

function extractPlaceholders(text: string): string[] {
  return (text.match(PLACEHOLDER_RE) || []).sort();
}

interface CheckTrace {
  name: string;
  ok: boolean;
  severity: "hard" | "warn";
  detail: string;
}

function evaluateGuard(source: string, candidate: string, lang: string, glossaryRaw: string, maxLen: number) {
  const checks: CheckTrace[] = [];

  // 1. Placeholders multiset
  const srcPh = extractPlaceholders(source);
  const candPh = extractPlaceholders(candidate);
  const phOk = srcPh.length === candPh.length && srcPh.every((p, i) => p === candPh[i]);
  checks.push({
    name: "Placeholder Multiset",
    ok: phOk,
    severity: "hard",
    detail:
      srcPh.length === 0
        ? "No interpolation tokens in source string."
        : phOk
          ? `Exact match: ${srcPh.join(", ")} preserved verbatim.`
          : `Mismatch — expected [${srcPh.join(", ") || "none"}], got [${candPh.join(", ") || "none"}]. Shipping this would break runtime interpolation.`,
  });

  // 2. Target Indic Unicode script ratio (>= 60% of letters outside placeholders/glossary)
  const glossaryTerms = glossaryRaw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  let stripped = candidate.replace(PLACEHOLDER_RE, " ");
  stripped = stripped.replace(/\{[a-zA-Z0-9_]+,\s*(plural|select|selectordinal),/g, " ");
  stripped = stripped.replace(/\b(zero|one|two|few|many|other)\s*\{/g, " ");
  for (const g of glossaryTerms) {
    stripped = stripped.split(g).join(" ");
  }
  const range = SCRIPT_RANGES[lang] || SCRIPT_RANGES.hi;
  let targetLetters = 0;
  let allLetters = 0;
  for (const ch of stripped) {
    if (/\p{L}/u.test(ch)) {
      allLetters += 1;
      if (range.re.test(ch)) targetLetters += 1;
    }
  }
  const ratio = allLetters > 0 ? Math.round((targetLetters / allLetters) * 100) : 0;
  const scriptOk = allLetters > 0 && ratio >= 60;
  checks.push({
    name: `Target Script (${range.name})`,
    ok: scriptOk,
    severity: "hard",
    detail: scriptOk
      ? `${ratio}% ${range.name} characters (threshold ≥ 60%).`
      : `Only ${ratio}% ${range.name} letters (need ≥ 60%) — catches untranslated English or Romanized Hinglish leaks.`,
  });

  // 3. Glossary Lock
  const requiredTerms = glossaryTerms.filter((t) => source.includes(t));
  const missingTerms = requiredTerms.filter((t) => !candidate.includes(t));
  const glossaryOk = missingTerms.length === 0;
  checks.push({
    name: "Glossary Lock",
    ok: glossaryOk,
    severity: "hard",
    detail:
      requiredTerms.length === 0
        ? "No locked glossary terms present in source."
        : glossaryOk
          ? `All locked brand/domain terms kept verbatim: ${requiredTerms.join(", ")}.`
          : `Missing locked term(s): ${missingTerms.join(", ")} — LLM transliterated or dropped protected terms.`,
  });

  // 4. ICU Plural / Select syntax
  const hasIcu = /\{[a-zA-Z0-9_]+,\s*(plural|select|selectordinal),/.test(source);
  if (hasIcu) {
    let depth = 0;
    let balanced = true;
    for (const ch of candidate) {
      if (ch === "{") depth += 1;
      else if (ch === "}") {
        depth -= 1;
        if (depth < 0) balanced = false;
      }
    }
    if (depth !== 0) balanced = false;
    const keywordOk = /\{[a-zA-Z0-9_]+,\s*(plural|select|selectordinal),/.test(candidate);
    const icuOk = balanced && keywordOk;
    checks.push({
      name: "ICU MessageFormat Syntax",
      ok: icuOk,
      severity: "hard",
      detail: icuOk
        ? "Balanced braces and preserved ICU plural/select keywords."
        : !keywordOk
          ? "ICU keyword (`plural`/`select`) was translated or corrupted — causes i18next/Intl parser crash."
          : "Unbalanced `{` / `}` braces in ICU block — rejected before build.",
    });
  } else {
    checks.push({
      name: "ICU MessageFormat Syntax",
      ok: true,
      severity: "hard",
      detail: "Plain UI string (no ICU plural block required).",
    });
  }

  // 5. UI Length Bound
  const len = candidate.trim().length;
  const lenOk = maxLen <= 0 || len <= maxLen;
  checks.push({
    name: "UI Length Bound",
    ok: lenOk,
    severity: "warn",
    detail: lenOk
      ? `${len} / ${maxLen} chars — fits cleanly inside UI control.`
      : `${len} chars exceeds ${maxLen}-char budget (+${Math.round(((len - maxLen) / maxLen) * 100)}%) — triggers concise retry & review flag.`,
  });

  const hardFails = checks.filter((c) => !c.ok && c.severity === "hard");
  const warnFails = checks.filter((c) => !c.ok && c.severity === "warn");

  const verdict =
    hardFails.length > 0
      ? {
          status: "FLAGGED" as const,
          title: "Blocked by deterministic guard — Auto-fix retry triggered (English fallback kept if unresolved)",
          tone: "border-rose-200 bg-rose-50 text-rose-950",
          badge: "bg-rose-700 text-white",
        }
      : warnFails.length > 0
        ? {
            status: "WARN" as const,
            title: "Safe to render, but flagged for UI truncation — concise retry suggested",
            tone: "border-amber-200 bg-amber-50 text-amber-950",
            badge: "bg-amber-600 text-white",
          }
        : {
            status: "PASS" as const,
            title: "All deterministic checks passed — Verified & ready to ship in PR",
            tone: "border-emerald-200 bg-emerald-50 text-emerald-950",
            badge: "bg-[#0F6E56] text-white",
          };

  return { checks, verdict };
}

export function GuardSandbox() {
  const [activePreset, setActivePreset] = useState<string>(PRESETS[0].id);
  const [lang, setLang] = useState<string>(PRESETS[0].lang);
  const [source, setSource] = useState<string>(PRESETS[0].source);
  const [candidate, setCandidate] = useState<string>(PRESETS[0].candidate);
  const [glossary, setGlossary] = useState<string>(PRESETS[0].glossary);
  const [maxLen, setMaxLen] = useState<number>(PRESETS[0].maxLen);

  const selectPreset = (p: AttackPreset) => {
    setActivePreset(p.id);
    setLang(p.lang);
    setSource(p.source);
    setCandidate(p.candidate);
    setGlossary(p.glossary);
    setMaxLen(p.maxLen);
    markGuideStep("guard_tested");
  };

  const { checks, verdict } = useMemo(
    () => evaluateGuard(source, candidate, lang, glossary, maxLen),
    [source, candidate, lang, glossary, maxLen],
  );

  return (
    <section
      id="guard-sandbox"
      className="scroll-mt-20 rounded-2xl border border-[#E6E3DC] bg-white p-6 shadow-[0_1px_2px_rgba(20,20,19,0.03)]"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#C84B1F]">
            Glass-Box Verification · Zero-Latency Sandbox
          </div>
          <h2 className="mt-1 text-base font-bold text-[#141413]">
            Try to Break the Guard: Deterministic i18n Safety Trace
          </h2>
          <p className="mt-0.5 text-xs text-[#7C7972]">
            Click a broken-LLM failure scenario or edit the candidate translation yourself to see why BhashaKit ships 100% placeholder-safe files.
          </p>
        </div>
        <span className="rounded-lg border border-[#E6E3DC] bg-[#F8F7F4] px-2.5 py-1 font-mono text-[10px] font-medium text-[#57554F]">
          Mirrors api/bhashakit/checks.py
        </span>
      </div>

      {/* Adversarial scenario chips */}
      <div className="mt-4 flex flex-wrap gap-1.5">
        {PRESETS.map((p) => {
          const active = activePreset === p.id;
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => selectPreset(p)}
              className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors ${
                active
                  ? "border-[#141413] bg-[#141413] text-white"
                  : "border-[#E6E3DC] bg-[#F8F7F4] text-[#57554F] hover:border-[#CFCBC1] hover:text-[#141413]"
              }`}
            >
              {p.label}
            </button>
          );
        })}
      </div>

      {/* Editable inputs */}
      <div className="mt-4 grid gap-3 sm:grid-cols-12">
        <div className="sm:col-span-5">
          <label className="mb-1 block font-mono text-[10px] font-semibold uppercase tracking-wider text-[#7C7972]">
            English Source String
          </label>
          <input
            type="text"
            value={source}
            onChange={(e) => {
              setActivePreset("custom");
              setSource(e.target.value);
              markGuideStep("guard_tested");
            }}
            className="w-full rounded-xl border border-[#DCD8CF] bg-[#FAFAF8] px-3 py-2 font-mono text-xs text-[#141413] focus:border-[#141413] focus:bg-white focus:outline-none"
          />
        </div>
        <div className="sm:col-span-5">
          <label className="mb-1 block font-mono text-[10px] font-semibold uppercase tracking-wider text-[#7C7972]">
            Simulated LLM Output (Try Breaking It)
          </label>
          <input
            type="text"
            value={candidate}
            onChange={(e) => {
              setActivePreset("custom");
              setCandidate(e.target.value);
              markGuideStep("guard_tested");
            }}
            className="w-full rounded-xl border border-[#DCD8CF] bg-[#FAFAF8] px-3 py-2 text-xs text-[#141413] focus:border-[#141413] focus:bg-white focus:outline-none"
          />
        </div>
        <div className="sm:col-span-2">
          <label className="mb-1 block font-mono text-[10px] font-semibold uppercase tracking-wider text-[#7C7972]">
            Language
          </label>
          <select
            value={lang}
            onChange={(e) => {
              setLang(e.target.value);
              markGuideStep("guard_tested");
            }}
            className="w-full rounded-xl border border-[#DCD8CF] bg-[#FAFAF8] px-2.5 py-2 text-xs text-[#141413] focus:border-[#141413] focus:bg-white focus:outline-none"
          >
            {INDIC_LANGUAGES.map((l) => (
              <option key={l.code} value={l.code}>
                {l.name} ({l.code})
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Verdict banner */}
      <div className={`mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border px-4 py-3 text-xs ${verdict.tone}`}>
        <div className="flex items-center gap-2.5">
          <span className={`rounded-md px-2 py-0.5 font-mono text-[10px] font-bold tracking-wider ${verdict.badge}`}>
            {verdict.status}
          </span>
          <span className="font-semibold">{verdict.title}</span>
        </div>
        <span className="font-mono text-[11px] opacity-80 tabular-nums">
          {checks.filter((c) => c.ok).length}/{checks.length} checks passed
        </span>
      </div>

      {/* Step-by-step deterministic trace */}
      <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
        {checks.map((c) => (
          <div
            key={c.name}
            className={`rounded-xl border p-3 text-xs ${
              c.ok
                ? "border-[#E6E3DC] bg-[#FAFAF8]"
                : c.severity === "hard"
                  ? "border-rose-200 bg-rose-50/70"
                  : "border-amber-200 bg-amber-50/70"
            }`}
          >
            <div className="flex items-center justify-between gap-1">
              <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#141413]">
                {c.name}
              </span>
              <span
                className={`font-mono text-[10px] font-bold ${
                  c.ok ? "text-[#0F6E56]" : c.severity === "hard" ? "text-rose-700" : "text-amber-700"
                }`}
              >
                {c.ok ? "PASS" : c.severity === "hard" ? "FAIL" : "WARN"}
              </span>
            </div>
            <p className="mt-1.5 text-[11px] leading-relaxed text-[#57554F]">{c.detail}</p>
          </div>
        ))}
      </div>
    </section>
  );
}
