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
            Developer Tools &amp; Infra · Powered by Adaption
          </span>
          <h1 className="text-3xl font-extrabold tracking-tight text-slate-900 sm:text-5xl">
            Make any app speak Bharat
          </h1>
          <p className="text-base text-slate-600 sm:text-lg">
            Paste a GitHub repo or upload your English strings file. BhashaKit extracts UI strings, translates them into 6 Indian languages with placeholder protection, verifies every string, and opens a ready-to-merge Pull Request.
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

      <section className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="text-3xl font-extrabold text-indigo-700">98% of 886M</div>
          <p className="mt-2 text-sm text-slate-700">Indian internet users accessed content in Indic languages in 2024.</p>
          <p className="mt-2 text-xs text-slate-400">Source: IAMAI–Kantar, Internet in India 2024</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="text-3xl font-extrabold text-amber-500">57%</div>
          <p className="mt-2 text-sm text-slate-700">of urban Indian users prefer consuming digital content in Indic languages.</p>
          <p className="mt-2 text-xs text-slate-400">Source: IAMAI–Kantar, Internet in India 2024</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="text-3xl font-extrabold text-slate-900">21.9M+</div>
          <p className="mt-2 text-sm text-slate-700">developers in India building apps—most shipping English-only by default.</p>
          <p className="mt-2 text-xs text-slate-400">Source: GitHub Octoverse 2025</p>
        </div>
      </section>

      <section className="space-y-4">
        <h2 className="text-xl font-bold text-slate-900">How it works</h2>
        <div className="grid gap-4 sm:grid-cols-4">
          {[
            { step: "1. Extract", desc: "Parses i18next, next-intl ICU JSON, or Android strings.xml while preserving keys and context." },
            { step: "2. Translate", desc: "Uses Adaption AI + BM25 few-shot examples from real open-source Indian apps." },
            { step: "3. Check & Fix", desc: "Verifies placeholders, target script, glossary terms, newlines, and button length." },
            { step: "4. Ship", desc: "Preview live in a phone frame, download a zip pack, or open a GitHub PR." },
          ].map((item) => (
            <div key={item.step} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="text-sm font-bold text-indigo-700">{item.step}</div>
              <p className="mt-1.5 text-sm text-slate-600">{item.desc}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="text-lg font-bold text-slate-900">What it checks automatically</h2>
        <div className="mt-4 grid gap-3 text-sm text-slate-700 sm:grid-cols-2 lg:grid-cols-3">
          <div>• <strong>Placeholders:</strong> <code>{"{{var}}"}</code>, <code>%1$s</code>, <code>&lt;xliff:g&gt;</code>, HTML/Trans tags</div>
          <div>• <strong>Script purity:</strong> ≥60% target Indic Unicode range</div>
          <div>• <strong>Glossary terms:</strong> Keeps UPI, OTP, and brand names intact</div>
          <div>• <strong>Not untranslated:</strong> Flags accidental English pass-throughs</div>
          <div>• <strong>Line breaks:</strong> Preserves exact <code>\n</code> structure</div>
          <div>• <strong>UI fit:</strong> Auto-shortens buttons, titles, and labels that overflow</div>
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
