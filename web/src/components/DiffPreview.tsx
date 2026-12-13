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
  const lineCount = activeTab.content.split("\n").length;

  const handleCopy = async () => {
    await navigator.clipboard.writeText(activeTab.content).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="overflow-hidden rounded-2xl border border-[#262522] bg-[#161614] text-[#F5F4F0] shadow-[0_8px_24px_rgba(20,20,19,0.12)]">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#2A2926] px-5 py-3.5">
        <div>
          <h3 className="text-sm font-bold text-white">Generated Locale Files &amp; Report Preview</h3>
          <p className="text-xs text-[#9E9A90]">Inspect the exact artifacts included in your language pack or GitHub PR.</p>
        </div>
        <div className="flex items-center gap-2">
          <span className="font-mono text-[11px] text-[#8C887F] tabular-nums">{lineCount} lines</span>
          <button
            type="button"
            onClick={handleCopy}
            className="rounded-lg border border-[#383631] bg-[#22211E] px-3 py-1 font-mono text-[11px] font-medium text-[#E6E3DC] transition-colors hover:border-[#55524B] hover:bg-[#2C2B27]"
          >
            {copied ? "Copied" : "Copy file"}
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5 border-b border-[#2A2926] bg-[#1C1B18] px-4 py-2">
        {allTabs.map((t) => (
          <button
            key={t.path}
            type="button"
            onClick={() => setActivePath(t.path)}
            className={`rounded-md px-2.5 py-1 font-mono text-[11px] font-medium transition-colors ${
              activeTab.path === t.path
                ? "bg-[#D45224] text-white"
                : "text-[#A8A49B] hover:bg-[#282723] hover:text-white"
            }`}
          >
            {t.path}
          </button>
        ))}
      </div>

      <pre className="max-h-72 overflow-auto p-4 font-mono text-[11px] leading-relaxed text-[#E6E3DC]">
        {activeTab.content.slice(0, 6000)}
        {activeTab.content.length > 6000 ? "\n... (truncated in preview)" : ""}
      </pre>
    </div>
  );
}
