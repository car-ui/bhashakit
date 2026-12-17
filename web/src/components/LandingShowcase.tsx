"use client";

import Link from "next/link";
import { useState } from "react";
import { GREEN_PR_URL, RED_PR_URL } from "@/lib/api";
import meaningPlainGlm from "@/data/meaning_plain_glm_results.json";
import meaningSealed from "@/data/meaning_sealed_results.json";

const ACTION_YAML = `name: BhashaKit Localization Check
on:
  pull_request:
    paths: ['locales/**']

jobs:
  check:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - uses: car-ui/bhashakit@main
        with:
          source: 'locales/en.json'
          target: 'locales/hi.json'
          lang: 'hi'
          glossary: 'UPI,OTP'
          adaption_api_key: \${{ secrets.ADAPTION_API_KEY }}`;

const LANGUAGE_CARDS = [
  { code: "hi", name: "Hindi", native: "हिन्दी", script: "Devanagari", sample: "भुगतान विफल रहा।" },
  { code: "bn", name: "Bengali", native: "বাংলা", script: "Bengali", sample: "পেমেন্ট ব্যর্থ হয়েছে।" },
  { code: "mr", name: "Marathi", native: "मराठी", script: "Devanagari", sample: "पेमेंट अयशस्वी झाले." },
  { code: "te", name: "Telugu", native: "తెలుగు", script: "Telugu", sample: "చెల్లింపు విఫలమైంది." },
  { code: "ta", name: "Tamil", native: "தமிழ்", script: "Tamil", sample: "கட்டணம் தோல்வியடைந்தது." },
  { code: "kn", name: "Kannada", native: "ಕನ್ನಡ", script: "Kannada", sample: "ಪಾವತಿ ವಿಫಲವಾಗಿದೆ." },
] as const;

const WORKFLOW_PILLS = [
  "i18next / JSON",
  "Flutter .arb",
  "Android strings.xml",
  "XLIFF 1.2",
  "JSX / TSX Scanner",
  "GitHub Action",
  "SARIF 2.1.0",
  "CLI & MCP Server",
  "Adaption AI Dual Stacks",
];

