"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { API_URL, INDIC_LANGUAGES, REPO_URL } from "@/lib/api";

type PreviewLang = "hi" | "ta" | "kn" | "bn" | "mr" | "te";

const PREVIEW_SAMPLES: Record<
  PreviewLang,
  {
    scriptName: string;
    chrf: string;
    pay: string;
    otp: string;
    eta: string;
  }
> = {
  hi: {
    scriptName: "Devanagari",
    chrf: "70.08",
    pay: "UPI से ₹{{amount}} का भुगतान करें",
    otp: "{{phone}} पर 6-अंकों का OTP भेजा गया",
    eta: "{{date}} तक निःशुल्क डिलीवरी",
  },
  ta: {
    scriptName: "Tamil",
    chrf: "71.55",
    pay: "UPI மூலம் ₹{{amount}} செலுத்தவும்",
    otp: "{{phone}} எண்ணுக்கு 6 இலக்க OTP அனுப்பப்பட்டது",
    eta: "{{date}} அன்று இலவச டெலிவரி",
  },
  kn: {
    scriptName: "Kannada",
    chrf: "79.26",
    pay: "UPI ಮೂಲಕ ₹{{amount}} ಪಾವತಿಸಿ",
    otp: "{{phone}} ಗೆ 6-ಅಂಕಿಯ OTP ಕಳುಹಿಸಲಾಗಿದೆ",
    eta: "{{date}} ರಂದು ಉಚಿತ ವಿತರಣೆ",
  },
  bn: {
    scriptName: "Bengali",
    chrf: "74.86",
    pay: "UPI দিয়ে ₹{{amount}} পেমেন্ট করুন",
    otp: "{{phone}} নম্বরে ৬-সংখ্যার OTP পাঠানো হয়েছে",
    eta: "{{date}} তারিখে ফ্রি ডেলিভারি",
  },
  mr: {
    scriptName: "Devanagari",
    chrf: "71.89",
    pay: "UPI द्वारे ₹{{amount}} भरा",
    otp: "{{phone}} वर ६-अंकी OTP पाठवला आहे",
    eta: "{{date}} पर्यंत मोफत डिलिव्हरी",
  },
  te: {
    scriptName: "Telugu",
    chrf: "71.15",
    pay: "UPI ద్వారా ₹{{amount}} చెల్లించండి",
    otp: "{{phone}} కు 6-అంకెల OTP పంపబడింది",
    eta: "{{date}} నాటికి ఉచిత డెలివరీ",
  },
};

function renderHighlightedTokens(text: string) {
  const parts = text.split(/(\{\{[^{}]+\}\}|\bUPI\b|\bOTP\b)/g);
  return parts.map((part, i) => {
    if (/^\{\{[^{}]+\}\}$/.test(part)) {
      return (
        <span
          key={i}
          className="mx-0.5 inline-block rounded bg-[#D45224]/25 px-1 py-0 font-mono text-[11px] font-medium text-[#FFB08E]"
        >
          {part}
        </span>
      );
    }
    if (part === "UPI" || part === "OTP") {
      return (
        <span
          key={i}
          className="mx-0.5 inline-block rounded bg-[#0F6E56]/30 px-1 py-0 font-mono text-[11px] font-medium text-[#6EE7B7]"
        >
          {part}
        </span>
      );
    }
    return <span key={i}>{part}</span>;
  });
}

