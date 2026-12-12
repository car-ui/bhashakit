"use client";

import { useState } from "react";

export function DiffPreview({
  files,
  reportMd,
}: {
  files: { path: string; content: string }[];
  reportMd: string;
}) {
  const allTabs = [...files, { path: "REPORT.md", content: reportMd }];
  const [activePath, setActivePath] = useState<string>(allTabs[0]?.path || "");
  const [copied, setCopied] = useState(false);

  if (allTabs.length === 0) return null;
  const activeTab = allTabs.find((t) => t.path === activePath) || allTabs[0];

  const handleCopy = async () => {
    await navigator.clipboard.writeText(activeTab.content).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-slate-900">Generated Locale Files &amp; Report Preview</h3>
          <p className="text-xs text-slate-500">Inspect the exact files included in your language pack or PR.</p>
        </div>
        <button
          type="button"
          onClick={handleCopy}
          className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          {copied ? "Copied!" : "Copy file"}
        </button>
      </div>

      <div className="mb-2 flex flex-wrap gap-1.5">
        {allTabs.map((t) => (
          <button
            key={t.path}
            type="button"
            onClick={() => setActivePath(t.path)}
            className={`rounded-lg px-2.5 py-1 font-mono text-[11px] font-medium ${
              activeTab.path === t.path
                ? "bg-slate-900 text-white"
                : "border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
            }`}
          >
            {t.path}
          </button>
        ))}
      </div>

      <pre className="max-h-64 overflow-auto rounded-xl bg-slate-950 p-3.5 font-mono text-[11px] leading-relaxed text-emerald-300">
        {activeTab.content.slice(0, 6000)}
        {activeTab.content.length > 6000 ? "\n... (truncated in preview)" : ""}
      </pre>
    </div>
  );
}