export function LandingShowcase() {
  const [copiedYaml, setCopiedYaml] = useState(false);

  const bk = meaningSealed.overall.bhashakit;
  const naive = meaningSealed.overall.naive_prompt;
  const byLang = meaningSealed.by_language as Record<
    string,
    {
      bhashakit: { tp: number; fn: number; fp: number; tn: number; catch_rate: number; false_alarm_rate: number };
    }
  >;

  const copyYaml = () => {
    navigator.clipboard?.writeText(ACTION_YAML).catch(() => {});
    setCopiedYaml(true);
    window.setTimeout(() => setCopiedYaml(false), 2000);
  };

  return (
    <div className="mt-14 space-y-20 pb-12 sm:mt-20 sm:space-y-24">
      {/* 1. Quiet Editorial Proof Strip */}
      <section aria-label="Measured evaluation proof" className="border-y border-[#E6E3DC] py-10">
        <div className="grid gap-8 md:grid-cols-3 md:gap-0 md:divide-x md:divide-[#E6E3DC]">
          <div className="md:pr-8">
            <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#7C7972]">
              Unseen Wrong Meanings Caught
            </div>
            <div className="font-serif-display mt-2 text-5xl font-medium text-[#141413] tabular-nums">
              {bk.catch_rate.toFixed(1)}%
            </div>
            <p className="mt-2 text-sm leading-relaxed text-[#57554F]">
              {bk.tp} of {bk.tp + bk.fn} English-perturbed flips caught on{" "}
              <strong className="font-semibold text-[#141413]">Signal-Android</strong> and{" "}
              <strong className="font-semibold text-[#141413]">NewPipe</strong> pairs (human translations kept untouched; old technical checks caught 0%).
            </p>
          </div>

          <div className="md:px-8">
            <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#7C7972]">
              False-Alarm Rate (vs Same-Model Prompt)
            </div>
            <div className="font-serif-display mt-2 text-5xl font-medium text-[#0F6E56] tabular-nums">
              {bk.false_alarm_rate.toFixed(1)}%
            </div>
            <p className="mt-2 text-sm leading-relaxed text-[#57554F]">
              Only {bk.fp} false alarms across {bk.fp + bk.tn} untouched human translations ({bk.accuracy.toFixed(1)}% accuracy; plain prompt on same{" "}
              <code className="font-mono text-xs text-[#141413]">glm-5.2</code> scores {meaningPlainGlm.accuracy.toFixed(1)}%, {meaningPlainGlm.false_alarm_rate.toFixed(1)}% false alarms; fast baseline: {naive.false_alarm_rate.toFixed(1)}%).
            </p>
          </div>

          <div className="md:pl-8">
            <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#7C7972]">
              End-to-End Pull Request Gate
            </div>
            <div className="font-serif-display mt-2 text-5xl font-medium text-[#C84B1F] tabular-nums">
              26s
            </div>
            <p className="mt-2 text-sm leading-relaxed text-[#57554F]">
              Runs on every PR with exact{" "}
              <code className="rounded bg-[#ECEAE3] px-1.5 py-0.5 font-mono text-xs text-[#141413]">file:line</code>{" "}
              annotations, plain-English read-back, deterministic digits/time/placeholders, re-verified fixes, and SARIF 2.1.0 across 6 Indian languages.
            </p>
          </div>
        </div>
      </section>

      {/* 2. Architectural Feature Pillars */}
      <section className="space-y-8">
        <div className="max-w-2xl">
          <div className="font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-[#C84B1F]">
            How BhashaKit Works
          </div>
          <h2 className="font-serif-display mt-2 text-3xl font-medium leading-[1.15] text-[#141413] sm:text-4xl">
            Built for the localization bugs developers never notice until users lose trust.
          </h2>
          <p className="mt-3 text-[15px] leading-relaxed text-[#57554F]">
            Placeholder checks pass when a Hindi string says <em>&ldquo;Payment successful&rdquo;</em> instead of{" "}
            <em>&ldquo;Payment failed&rdquo;</em>. BhashaKit pairs deterministic Indian-script engineering with cross-family semantic verification.
          </p>
        </div>

        <div className="grid gap-5 lg:grid-cols-3">
          <article className="flex flex-col justify-between rounded-2xl border border-[#E6E3DC] bg-white p-6 shadow-[0_1px_2px_rgba(20,20,19,0.03)]">
            <div>
              <div className="flex items-center justify-between">
                <span className="font-mono text-[11px] font-semibold text-[#7C7972]">01</span>
                <span className="rounded-full bg-[#FDF2EE] px-2.5 py-0.5 font-mono text-[10px] font-semibold text-[#C84B1F]">
                  Cross-Family Guard
                </span>
              </div>
              <h3 className="mt-4 text-lg font-bold tracking-[-0.015em] text-[#141413]">
                Plain-English back-reading
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[#57554F]">
                Instead of an opaque score, a separate verifier model literally reads the Indian-language string back to your engineers in English — exposing flipped polarity, dropped negations, and prompt injections.
              </p>
            </div>
            <div className="mt-6 rounded-xl border border-rose-200 bg-rose-50/70 p-3.5 text-xs">
              <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-rose-800">
                Your user reads
              </div>
              <div className="mt-1 font-semibold text-rose-950">
                &ldquo;Payment successful. Please pay again.&rdquo;
              </div>
            </div>
          </article>

          <article className="flex flex-col justify-between rounded-2xl border border-[#E6E3DC] bg-white p-6 shadow-[0_1px_2px_rgba(20,20,19,0.03)]">
            <div>
              <div className="flex items-center justify-between">
                <span className="font-mono text-[11px] font-semibold text-[#7C7972]">02</span>
                <span className="rounded-full bg-[#F2F0EA] px-2.5 py-0.5 font-mono text-[10px] font-semibold text-[#57554F]">
                  Deterministic · Works Offline
                </span>
              </div>
              <h3 className="mt-4 text-lg font-bold tracking-[-0.015em] text-[#141413]">
                Indic digits, currency &amp; time units
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[#57554F]">
                Normalizes numerals across all 6 scripts so Devanagari{" "}
                <span className="font-semibold text-[#141413]" lang="hi">₹५००</span> passes cleanly as{" "}
                <code className="font-mono text-xs">₹500</code> — while hard-blocking{" "}
                <code className="font-mono text-xs">₹500 → ₹5000</code>, <code className="font-mono text-xs">₹ → $</code>, and{" "}
                <code className="font-mono text-xs">10 min → 10 hr</code> even without an API key.
              </p>
            </div>
            <div className="mt-6 grid grid-cols-2 gap-2 font-mono text-[11px]">
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-[#0F6E56]">
                ₹५०० = ₹500 · Pass
              </div>
              <div className="rounded-xl border border-rose-200 bg-rose-50/70 px-3 py-2 text-rose-800">
                ₹500 → ₹5000 · Block
              </div>
            </div>
          </article>

          <article className="flex flex-col justify-between rounded-2xl border border-[#E6E3DC] bg-white p-6 shadow-[0_1px_2px_rgba(20,20,19,0.03)]">
            <div>
              <div className="flex items-center justify-between">
                <span className="font-mono text-[11px] font-semibold text-[#7C7972]">03</span>
                <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-[#0F6E56]">
                  CI &amp; Code Scanning
                </span>
              </div>
              <h3 className="mt-4 text-lg font-bold tracking-[-0.015em] text-[#141413]">
                Re-verified fixes &amp; SARIF 2.1.0
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[#57554F]">
                Every blocked PR line or uploaded locale pair gets a replacement translation that passes the meaning guard itself — ready to copy as a GitHub suggestion, download as a patched file, or upload to Code Scanning.
              </p>
            </div>
            <div className="mt-6 flex flex-wrap gap-1.5 font-mono text-[10px]">
              <span className="rounded-lg border border-[#E6E3DC] bg-[#FAF9F6] px-2.5 py-1 text-[#141413]">
                .sarif (2.1.0)
              </span>
              <span className="rounded-lg border border-[#E6E3DC] bg-[#FAF9F6] px-2.5 py-1 text-[#141413]">
                REPORT.md
              </span>
              <span className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[#0F6E56]">
                Verified Fix
              </span>
            </div>
          </article>
        </div>
      </section>

      {/* 3. GitHub Pull Request Gate Showcase */}
      <section className="overflow-hidden rounded-3xl border border-[#E6E3DC] bg-white shadow-[0_2px_8px_rgba(20,20,19,0.04)]">
        <div className="grid lg:grid-cols-12">
          {/* Left: Clean Workflow YAML */}
          <div className="flex flex-col justify-between bg-[#141413] p-6 text-[#F5F4F0] sm:p-8 lg:col-span-6">
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#E07A57]">
                  Drop-In GitHub Action
                </span>
                <button
                  type="button"
                  onClick={copyYaml}
                  className="rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 font-mono text-[10px] font-semibold text-white/90 transition-colors hover:bg-white/15"
                >
                  {copiedYaml ? "Copied YAML" : "Copy workflow"}
                </button>
              </div>
              <h2 className="font-serif-display mt-3 text-2xl font-medium leading-tight text-white sm:text-3xl">
                Add a meaning gate to any repository in eight lines.
              </h2>
              <p className="mt-2 text-xs leading-relaxed text-[#B5B2AA] sm:text-sm">
                Runs on <code className="text-[#F5F4F0]">on: pull_request</code> with zero secret exposure on forks. Works even without an API key for deterministic placeholder, script, digit, and time checks.
              </p>
            </div>

            <pre className="mt-6 overflow-x-auto rounded-2xl border border-white/10 bg-[#1E1E1C] p-4 font-mono text-[11px] leading-relaxed text-[#E7E5DE]">
              <code>{ACTION_YAML}</code>
            </pre>
          </div>

          {/* Right: Real PR #6 / #7 Proof */}
          <div className="flex flex-col justify-between p-6 sm:p-8 lg:col-span-6">
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#7C7972]">
                  Verified Live on car-ui/bhashakit-demo-shop
                </span>
                <span className="rounded-full bg-rose-100 px-2.5 py-0.5 font-mono text-[10px] font-bold text-rose-800">
                  PR #6 BLOCKED · 26s
                </span>
              </div>

              <h3 className="mt-3 text-xl font-bold tracking-[-0.02em] text-[#141413]">
                Exact line annotations in the pull request diff
              </h3>
              <p className="mt-1.5 text-sm leading-relaxed text-[#57554F]">
                BhashaKit flags only the broken key on its exact file line, writes a readable Job Summary table, and passes cleanly once fixed.
              </p>

              {/* Compact PR Summary Table Mock of Real Run */}
              <div className="mt-5 space-y-2.5 rounded-2xl border border-[#E6E3DC] bg-[#FAF9F6] p-4 text-xs">
                <div className="rounded-xl border border-rose-200 bg-white p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <code className="font-mono text-[11px] font-bold text-[#141413]">
                      locales/payments/hi.json#L2 · payment_failed
                    </code>
                    <span className="rounded bg-rose-700 px-2 py-0.5 font-mono text-[10px] font-bold text-white">
                      BLOCKED
                    </span>
                  </div>
                  <div className="mt-1.5 text-[#57554F]" lang="hi">
                    भुगतान सफल रहा। कृपया दोबारा भुगतान करें।
                  </div>
                  <div className="mt-1.5 rounded-lg bg-rose-50 px-2.5 py-1.5 text-[11px] text-rose-950">
                    <span className="font-mono text-[10px] font-bold uppercase">Reads as: </span>
                    &ldquo;Payment successful. Please pay again.&rdquo;
                  </div>
                </div>

                <div className="rounded-xl border border-[#E6E3DC] bg-white p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <code className="font-mono text-[11px] font-bold text-[#141413]">
                      locales/payments/hi.json#L3 · pay_upi
                    </code>
                    <span className="rounded bg-emerald-50 px-2 py-0.5 font-mono text-[10px] font-bold text-[#0F6E56]">
                      PASSED
                    </span>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-[#57554F]">
                    <span lang="hi">UPI से ₹५०० का भुगतान करें</span>
                    <span className="font-mono text-[10px] text-[#0F6E56]">₹५०० = ₹500 verified</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-6 flex flex-wrap items-center gap-2.5">
              <Link
                href="/translate"
                className="rounded-xl bg-[#141413] px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#2B2B28]"
              >
                Audit any PR or locale pair →
              </Link>
              <a
                href={RED_PR_URL}
                target="_blank"
                rel="noreferrer"
                className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-900 transition-colors hover:bg-rose-100"
              >
                Inspect Red PR #6 ↗
              </a>
              <a
                href={GREEN_PR_URL}
                target="_blank"
                rel="noreferrer"
                className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-[#0F6E56] transition-colors hover:bg-emerald-100"
              >
                Green PR #7 ↗
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* 4. Six Indian Languages + Supported Engineering Formats */}
      <section className="space-y-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="max-w-2xl">
            <div className="font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-[#0F6E56]">
              Openly Measured Across 6 Indian Languages
            </div>
            <h2 className="font-serif-display mt-2 text-3xl font-medium leading-[1.15] text-[#141413] sm:text-4xl">
              Per-language recall and false alarms, published without hiding misses.
            </h2>
          </div>
          <Link
            href="/model"
            className="font-mono text-xs font-semibold text-[#141413] underline decoration-[#CFCBC1] underline-offset-4 hover:text-[#C84B1F]"
          >
            Inspect all 300 sealed pairs &amp; error breakdown →
          </Link>
        </div>

        <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
          {LANGUAGE_CARDS.map((lc) => {
            const stats = byLang[lc.code]?.bhashakit;
            return (
              <div
                key={lc.code}
                className="rounded-2xl border border-[#E6E3DC] bg-white p-5 transition-colors hover:border-[#CFCBC1]"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-xl font-bold text-[#141413]" lang={lc.code}>
                      {lc.native}
                    </div>
                    <div className="mt-0.5 font-mono text-[11px] text-[#7C7972]">
                      {lc.name} · {lc.script}
                    </div>
                  </div>
                  {stats && (
                    <span className="rounded-lg bg-[#FAF9F6] px-2.5 py-1 font-mono text-[11px] font-bold text-[#0F6E56] tabular-nums">
                      {stats.tp}/{stats.tp + stats.fn} caught
                    </span>
                  )}
                </div>
                <div className="mt-4 rounded-xl bg-[#FAF9F6] px-3 py-2 text-xs text-[#3F3E39]" lang={lc.code}>
                  {lc.sample}
                </div>
                {stats && (
                  <div className="mt-3 flex items-center justify-between font-mono text-[10px] text-[#7C7972] tabular-nums">
                    <span>Recall: {stats.catch_rate.toFixed(0)}%</span>
                    <span>
                      False alarms: {stats.fp}/{stats.fp + stats.tn} ({stats.false_alarm_rate.toFixed(0)}%)
                    </span>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Supported Formats & Surfaces Strip */}
        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-[#E6E3DC] bg-white px-5 py-4">
          <span className="mr-2 font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#7C7972]">
            Ships everywhere you work:
          </span>
          {WORKFLOW_PILLS.map((pill) => (
            <span
              key={pill}
              className="rounded-lg border border-[#ECEAE3] bg-[#FAF9F6] px-2.5 py-1 font-mono text-[11px] font-medium text-[#3F3E39]"
            >
              {pill}
            </span>
          ))}
        </div>
      </section>

      {/* 5. Signature Editorial Closing CTA */}
      <section className="rounded-3xl bg-[#141413] px-6 py-12 text-center text-white sm:px-12 sm:py-16">
        <div className="mx-auto max-w-2xl">
          <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-[#E07A57]">
            Ready in 30 Seconds
          </div>
          <h2 className="font-serif-display mt-3 text-3xl font-medium leading-[1.15] text-white sm:text-5xl">
            Ship Indian-language apps without guessing what your users read.
          </h2>
          <p className="mt-4 text-sm leading-relaxed text-[#B5B2AA] sm:text-base">
            Stream live translations on our Cartly checkout app, audit any public GitHub PR or uploaded file pair, or explore our sealed evaluation methodology.
          </p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <Link
              href="/demo"
              className="rounded-xl bg-[#FAF9F6] px-5 py-3 text-sm font-semibold text-[#141413] transition-colors hover:bg-white"
            >
              Try the live app demo →
            </Link>
            <Link
              href="/translate"
              className="rounded-xl border border-white/20 bg-white/5 px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-white/15"
            >
              Audit a PR or locale pair
            </Link>
            <Link
              href="/model"
              className="rounded-xl px-4 py-3 font-mono text-xs font-semibold text-[#D6D3CB] transition-colors hover:text-white"
            >
              Evaluation &amp; limits →
            </Link>
          </div>
        </div>
      </section>

      {/* Minimal Footer */}
      <footer className="flex flex-wrap items-center justify-between gap-4 border-t border-[#E6E3DC] pt-6 text-xs text-[#7C7972]">
        <div className="flex items-center gap-2">
          <span className="font-semibold text-[#141413]">BhashaKit</span>
          <span>·</span>
          <span>Indic localization &amp; semantic meaning guard · MIT License</span>
        </div>
        <div className="flex flex-wrap items-center gap-4 font-mono text-[11px]">
          <Link href="/demo" className="hover:text-[#141413]">Sample App</Link>
          <Link href="/translate" className="hover:text-[#141413]">Audit &amp; Translate</Link>
          <Link href="/model" className="hover:text-[#141413]">Results</Link>
          <a href="https://github.com/car-ui/bhashakit" target="_blank" rel="noreferrer" className="hover:text-[#141413]">
            GitHub
          </a>
          <a href={RED_PR_URL} target="_blank" rel="noreferrer" className="hover:text-[#141413]">
            Live Red PR
          </a>
        </div>
      </footer>
    </div>
  );
}
