"use client";

import { useEffect } from "react";
import Link from "next/link";
import { API_URL, INDIC_LANGUAGES, REPO_URL } from "@/lib/api";

export default function HomePage() {
  useEffect(() => {
    fetch(`${API_URL}/api/health`).catch(() => {});
  }, []);

  return (
    <div className="space-y-12">
      <section className="rounded-3xl border border-slate-200 bg-white px-6 py-12 text-center shadow-sm sm:px-12">
        <div className="mx-auto max-w-3xl space-y-5">
          <span className="inline-block rounded-full bg-indigo-50 px-3.5 py-1 text-xs font-semibold text-indigo-700">
            Developer Tools &amp; Infra · Powered by 5 Adaption AI Surfaces
          </span>
          <h1 className="text-3xl font-extrabold tracking-tight text-slate-900 sm:text-5xl">
            Make any app speak Bharat
          </h1>
          <p className="text-base text-slate-600 sm:text-lg">
            Paste a GitHub repo, upload i18n files (JSON, Flutter <code>.arb</code>, Android XML, XLIFF), or scan raw JSX/TSX. BhashaKit translates into 6 Indian languages using Adaption multi-model <code>chrF</code> MBR consensus (<strong>73.26 chrF</strong>, <strong>100%</strong> placeholder safe), verifies every string, and opens a ready-to-merge PR.
          </p>

          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <Link
              href="/demo"
              className="rounded-xl bg-indigo-700 px-6 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-800"
            >
              Try the sample app
            </Link>
            <Link
              href="/translate"
              className="rounded-xl border border-slate-300 bg-white px-6 py-3 text-sm font-semibold text-slate-800 transition hover:bg-slate-50"
            >
              Translate your repo
            </Link>
            <Link
              href="/model"
              className="rounded-xl border border-indigo-200 bg-indigo-50 px-5 py-3 text-sm font-semibold text-indigo-800 transition hover:bg-indigo-100"
            >
              21-System Eval &amp; Playground
            </Link>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2 pt-4">
            {INDIC_LANGUAGES.map((l) => (
              <span
                key={l.code}
                className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium text-slate-700"
              >
                {l.native} · {l.name}
              </span>
            ))}
          </div>
        </div>
      </section>

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-indigo-200 bg-indigo-50/40 p-5 shadow-sm">
          <div className="text-3xl font-extrabold text-indigo-700">73.26 chrF</div>
          <p className="mt-1.5 text-xs text-slate-700">
            8-model Hybrid Adaption + LoRA <code>chrF</code> MBR (+17.54 over Meta NLLB-200 1.3B, all 6 langs &gt; 70).
          </p>
        </div>
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-5 shadow-sm">
          <div className="text-3xl font-extrabold text-emerald-700">100.0%</div>
          <p className="mt-1.5 text-xs text-slate-700">
            Placeholder &amp; target-script accuracy verified across 300 held-out human strings.
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="text-3xl font-extrabold text-amber-500">98% of 886M</div>
          <p className="mt-1.5 text-xs text-slate-700">
            Indian internet users consume Indic content (IAMAI–Kantar 2024).
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="text-3xl font-extrabold text-slate-900">21.9M+</div>
          <p className="mt-1.5 text-xs text-slate-700">
            Developers in India shipping apps—mostly English-only by default (GitHub Octoverse 2025).
          </p>
        </div>
      </section>

      <section className="space-y-4">
        <h2 className="text-xl font-bold text-slate-900">How it works</h2>
        <div className="grid gap-4 sm:grid-cols-4">
          {[
            {
              step: "1. Extract & Audit",
              desc: "Parses i18next/next-intl JSON, Flutter .arb (with @key context), Android strings.xml, XLIFF 1.2, or scans raw JSX/TSX.",
            },
            {
              step: "2. Adaption MBR + TM",
              desc: "Combines 30k hybrid BM25 few-shot + human-verified fuzzy TM with Adaption multi-model chrF MBR & Adaptive Stack.",
            },
            {
              step: "3. Check & Auto-Fix",
              desc: "Enforces placeholder multisets, Indic Unicode script >= 60%, glossary terms, ICU plurals, and UI length bounds.",
            },
            {
              step: "4. Ship Anywhere",
              desc: "Preview live (+ Pseudo-L10n +35%), download .zip + REPORT.md, open a GitHub PR, or sync via CLI & MCP server.",
            },
          ].map((item) => (
            <div key={item.step} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="text-sm font-bold text-indigo-700">{item.step}</div>
              <p className="mt-1.5 text-sm text-slate-600">{item.desc}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="text-lg font-bold text-slate-900">Built for real developer workflows</h2>
        <div className="mt-4 grid gap-3 text-sm text-slate-700 sm:grid-cols-2 lg:grid-cols-3">
          <div>• <strong>Placeholders:</strong> <code>{"{{var}}"}</code>, <code>%1$s</code>, <code>&lt;xliff:g&gt;</code>, ICU plurals</div>
          <div>• <strong>CLI &amp; Lockfile:</strong> <code>audit</code>, <code>translate --consensus</code>, diff-aware <code>sync</code>, <code>scan-code</code>, <code>pseudoloc</code></div>
          <div>• <strong>AI Agent MCP Server:</strong> Stdio JSON-RPC 2.0 server for OxCode, Cursor, Claude Code &amp; Antigravity</div>
          <div>• <strong>Human-in-the-Loop TM:</strong> Inline edits save to exact + fuzzy Translation Memory automatically</div>
          <div>• <strong>5 Adaption Surfaces:</strong> Hosted MBR, Adaptive Stack, AutoScientist v1–v3, Retrieval Index &amp; Custom Eval</div>
          <div>• <strong>Production Ready:</strong> Docker Compose, <code>/api/metrics</code>, <code>X-Request-Id</code>, 45+ API tests &amp; Playwright E2E</div>
        </div>
      </section>

      <footer className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-200 pt-6 text-xs text-slate-500">
        <div>BhashaKit · Team: car-ui, sricharanreddycheruku, TheOrangeCarXX</div>
        <a href={REPO_URL} target="_blank" rel="noreferrer" className="font-medium text-indigo-700 hover:underline">
          GitHub Repository
        </a>
      </footer>
    </div>
  );
}
