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

interface SampleMetaEntry {
  status?: "ok" | "fixed" | "flagged" | "cached";
  checks?: { name: string; ok: boolean; severity: "block" | "warn"; detail: string }[];
  confidence?: number;
  model?: string;
  attempts?: number;
}

async function fetchSampleCache(
  lang: string,
): Promise<{ textMap: Record<string, string>; metaMap: Record<string, SampleMetaEntry> }> {
  const [resJson, resMeta] = await Promise.all([
    fetch(`/sample/locales/${lang}.json`),
    fetch(`/sample/locales/${lang}.meta.json`).catch(() => null),
  ]);
  const textMap = resJson.ok ? flattenJson(await resJson.json()) : {};
  const metaMap = resMeta && resMeta.ok ? ((await resMeta.json()) as Record<string, SampleMetaEntry>) : {};
  return { textMap, metaMap };
}

function buildOfflineItem(u: UnitIO, textMap: Record<string, string>, metaMap: Record<string, SampleMetaEntry>, fallbackModel: string): TranslateItemOut {
  const translated = textMap[u.key];
  if (!translated) {
    return {
      key: u.key,
      translation: "",
      status: "flagged",
      checks: [{ name: "not_empty", ok: false, severity: "block", detail: "not available offline" }],
      source: "tm",
      model: fallbackModel,
      attempts: 0,
      confidence: 0,
    };
  }
  const m = metaMap[u.key];
  return {
    key: u.key,
    translation: translated,
    status: m?.status || "cached",
    checks: m?.checks || [],
    source: m ? "model" : "tm",
    model: m?.model || fallbackModel,
    attempts: m?.attempts ?? 0,
    confidence: m?.confidence ?? 75,
  };
}

export async function runSamplePrecomputed(
  units: UnitIO[],
  langs: string[],
  onProgress: (lang: string, progress: LangProgress) => void,
): Promise<Record<string, LangProgress>> {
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
      model: "precomputed",
      usedCacheFallback: false,
      isPrecomputed: true,
      results: [],
    };
    onProgress(lang, { ...stateMap[lang] });
  }
  for (const lang of langs) {
    const { textMap, metaMap } = await fetchSampleCache(lang);
    const results: TranslateItemOut[] = units.map((u) => buildOfflineItem(u, textMap, metaMap, "precomputed"));
    const placeholdersSafe = results.filter((r) => r.checks.find((c) => c.name === "placeholders_ok")?.ok).length;
    const fixed = results.filter((r) => r.status === "fixed").length;
    const flagged = results.filter((r) => r.status === "flagged").length;
    const cached = results.filter((r) => r.status === "cached").length;
    const tooLong = results.filter((r) => {
      const len = r.checks.find((c) => c.name === "too_long");
      return len && !len.ok;
    }).length;
    const sampleModel = results.find((r) => r.model && r.model !== "precomputed")?.model;
    stateMap[lang] = {
      lang,
      total: units.length,
      done: units.length,
      placeholdersSafe,
      fixed,
      flagged,
      cached,
      tooLong,
      model: sampleModel ? `precomputed (${sampleModel})` : "precomputed",
      usedCacheFallback: false,
      isPrecomputed: true,
      results,
    };
    onProgress(lang, { ...stateMap[lang] });
    await new Promise((r) => setTimeout(r, 350));
  }
  return stateMap;
}

async function callWithTimeoutAndRetry(
  lang: string,
  batch: UnitIO[],
  glossary: string[],
  mode: "sample" | "real",
  consensus = false,
) {
  for (let attempt = 0; attempt < 2; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 40_000);
    try {
      const res = await translateBatchApi(lang, batch, glossary, mode, controller.signal, consensus);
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
  consensus = false,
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
    const chunkSize = 10;
    const chunks: { start: number; batch: UnitIO[] }[] = [];
    for (let i = 0; i < units.length; i += chunkSize) {
      chunks.push({ start: i, batch: units.slice(i, i + chunkSize) });
    }

    const slotResults: (TranslateItemOut | undefined)[] = new Array(units.length);
    let cursor = 0;
    let abortedToCache = false;

    const rebuildProgress = () => {
      const doneItems = slotResults.filter((x): x is TranslateItemOut => x !== undefined);
      prog.results = doneItems;
      prog.done = doneItems.length;
      prog.fixed = doneItems.filter((it) => it.status === "fixed").length;
      prog.flagged = doneItems.filter((it) => it.status === "flagged").length;
      prog.cached = doneItems.filter((it) => it.status === "cached").length;
      prog.placeholdersSafe = doneItems.filter((it) => it.checks.find((c) => c.name === "placeholders_ok")?.ok).length;
      prog.tooLong = doneItems.filter((it) => {
        const len = it.checks.find((c) => c.name === "too_long");
        return Boolean(len && !len.ok);
      }).length;
      onProgress(lang, { ...prog, results: [...doneItems] });
    };

    const chunkWorkers = Array.from({ length: Math.min(3, chunks.length) }, async () => {
      while (!abortedToCache) {
        const idx = cursor++;
        if (idx >= chunks.length) break;
        const { start, batch } = chunks[idx];
        if (mode === "sample" && Date.now() - startTime > 60_000) {
          abortedToCache = true;
          break;
        }
        try {
          const res = await callWithTimeoutAndRetry(lang, batch, glossary, mode, consensus);
          prog.model = res.model;
          res.results.forEach((item, offset) => {
            slotResults[start + offset] = item;
          });
          rebuildProgress();
        } catch (err) {
          if (mode === "sample") {
            abortedToCache = true;
            break;
          }
          throw err;
        }
      }
    });

    await Promise.all(chunkWorkers);

    if (abortedToCache && mode === "sample") {
      const { textMap, metaMap } = await fetchSampleCache(lang);
      for (let i = 0; i < units.length; i++) {
        if (!slotResults[i]) {
          slotResults[i] = buildOfflineItem(units[i], textMap, metaMap, "cache");
        }
      }
      prog.usedCacheFallback = true;
      rebuildProgress();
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

export function applyInlineEdit(
  prev: Record<string, LangProgress>,
  lang: string,
  key: string,
  nextText: string,
): Record<string, LangProgress> {
  const cur = prev[lang];
  if (!cur) return prev;
  const results = cur.results.map((r) =>
    r.key === key
      ? { ...r, translation: nextText, status: "ok" as const, model: "manual-edit", confidence: 100 }
      : r,
  );
  return {
    ...prev,
    [lang]: {
      ...cur,
      flagged: results.filter((r) => r.status === "flagged").length,
      fixed: results.filter((r) => r.status === "fixed").length,
      results,
    },
  };
}
