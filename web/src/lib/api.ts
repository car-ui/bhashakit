export const API_URL = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000").replace(/\/$/, "");
export const REPO_URL = process.env.NEXT_PUBLIC_REPO_URL || "https://github.com/car-ui/bhashakit";
export const DEMO_REPO_URL = "https://github.com/car-ui/bhashakit-demo-shop";
export const RED_PR_URL = process.env.NEXT_PUBLIC_RED_PR_URL || "https://github.com/car-ui/bhashakit-demo-shop/pull/6";
export const GREEN_PR_URL = process.env.NEXT_PUBLIC_GREEN_PR_URL || "https://github.com/car-ui/bhashakit-demo-shop/pull/7";

export interface UnitIO {
  key: string;
  text: string;
  context: string;
  max_len: number | null;
  path: (string | number)[];
  icu: Record<string, unknown> | null;
}

export interface CheckOut {
  name: string;
  ok: boolean;
  severity: "block" | "warn";
  detail: string;
}

export interface MeaningOut {
  reads_as: string;
  verdict: "same" | "different" | "unsure" | "unchecked";
  reason: string;
  checked: boolean;
  model: string;
}

export interface TranslateItemOut {
  key: string;
  translation: string;
  status: "ok" | "fixed" | "flagged" | "cached";
  checks: CheckOut[];
  meaning?: MeaningOut | null;
  source: "tm" | "model" | "fallback" | "source_copy";
  model: string;
  attempts: number;
  confidence?: number;
}

export interface AuditIssueOut {
  kind: string;
  severity: string;
  message: string;
}

export interface AuditOut {
  score: number;
  suggested_glossary: string[];
  issues: AuditIssueOut[];
}

export interface ExtractResponse {
  format: "json" | "android" | "xliff" | "arb";
  file_path: string;
  units: UnitIO[];
  warnings: string[];
  count: number;
  repo?: string;
  audit?: AuditOut | null;
}

export interface RepoCandidate {
  path: string;
  format: "json" | "android" | "xliff" | "arb";
  size: number;
}

export const INDIC_LANGUAGES = [
  { code: "hi", name: "Hindi", native: "हिन्दी" },
  { code: "bn", name: "Bengali", native: "বাংলা" },
  { code: "mr", name: "Marathi", native: "मराठी" },
  { code: "te", name: "Telugu", native: "తెలుగు" },
  { code: "ta", name: "Tamil", native: "தமிழ்" },
  { code: "kn", name: "Kannada", native: "ಕನ್ನಡ" },
] as const;

export class ApiError extends Error {
  code: string;
  status: number;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function postJson<T>(path: string, body: unknown, signal?: AbortSignal): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(res.status, data.error || "api_error", data.message || `Request failed (${res.status})`);
  }
  return data as T;
}

export async function getSample(): Promise<{ filename: string; content: string }> {
  const res = await fetch(`${API_URL}/api/sample`);
  if (!res.ok) throw new ApiError(res.status, "sample_error", "Could not fetch sample");
  return res.json();
}

export async function extractFile(filename: string, content: string): Promise<ExtractResponse> {
  return postJson<ExtractResponse>("/api/extract", { filename, content });
}

export async function scanRepo(repoUrl: string): Promise<{ repo: string; branch: string; candidates: RepoCandidate[] }> {
  return postJson("/api/repo/scan", { repo_url: repoUrl });
}

export async function extractRepoFile(repoUrl: string, path: string): Promise<ExtractResponse> {
  return postJson("/api/repo/extract", { repo_url: repoUrl, path });
}

export async function translateBatchApi(
  lang: string,
  units: UnitIO[],
  glossary: string[],
  mode: "sample" | "real",
  signal?: AbortSignal,
  consensus = false,
): Promise<{ lang: string; results: TranslateItemOut[]; usage: Record<string, number>; model: string }> {
  return postJson("/api/translate", { lang, units, glossary, mode, consensus }, signal);
}

export async function buildOutputsApi(
  format: "json" | "android" | "xliff" | "arb",
  file_path: string,
  original_content: string,
  translations: Record<string, Record<string, string>>,
  stats?: Record<string, unknown>,
  flagged_keys?: Record<string, string[]>,
): Promise<{ files: { path: string; content: string }[]; report_md: string }> {
  return postJson("/api/build", { format, file_path, original_content, translations, stats, flagged_keys });
}