export default function HomePage() {
  const [previewLang, setPreviewLang] = useState<PreviewLang>("hi");
  const [copiedCli, setCopiedCli] = useState(false);

  useEffect(() => {
    fetch(`${API_URL}/api/health`).catch(() => {});
  }, []);

  const activeSample = PREVIEW_SAMPLES[previewLang];
  const cliCmd = "bhashakit translate locales/en.json --langs hi,ta,kn --consensus";

  const copyCli = async () => {
    await navigator.clipboard.writeText(cliCmd).catch(() => {});
    setCopiedCli(true);
    setTimeout(() => setCopiedCli(false), 1600);
  };

  return (
    <div className="space-y-14 pb-8">
      {/* Split Architectural Hero */}
      <section className="relative overflow-hidden rounded-2xl border border-[#E6E3DC] bg-white shadow-[0_1px_2px_rgba(20,20,19,0.04)]">
        <div className="bg-architectural-grid pointer-events-none absolute inset-0 opacity-60" aria-hidden="true" />
        <div className="relative grid items-center gap-8 p-5 sm:p-10 lg:grid-cols-12 lg:gap-10 lg:p-12">
          <div className="min-w-0 space-y-6 lg:col-span-7">
            <div className="inline-flex max-w-full items-center gap-2 rounded-full border border-[#E6E3DC] bg-[#F8F7F4] px-3 py-1 font-mono text-[10px] font-medium uppercase tracking-[0.06em] text-[#57554F] sm:text-[11px] sm:tracking-[0.08em]">
              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#C84B1F]" />
              <span className="truncate">Indic Localization Infra · 5 Adaption AI Surfaces</span>
            </div>

            <div className="space-y-4">
              <h1 className="text-3xl font-extrabold tracking-[-0.035em] text-[#141413] sm:text-[52px] sm:leading-[1.06]">
                Make any app speak Bharat
              </h1>
              <p className="max-w-xl text-[15px] leading-relaxed text-[#57554F] sm:text-base">
                Point BhashaKit at a GitHub repo, upload i18n files (JSON, Flutter <code className="rounded bg-[#F2F0EA] px-1.5 py-0.5 text-[13px] text-[#141413]">.arb</code>, Android XML, XLIFF), or scan hardcoded JSX/TSX. Translate into 6 Indian languages with Adaption multi-model <code className="rounded bg-[#F2F0EA] px-1.5 py-0.5 text-[13px] text-[#141413]">chrF</code> MBR consensus (<strong className="font-semibold text-[#141413]">73.26 chrF</strong>, <strong className="font-semibold text-[#141413]">100%</strong> placeholder safe) and ship a verified PR.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link
                href="/demo"
                className="inline-flex items-center gap-2 rounded-xl bg-[#141413] px-5 py-3 text-sm font-semibold text-white shadow-[0_1px_2px_rgba(20,20,19,0.2)] transition-colors hover:bg-[#2B2B28]"
              >
                Try the sample app
                <span aria-hidden="true">→</span>
              </Link>
              <Link
                href="/translate"
                className="inline-flex items-center rounded-xl border border-[#D6D3CB] bg-white px-5 py-3 text-sm font-semibold text-[#141413] transition-colors hover:border-[#B8B4AA] hover:bg-[#F8F7F4]"
              >
                Translate your repo
              </Link>
              <Link
                href="/model"
                className="inline-flex items-center px-3 py-2.5 text-sm font-semibold text-[#C84B1F] transition-colors hover:text-[#A93D17]"
              >
                21-System Eval &amp; Playground →
              </Link>
              <Link
                href="/model#guard-sandbox"
                className="inline-flex items-center px-2 py-2.5 font-mono text-xs font-semibold text-[#57554F] underline decoration-[#D6D3CB] underline-offset-4 transition-colors hover:text-[#141413]"
              >
                Try to break the guard
              </Link>
            </div>

            {/* Real CLI one-liner */}
            <div className="flex max-w-xl items-center justify-between gap-2 rounded-xl border border-[#E6E3DC] bg-[#F8F7F4] px-3.5 py-2.5">
              <div className="flex min-w-0 items-center gap-2 font-mono text-xs text-[#141413]">
                <span className="select-none text-[#C84B1F]">$</span>
                <span className="truncate">{cliCmd}</span>
              </div>
              <button
                type="button"
                onClick={copyCli}
                className="shrink-0 rounded-md border border-[#DCD8CF] bg-white px-2 py-1 font-mono text-[10px] font-medium text-[#57554F] transition-colors hover:bg-[#F2F0EA] hover:text-[#141413]"
              >
                {copiedCli ? "Copied" : "Copy"}
              </button>
            </div>
          </div>

          {/* Right: Live Interactive Localization Diff Card */}
          <div className="min-w-0 lg:col-span-5">
            <div className="overflow-hidden rounded-xl border border-[#262522] bg-[#161614] text-[#F5F4F0] shadow-[0_12px_32px_rgba(20,20,19,0.14)]">
              <div className="flex items-center justify-between border-b border-[#2A2926] px-4 py-2.5">
                <div className="flex items-center gap-2 font-mono text-[11px] text-[#A8A49B]">
                  <span className="h-2 w-2 rounded-full bg-[#D45224]" />
                  locales/en.json → locales/{previewLang}.json
                </div>
                <span className="rounded bg-[#252420] px-2 py-0.5 font-mono text-[10px] text-[#D8D4CA] tabular-nums">
                  {activeSample.chrf} chrF
                </span>
              </div>

              {/* Language selector strip */}
              <div className="flex flex-wrap gap-1 border-b border-[#2A2926] bg-[#1C1B18] px-3 py-2">
                {INDIC_LANGUAGES.map((l) => {
                  const active = previewLang === l.code;
                  return (
                    <button
                      key={l.code}
                      type="button"
                      onClick={() => setPreviewLang(l.code as PreviewLang)}
                      className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
                        active
                          ? "bg-[#D45224] text-white"
                          : "text-[#A8A49B] hover:bg-[#282723] hover:text-white"
                      }`}
                    >
                      {l.native}
                    </button>
                  );
                })}
              </div>

              {/* Diff rows */}
              <div className="space-y-3 p-4 text-xs">
                <div className="rounded-lg border border-[#2B2A26] bg-[#1D1C19] p-3">
                  <div className="font-mono text-[10px] uppercase tracking-wider text-[#8C887F]">checkout.pay_upi</div>
                  <div className="mt-1 text-[11px] text-[#9E9A90]">Pay ₹&#123;&#123;amount&#125;&#125; via UPI</div>
                  <div className="mt-1.5 text-[13px] font-medium leading-relaxed text-[#FAFAF8]">
                    {renderHighlightedTokens(activeSample.pay)}
                  </div>
                </div>

                <div className="rounded-lg border border-[#2B2A26] bg-[#1D1C19] p-3">
                  <div className="font-mono text-[10px] uppercase tracking-wider text-[#8C887F]">auth.otp_sent</div>
                  <div className="mt-1 text-[11px] text-[#9E9A90]">6-digit OTP sent to &#123;&#123;phone&#125;&#125;</div>
                  <div className="mt-1.5 text-[13px] font-medium leading-relaxed text-[#FAFAF8]">
                    {renderHighlightedTokens(activeSample.otp)}
                  </div>
                </div>

                <div className="rounded-lg border border-[#2B2A26] bg-[#1D1C19] p-3">
                  <div className="font-mono text-[10px] uppercase tracking-wider text-[#8C887F]">delivery.eta</div>
                  <div className="mt-1 text-[11px] text-[#9E9A90]">Free delivery by &#123;&#123;date&#125;&#125;</div>
                  <div className="mt-1.5 text-[13px] font-medium leading-relaxed text-[#FAFAF8]">
                    {renderHighlightedTokens(activeSample.eta)}
                  </div>
                </div>
              </div>

              {/* Verification telemetry bar */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#2A2926] bg-[#121210] px-4 py-2.5 font-mono text-[10px] text-[#A8A49B]">
                <span className="text-[#6EE7B7]">✓ Placeholders 3/3 locked</span>
                <span>Script: {activeSample.scriptName}</span>
                <span>Glossary: UPI, OTP</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Architectural Metric Strip (Hairline Divided) */}
      <section className="overflow-hidden rounded-2xl border border-[#E6E3DC] bg-white shadow-[0_1px_2px_rgba(20,20,19,0.03)]">
        <div className="grid divide-y divide-[#E6E3DC] sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 lg:divide-x">
          <div className="p-6">
            <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#7C7972]">
              Peak Accuracy
            </div>
            <div className="mt-2 flex items-baseline gap-1.5">
              <span className="text-3xl font-extrabold tracking-[-0.03em] text-[#C84B1F] tabular-nums">73.26</span>
              <span className="font-mono text-xs font-semibold text-[#7C7972]">chrF</span>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-[#57554F]">
              8-model Hybrid Adaption + LoRA MBR (+17.54 over Meta NLLB-200 1.3B; all 6 languages &gt; 70).
            </p>
          </div>

          <div className="p-6">
            <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#7C7972]">
              Safety Guarantee
            </div>
            <div className="mt-2 text-3xl font-extrabold tracking-[-0.03em] text-[#0F6E56] tabular-nums">
              100.0%
            </div>
            <p className="mt-2 text-xs leading-relaxed text-[#57554F]">
              Placeholder &amp; target-script accuracy verified across 300 held-out human strings.
            </p>
          </div>

          <div className="p-6">
            <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#7C7972]">
              Market Reach
            </div>
            <div className="mt-2 flex items-baseline gap-1.5">
              <span className="text-3xl font-extrabold tracking-[-0.03em] text-[#141413] tabular-nums">98%</span>
              <span className="font-mono text-xs font-medium text-[#7C7972]">of 886M</span>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-[#57554F]">
              Indian internet users consume Indic content daily (IAMAI–Kantar 2024).
            </p>
          </div>

          <div className="p-6">
            <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#7C7972]">
              Developer Base
            </div>
            <div className="mt-2 text-3xl font-extrabold tracking-[-0.03em] text-[#141413] tabular-nums">
              21.9M+
            </div>
            <p className="mt-2 text-xs leading-relaxed text-[#57554F]">
              Developers in India shipping apps—mostly English-only by default (GitHub Octoverse 2025).
            </p>
          </div>
        </div>
      </section>

      {/* Pipeline: Numbered Editorial Steps */}
      <section className="space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <div className="font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-[#C84B1F]">
              Architecture
            </div>
            <h2 className="mt-1 text-2xl font-bold tracking-[-0.025em] text-[#141413]">How it works</h2>
          </div>
          <span className="font-mono text-xs text-[#7C7972]">Extract → Adaption MBR → Deterministic Guard → PR</span>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            {
              num: "01",
              step: "Extract & Audit",
              desc: "Parses i18next/next-intl JSON, Flutter .arb (with @key context), Android strings.xml, XLIFF 1.2, or scans raw JSX/TSX.",
            },
            {
              num: "02",
              step: "Adaption MBR + TM",
              desc: "Combines 30k hybrid BM25 few-shot + human-verified fuzzy TM with Adaption multi-model chrF MBR & Adaptive Stack.",
            },
            {
              num: "03",
              step: "Check & Auto-Fix",
              desc: "Enforces placeholder multisets, Indic Unicode script ≥ 60%, glossary terms, ICU plurals, and UI length bounds.",
            },
            {
              num: "04",
              step: "Ship Anywhere",
              desc: "Preview live (+ Pseudo-L10n +35%), download .zip + REPORT.md, open a GitHub PR, or sync via CLI & MCP server.",
            },
          ].map((item) => (
            <div
              key={item.num}
              className="flex flex-col justify-between rounded-xl border border-[#E6E3DC] bg-white p-5 transition-colors hover:border-[#CFCBC1]"
            >
              <div>
                <div className="font-mono text-xs font-bold text-[#C84B1F]">{item.num}</div>
                <h3 className="mt-2 text-sm font-bold text-[#141413]">{item.step}</h3>
                <p className="mt-2 text-xs leading-relaxed text-[#57554F]">{item.desc}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Capabilities Matrix (Hairline Grid) */}
      <section className="space-y-4">
        <div>
          <div className="font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-[#7C7972]">
            Engineering Depth
          </div>
          <h2 className="mt-1 text-2xl font-bold tracking-[-0.025em] text-[#141413]">
            Built for real developer workflows
          </h2>
        </div>

        <div className="overflow-hidden rounded-2xl border border-[#E6E3DC] bg-[#E6E3DC]">
          <div className="grid gap-px sm:grid-cols-2 lg:grid-cols-3">
            {[
              {
                tag: "PLACEHOLDERS & ICU",
                title: "Zero runtime format crashes",
                body: "Preserves {{var}}, %1$s, <xliff:g>, HTML tags, and ICU plural blocks verbatim across every script.",
              },
              {
                tag: "CLI & LOCKFILE",
                title: "Diff-aware local & CI sync",
                body: "audit, translate --consensus, incremental sync (.bhashakit-lock.json), scan-code, and pseudoloc.",
              },
              {
                tag: "AI AGENT MCP SERVER",
                title: "Native IDE & coding-agent tool",
                body: "Stdio JSON-RPC 2.0 server exposing audit, extract, translate, and JSX scan directly to OxCode, Cursor & Claude Code.",
              },
              {
                tag: "TRANSLATION MEMORY",
                title: "Human-in-the-loop fuzzy TM",
                body: "Inline review edits persist to SQLite exact + fuzzy TM and automatically steer future runs.",
              },
              {
                tag: "5 ADAPTION SURFACES",
                title: "Deep platform integration",
                body: "Hosted Multi-Model MBR, Adaptive Stack (agentic memory), AutoScientist v1–v3, Retrieval Index & Custom Eval.",
              },
              {
                tag: "PRODUCTION READY",
                title: "Observable & CI verified",
                body: "Docker Compose, /api/metrics, X-Request-Id tracing, thread-safe rate limiting, 45+ pytest & Playwright E2E.",
              },
            ].map((feat) => (
              <div key={feat.tag} className="bg-white p-6">
                <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#C84B1F]">
                  {feat.tag}
                </div>
                <div className="mt-2 text-sm font-bold text-[#141413]">{feat.title}</div>
                <p className="mt-1.5 text-xs leading-relaxed text-[#57554F]">{feat.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <footer className="flex flex-wrap items-center justify-between gap-4 border-t border-[#E6E3DC] pt-6 text-xs text-[#7C7972]">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="font-semibold text-[#141413]">BhashaKit</span>
          <span>·</span>
          <span>Team: car-ui, sricharanreddycheruku, TheOrangeCarXX</span>
        </div>
        <div className="flex items-center gap-4">
          <Link href="/model" className="font-medium text-[#57554F] hover:text-[#141413]">
            Benchmarks
          </Link>
          <a href={REPO_URL} target="_blank" rel="noreferrer" className="font-medium text-[#141413] hover:underline">
            GitHub Repository →
          </a>
        </div>
      </footer>
    </div>
  );
}
