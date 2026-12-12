import { TranslateItemOut, UnitIO, translateBatchApi } from "./api";

export interface LangProgress {
  lang: string;
  total: number;
  done: number;
  placeholdersSafe: number;
  fixed: number;
  flagged: number;
  cached: number;
  tooLong: number;
  model: string;
  usedCacheFallback: boolean;
  isPrecomputed: boolean;
  results: TranslateItemOut[];
}

function flattenJson(obj: unknown, prefix = ""): Record<string, string> {
  const out: Record<string, string> = {};
  if (typeof obj === "string") {
    out[prefix] = obj;
  } else if (Array.isArray(obj)) {
    obj.forEach((item, idx) => {
      Object.assign(out, flattenJson(item, `${prefix}[${idx}]`));
    });
  } else if (obj && typeof obj === "object") {
    for (const [k, v] of Object.entries(obj)) {
      const next = prefix ? `${prefix}.${k}` : k;
      Object.assign(out, flattenJson(v, next));
    }
  }
  return out;
}

async function fetchSampleCache(lang: string): Promise<Record<string, string>> {
  const res = await fetch(`/sample/locales/${lang}.json`);
  if (!res.ok) return {};
  const json = await res.json();
  return flattenJson(json);
}

export async function runSamplePrecomputed(
  units: UnitIO[],
  langs: string[],
  onProgress: (lang: string, progress: LangProgress) => void,
): Promise<Record<string, LangProgress>> {
  const stateMap: Record<string, LangProgress> = {};
  for (const lang of langs) {
    const cachedMap = await fetchSampleCache(lang);
    const results: TranslateItemOut[] = units.map((u) => ({
      key: u.key,
      translation: cachedMap[u.key] || u.text,
      status: "cached",
      checks: [],
      source: "tm",
      model: "precomputed",
      attempts: 0,
      confidence: 75,
    }));
    stateMap[lang] = {
      lang,
      total: units.length,
      done: units.length,
      placeholdersSafe: 0,
      fixed: 0,
      flagged: 0,
      cached: units.length,
      tooLong: 0,
      model: "precomputed",
      usedCacheFallback: false,
      isPrecomputed: true,
      results,
    };
    onProgress(lang, { ...stateMap[lang] });
  }
  return stateMap;
}

async function callWithTimeoutAndRetry(
  lang: string,
  batch: UnitIO[],
  glossary: string[],
  mode: "sample" | "real",
) {
  for (let attempt = 0; attempt < 2; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 40_000);
    try {
      const res = await translateBatchApi(lang, batch, glossary, mode, controller.signal);
      clearTimeout(timer);
      return res;
    } catch (err) {
      clearTimeout(timer);
      if (attempt === 1) throw err;
    }
  }
  throw new Error("Translation batch failed");
}

export async function runTranslation(
  units: UnitIO[],
  langs: string[],
  glossary: string[],
  mode: "sample" | "real",
  onProgress: (lang: string, progress: LangProgress) => void,
): Promise<Record<string, LangProgress>> {
  const startTime = Date.now();
  const stateMap: Record<string, LangProgress> = {};
  for (const lang of langs) {
    stateMap[lang] = {
      lang,
      total: units.length,
      done: 0,
      placeholdersSafe: 0,
      fixed: 0,
      flagged: 0,
      cached: 0,
      tooLong: 0,
      model: "",
      usedCacheFallback: false,
      isPrecomputed: false,
      results: [],
    };
    onProgress(lang, { ...stateMap[lang] });
  }

  const runOneLang = async (lang: string) => {
    const prog = stateMap[lang];
    for (let i = 0; i < units.length; i += 25) {
      if (mode === "sample" && Date.now() - startTime > 60_000) {
        const cachedMap = await fetchSampleCache(lang);
        for (const u of units.slice(i)) {
          prog.results.push({
            key: u.key,
            translation: cachedMap[u.key] || u.text,
            status: "cached",
            checks: [],
            source: "tm",
            model: "cache",
            attempts: 0,
          });
          prog.done += 1;
          prog.cached += 1;
        }
        prog.usedCacheFallback = true;
        onProgress(lang, { ...prog, results: [...prog.results] });
        return;
      }

      const batch = units.slice(i, i + 25);
      try {
        const res = await callWithTimeoutAndRetry(lang, batch, glossary, mode);
        prog.model = res.model;
        for (const item of res.results) {
          prog.results.push(item);
          prog.done += 1;
          if (item.status === "fixed") prog.fixed += 1;
          if (item.status === "flagged") prog.flagged += 1;
          if (item.status === "cached") prog.cached += 1;
          const phCheck = item.checks.find((c) => c.name === "placeholders_ok");
          if (phCheck && phCheck.ok) prog.placeholdersSafe += 1;
          const lenCheck = item.checks.find((c) => c.name === "too_long");
          if (lenCheck && !lenCheck.ok) prog.tooLong += 1;
        }
        onProgress(lang, { ...prog, results: [...prog.results] });
      } catch (err) {
        if (mode === "sample") {
          const cachedMap = await fetchSampleCache(lang);
          for (const u of units.slice(i)) {
            prog.results.push({
              key: u.key,
              translation: cachedMap[u.key] || u.text,
              status: "cached",
              checks: [],
              source: "tm",
              model: "cache",
              attempts: 0,
            });
            prog.done += 1;
            prog.cached += 1;
          }
          prog.usedCacheFallback = true;
          onProgress(lang, { ...prog, results: [...prog.results] });
          return;
        }
        throw err;
      }
    }
  };

  const queue = [...langs];
  const workers = Array.from({ length: Math.min(2, queue.length) }, async () => {
    while (queue.length > 0) {
      const next = queue.shift();
      if (next) await runOneLang(next);
    }
  });
  await Promise.all(workers);
  return stateMap;
}