export async function openSamplePrApi(
  translations: Record<string, Record<string, string>>,
  report_md: string,
): Promise<{ pr_url: string; branch: string }> {
  return postJson("/api/pr", { translations, report_md });
}

export async function getTmStatsApi(): Promise<{ total: number; by_language: Record<string, number> }> {
  const res = await fetch(`${API_URL}/api/tm/stats`);
  if (!res.ok) throw new ApiError(res.status, "tm_error", "Could not fetch TM stats");
  return res.json();
}

export async function saveTmFeedbackApi(
  lang: string,
  source_text: string,
  translation: string,
  context = "text",
  glossary: string[] = [],
): Promise<{ saved: boolean; tm_stats: { total: number; by_language: Record<string, number> } }> {
  return postJson("/api/tm/feedback", { lang, source_text, translation, context, glossary });
}

export async function scanCodeApi(
  filename: string,
  content: string,
): Promise<{
  file: string;
  count: number;
  findings: { line: number; kind: string; text: string; suggested_key: string }[];
  suggested_en_json: Record<string, string>;
}> {
  return postJson("/api/scan-code", { filename, content });
}

export interface CheckApiResponse {
  ok: boolean;
  status: "ok" | "warn" | "flagged";
  confidence: number;
  masked_source: string;
  tokens: string[];
  checks: CheckOut[];
  meaning?: MeaningOut | null;
}

export async function checkTranslationApi(
  lang: string,
  source_text: string,
  translation: string,
  glossary: string[] = [],
  max_len: number | null = null,
  signal?: AbortSignal,
  check_meaning = true,
  use_adaptive_stack = false,
): Promise<CheckApiResponse> {
  return postJson<CheckApiResponse>(
    "/api/check",
    { lang, source_text, translation, glossary, max_len, check_meaning, use_adaptive_stack },
    signal,
  );
}

export interface PRFinding {
  file: string;
  source_file: string;
  line: number;
  lang: string;
  key: string;
  english: string;
  translation: string;
  status: "blocked" | "missing" | "warn" | "passed";
  confidence: number;
  meaning?: MeaningOut | null;
  checks: CheckOut[];
  suggested_fix?: string | null;
  suggested_fix_verified?: boolean;
}

export interface CheckPRResponse {
  repo: string;
  pr_number: number;
  pr_url: string;
  pr_title: string;
  pr_state: string;
  verdict: "blocked" | "warn" | "passed";
  summary: {
    files_checked: number;
    strings_checked: number;
    blocked: number;
    warnings: number;
    passed: number;
    skipped_files?: { file: string; reason: string }[];
    truncated?: boolean;
    unchecked_strings?: number;
  };
  files: { file: string; source_file: string; lang: string; checked: number; blocked: number; warnings: number }[];
  findings: PRFinding[];
  sarif_json?: Record<string, unknown>;
  markdown_report?: string;
}

export async function checkPrApi(
  pr_url: string,
  glossary: string[] = ["UPI", "OTP"],
  suggest_fixes = true,
): Promise<CheckPRResponse> {
  return postJson<CheckPRResponse>("/api/check-pr", { pr_url, glossary, suggest_fixes });
}

export interface CheckPairResponse {
  source_file: string;
  target_file: string;
  format: "json" | "arb" | "android" | "xliff";
  lang: string;
  verdict: "blocked" | "warn" | "passed";
  summary: {
    strings_checked: number;
    blocked: number;
    missing: number;
    warnings: number;
    passed: number;
    fixes_verified: number;
    truncated: boolean;
    total_source_strings: number;
  };
  findings: PRFinding[];
  sarif_json: Record<string, unknown>;
  markdown_report: string;
  fixed_target_content?: string | null;
}

export async function checkPairApi(params: {
  source_filename: string;
  source_content: string;
  target_filename: string;
  target_content: string;
  lang: string;
  glossary?: string[];
  suggest_fixes?: boolean;
  check_meaning?: boolean;
}): Promise<CheckPairResponse> {
  return postJson<CheckPairResponse>("/api/check-pair", {
    glossary: ["UPI", "OTP"],
    suggest_fixes: true,
    check_meaning: true,
    ...params,
  });
}
