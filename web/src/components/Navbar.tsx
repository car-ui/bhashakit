"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { REPO_URL } from "@/lib/api";

const LINKS = [
  { href: "/", label: "Overview", short: "Overview" },
  { href: "/demo", label: "Sample App", short: "Demo" },
  { href: "/translate", label: "Translate Repo", short: "Translate" },
  { href: "/model", label: "Model & Eval", short: "Model & Eval" },
];

function GitHubIcon() {
  return (
    <svg viewBox="0 0 16 16" className="h-3.5 w-3.5 fill-current" aria-hidden="true">
      <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8Z" />
    </svg>
  );
}

export function Navbar() {
  const pathname = usePathname();

  return (
    <header className="sticky top-0 z-30 border-b border-[#E6E3DC] bg-[#F8F7F4]/95 backdrop-blur-md">
      <div className="mx-auto flex max-w-[1380px] flex-col gap-2 px-4 py-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-3 sm:px-6 sm:py-3 lg:px-8 xl:px-10">
        <div className="flex items-center justify-between gap-2">
          <Link href="/" className="group flex shrink-0 items-center gap-2.5 text-[#141413]">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[#141413] shadow-[0_1px_2px_rgba(20,20,19,0.2)] transition-transform duration-150 group-hover:scale-[1.03]">
              <svg viewBox="0 0 64 64" className="h-5 w-5" fill="none" aria-hidden="true">
                <rect x="10" y="12" width="44" height="6" rx="3" fill="#D45224" />
                <path
                  d="M20 24V50M20 36H37C41.5 36 44.5 38.5 44.5 42.8C44.5 47 41.5 50 36.5 50H20"
                  stroke="#FAFAF8"
                  strokeWidth="5.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <circle cx="45.5" cy="26.5" r="3.5" fill="#FAFAF8" />
              </svg>
            </span>
            <div className="flex items-baseline gap-2">
              <span className="text-[15px] font-bold tracking-[-0.02em] text-[#141413]">BhashaKit</span>
              <span className="rounded border border-[#E6E3DC] bg-white px-1.5 py-0.5 font-mono text-[10px] font-medium text-[#7C7972]">
                v2.0
              </span>
            </div>
          </Link>

          {/* Compact GitHub link visible on phone top row */}
          <a
            href={REPO_URL}
            target="_blank"
            rel="noreferrer"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[#DCD8CF] bg-white px-2.5 py-1 text-xs font-medium text-[#141413] shadow-[0_1px_1px_rgba(20,20,19,0.03)] sm:hidden"
          >
            <GitHubIcon />
            GitHub
          </a>
        </div>

        <nav className="grid grid-cols-4 gap-1 sm:flex sm:w-auto sm:items-center sm:gap-1">
          {LINKS.map((item) => {
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`relative flex items-center justify-center whitespace-nowrap rounded-lg px-2 py-1.5 text-center text-[11.5px] font-medium transition-colors sm:px-3 sm:text-[13px] ${
                  active
                    ? "bg-[#141413] text-white"
                    : "text-[#57554F] hover:bg-[#ECEAE3] hover:text-[#141413]"
                }`}
              >
                <span className="sm:hidden">{item.short}</span>
                <span className="hidden sm:inline">{item.label}</span>
              </Link>
            );
          })}
          <span className="mx-1 hidden h-4 w-px bg-[#DFDCD4] sm:inline-block" aria-hidden="true" />
          <a
            href={REPO_URL}
            target="_blank"
            rel="noreferrer"
            className="hidden shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#DCD8CF] bg-white px-3 py-1.5 text-[13px] font-medium text-[#141413] shadow-[0_1px_1px_rgba(20,20,19,0.03)] transition-colors hover:border-[#C5C0B5] hover:bg-[#F2F0EA] sm:inline-flex"
          >
            <GitHubIcon />
            GitHub
          </a>
        </nav>
      </div>
    </header>
  );
}
