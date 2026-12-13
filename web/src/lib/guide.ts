"use client";

export type GuideStepId = "demo_localized" | "pr_or_pack" | "guard_tested" | "mbr_compared";

export interface GuideStepMeta {
  id: GuideStepId;
  num: string;
  title: string;
  subtitle: string;
  href: string;
  cta: string;
}

export const GUIDE_STEPS: GuideStepMeta[] = [
  {
    id: "demo_localized",
    num: "01",
    title: "Localize Cartly (82 strings)",
    subtitle: "Run the instant demo and toggle Tamil or Pseudo-L10n (+35%).",
    href: "/demo",
    cta: "Open Demo",
  },
  {
    id: "pr_or_pack",
    num: "02",
    title: "Open a live GitHub PR",
    subtitle: "Ship verified locale files directly to car-ui/bhashakit-demo-shop.",
    href: "/demo",
    cta: "Ship PR",
  },
  {
    id: "guard_tested",
    num: "03",
    title: "Try to break the guardrails",
    subtitle: "Test dropped placeholders, Hinglish leaks, and broken ICU plurals.",
    href: "/model#guard-sandbox",
    cta: "Break Guard",
  },
  {
    id: "mbr_compared",
    num: "04",
    title: "Compare Single vs 5-Model MBR",
    subtitle: "Run a live English UI string side-by-side on Adaption AI.",
    href: "/model#playground",
    cta: "Live Test",
  },
];

const STORAGE_KEY = "bhashakit_judge_guide_v1";
const EVENT_NAME = "bhashakit:guide-updated";

export function readGuideProgress(): Record<GuideStepId, boolean> {
  const empty: Record<GuideStepId, boolean> = {
    demo_localized: false,
    pr_or_pack: false,
    guard_tested: false,
    mbr_compared: false,
  };
  if (typeof window === "undefined") return empty;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return empty;
    const parsed = JSON.parse(raw) as Partial<Record<GuideStepId, boolean>>;
    return { ...empty, ...parsed };
  } catch {
    return empty;
  }
}

export function markGuideStep(id: GuideStepId): void {
  if (typeof window === "undefined") return;
  try {
    const cur = readGuideProgress();
    if (cur[id]) return;
    const next = { ...cur, [id]: true };
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    window.dispatchEvent(new CustomEvent(EVENT_NAME, { detail: next }));
  } catch {
    // ignore storage quota errors
  }
}

export function resetGuideProgress(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(STORAGE_KEY);
    window.dispatchEvent(new CustomEvent(EVENT_NAME));
  } catch {
    // ignore
  }
}

export function subscribeGuideProgress(cb: (state: Record<GuideStepId, boolean>) => void): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = () => cb(readGuideProgress());
  window.addEventListener(EVENT_NAME, handler);
  window.addEventListener("storage", handler);
  return () => {
    window.removeEventListener(EVENT_NAME, handler);
    window.removeEventListener("storage", handler);
  };
}
