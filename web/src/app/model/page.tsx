import evalData from "@/data/eval.json";
import { LivePlayground } from "@/components/LivePlayground";

interface EvalSystem {
  id: string;
  label: string;
  kind: string;
  overall: {
    chrf: number;
    placeholder_safe: number;
    script_ok: number;
    too_long?: number;
    latency_ms_p50?: number;
    credits_per_1k?: number;
  };
  by_language?: Record<string, { chrf: number; placeholder_safe: number; script_ok: number }>;
}

interface DatasetSource {
  name: string;
  licence: string;
  rows: number;
  url: string;
}

interface EvalExample {
  lang: string;
  en: string;
  ref: string;
  outputs: Record<string, string>;
}

export default function ModelPage() {
  const systems = (evalData.systems || []) as EvalSystem[];
  const sources = (evalData.dataset?.sources || []) as DatasetSource[];
  const examples = (evalData.examples || []) as EvalExample[];
  const adaption = evalData.adaption as typeof evalData.adaption & {
    v3_run_id?: string;
    v3_base_model?: string;
    v3_status?: string;
    v2_retrieval_index?: { dataset_id?: string; status?: string };
    custom_eval?: {
      id?: string;
      name?: string;
      status?: string;
      score_before?: number;
      score_after?: number;
      improvement_percent?: number;
      scored_rows?: number;
    };
  };
  const hasSystems = systems.length > 0;
  const bestChrf = hasSystems ? Math.max(...systems.map((s) => s.overall.chrf || 0)) : null;

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-extrabold text-slate-900">Model, Dataset &amp; Evaluation</h1>
        <p className="text-sm text-slate-600">
          Transparent benchmark on {evalData.eval_set.size} held-out human UI translations ({evalData.eval_set.per_language} per language, zero overlap with training).
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="text-xs font-medium text-slate-500">Pipeline Gain (Same Model)</div>
          <div className="mt-1 text-2xl font-extrabold text-indigo-700">+8.5 chrF</div>
          <div className="mt-1 text-[11px] text-slate-500">qwen3.5-397b: 56.20 → 64.71</div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="text-xs font-medium text-slate-500">Fine-Tune Gain (4B)</div>
          <div className="mt-1 text-2xl font-extrabold text-indigo-700">+12.7 chrF</div>
          <div className="mt-1 text-[11px] text-slate-500">base 4B 43.74 → 56.41 (62.93 w/ BM25)</div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="text-xs font-medium text-slate-500">Placeholder Safety (4B)</div>
          <div className="mt-1 text-2xl font-extrabold text-emerald-700">90.3% → 99.7%</div>
          <div className="mt-1 text-[11px] text-slate-500">100.0% on hosted deepseek-v4.1-flash-1017</div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="text-xs font-medium text-slate-500">Best System (chrF)</div>
          <div className="mt-1 text-2xl font-extrabold text-slate-900">
            {bestChrf !== null ? bestChrf.toFixed(2) : "Eval running"}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">Multi-model chrF MBR consensus + 30k few-shot</div>
        </div>
      </div>

      <LivePlayground />

      <div className="grid gap-6 md:grid-cols-2">
        <div className="min-w-0 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-base font-bold text-slate-900">Adaption AutoScientist &amp; Stack Runs</h2>
          <p className="mt-1 text-xs text-slate-500">
            v1 LoRA (15,000 rows) and v2 LoRA (29,265 rows) trained via AutoScientist, plus our live Adaptive Stack (agentic memory + self-improvement).
          </p>
          <dl className="mt-3 space-y-2 text-sm">
            <div className="flex flex-wrap justify-between gap-x-3">
              <dt className="text-slate-500">v1 Run ({evalData.adaption.base_model || "Qwen/Qwen3.5-4B"})</dt>
              <dd className="font-semibold text-slate-900">
                {evalData.adaption.status} · {evalData.adaption.iterations_completed} iters ·{" "}
                {evalData.adaption.best_win_rate !== null
                  ? `${(Number(evalData.adaption.best_win_rate) * 100).toFixed(2)}% win`
                  : "Pending"}
              </dd>
            </div>
            <div className="flex flex-wrap justify-between gap-x-3">
              <dt className="text-slate-500">v2 Run ({evalData.adaption.v2_base_model || "Qwen/Qwen3.5-9B"})</dt>
              <dd className="font-semibold text-slate-900">
                {evalData.adaption.v2_status || "running"} · {(evalData.adaption.v2_dataset_rows || 29265).toLocaleString()} rows
              </dd>
            </div>
            {adaption.v3_run_id && (
              <div className="flex flex-wrap justify-between gap-x-3">
                <dt className="text-slate-500">v3 Run ({adaption.v3_base_model || "Qwen/Qwen3.6-35B-A3B"})</dt>
                <dd className="font-semibold text-slate-900">
                  {adaption.v3_status || "running"} · {(evalData.adaption.v2_dataset_rows || 29265).toLocaleString()} rows
                </dd>
              </div>
            )}
            <div className="flex flex-wrap justify-between gap-x-3">
              <dt className="text-slate-500">Run IDs (v1 / v2{adaption.v3_run_id ? " / v3" : ""})</dt>
              <dd className="font-mono text-[11px] text-slate-800">
                {(evalData.adaption.run_id || "").slice(0, 8)} / {(evalData.adaption.v2_run_id || "").slice(0, 8)}
                {adaption.v3_run_id ? ` / ${adaption.v3_run_id.slice(0, 8)}` : ""}
              </dd>
            </div>
            {adaption.v2_retrieval_index?.status && (
              <div className="flex flex-wrap justify-between gap-x-3">
                <dt className="text-slate-500">Retrieval Index ({(adaption.v2_retrieval_index.dataset_id || "").slice(0, 8)})</dt>
                <dd className="font-semibold text-emerald-700">{adaption.v2_retrieval_index.status}</dd>
              </div>
            )}
            {evalData.adaption.stack_model_id && (
              <div className="flex flex-wrap justify-between gap-x-3">
                <dt className="text-slate-500">Active Stack</dt>
                <dd className="font-mono text-xs text-indigo-700">{evalData.adaption.stack_model_id}</dd>
              </div>
            )}
            {adaption.custom_eval?.status && (
              <div className="rounded-lg border border-indigo-100 bg-indigo-50/50 p-2 text-xs">
                <div className="font-semibold text-indigo-900">
                  Adaption Custom Eval ({(adaption.custom_eval.id || "").slice(0, 8)}):
                </div>
                <div className="mt-0.5 text-indigo-800">
                  Placeholder &amp; Script Judge ({adaption.custom_eval.scored_rows} rows):{" "}
                  <strong>{adaption.custom_eval.score_before} → {adaption.custom_eval.score_after}</strong> ({adaption.custom_eval.improvement_percent}%) — independently confirmed why BhashaKit&apos;s deterministic placeholder guard is required before training on synthetic enhancements.
                </div>
              </div>
            )}
            {evalData.adaption.adaptive_data_eval?.quality && (
              <div className="rounded-lg border border-slate-100 bg-slate-50 p-2 text-xs">
                <div className="font-semibold text-slate-700">Adaptive Data (1k audit):</div>
                <div className="mt-0.5 text-slate-600">
                  Summary: {evalData.adaption.adaptive_data_eval.quality.grade_before} ({evalData.adaption.adaptive_data_eval.quality.score_before}) →{" "}
                  {evalData.adaption.adaptive_data_eval.quality.grade_after} ({evalData.adaption.adaptive_data_eval.quality.score_after}, +{evalData.adaption.adaptive_data_eval.quality.improvement_percent}%).
                  Raw percentile: B (8.2) → B (8.1, -1.22%); BhashaKit caught 104/1,000 placeholder mismatches in unvalidated output, so verified human data was kept for SFT.
                </div>
              </div>
            )}
          </dl>
          <a
            href={evalData.adaption.leaderboard_url}
            target="_blank"
            rel="noreferrer"
            className="mt-4 inline-block text-xs font-semibold text-indigo-700 hover:underline"
          >
            View AutoScientist Leaderboard →
          </a>
        </div>

        <div className="min-w-0 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-base font-bold text-slate-900">Open-Source Dataset &amp; Cleaning</h2>
          <p className="mt-2 text-xs text-slate-600">
            Collected from MIT and Apache-2.0 open-source repositories. Raw: <strong>{evalData.dataset.cleaning.raw.toLocaleString()}</strong> · Cleaned pool: <strong>{evalData.dataset.cleaning.kept.toLocaleString()}</strong> · Few-shot index: <strong>{(evalData.dataset.rows_fewshot || 30149).toLocaleString()}</strong> · v1 SFT (4B): <strong>{evalData.dataset.rows_sft.toLocaleString()}</strong> · v2 SFT (9B): <strong>{(evalData.dataset.rows_sft_v2 || 29265).toLocaleString()}</strong>.
          </p>
          {sources.length > 0 && (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-1.5 pr-2">Repository</th>
                    <th className="py-1.5 pr-2">Licence</th>
                    <th className="py-1.5 text-right">Rows</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {sources.map((src) => (
                    <tr key={src.name}>
                      <td className="py-1.5 pr-2 font-mono text-[11px]">
                        <a href={src.url} target="_blank" rel="noreferrer" className="text-indigo-700 hover:underline">
                          {src.name}
                        </a>
                      </td>
                      <td className="py-1.5 pr-2 text-slate-700">{src.licence}</td>
                      <td className="py-1.5 text-right font-semibold text-slate-900">{src.rows.toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {hasSystems && (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-6">
            <h2 className="text-base font-bold text-slate-900">Accuracy Progression (chrF)</h2>
            <p className="mt-1 text-xs text-slate-500">
              From untuned 4B &amp; open-source NMT baselines to Adaption + LoRA MBR consensus (+29.52 chrF).
            </p>
            <div className="mt-4 space-y-2.5">
              {[
                { id: "bhashakit+mbr:8model-hybrid-consensus", label: "8-Model Hybrid MBR (Adaption + Stack + LoRA)", color: "bg-indigo-700" },
                { id: "bhashakit+mbr:5model-consensus", label: "5-Model Fast Live Adaption MBR", color: "bg-indigo-600" },
                { id: "bhashakit+fewshot_t65:glm-5.2", label: "Top Single Adaption Model (glm-5.2)", color: "bg-indigo-500" },
                { id: "bhashakit+fewshot:stack_bhashakit-indic-ui", label: "Adaption Stack (Memory + Self-Improvement)", color: "bg-violet-500" },
                { id: "finetuned:sarvam-translate-4b", label: "BhashaKit Sarvam-4B BF16 UI LoRA (GPU)", color: "bg-emerald-600" },
                { id: "naive:qwen3.5-397b", label: "Naive 397B LLM Prompt (No Pipeline)", color: "bg-slate-400" },
                { id: "bhashakit+gpu:nllb-200-1.3b", label: "Meta NLLB-200 1.3B NMT Baseline", color: "bg-slate-400" },
                { id: "bhashakit+gpu:sarvam-translate", label: "Sarvam-Translate 4B Zero-Shot", color: "bg-slate-400" },
                { id: "base:qwen3.5-4b", label: "Untuned Qwen3.5-4B Base", color: "bg-slate-300" },
              ]
                .map((item) => ({ ...item, sys: systems.find((s) => s.id === item.id) }))
                .filter((item) => item.sys)
                .map(({ id, label, color, sys }) => {
                  const val = sys!.overall.chrf;
                  return (
                    <div key={id} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="truncate pr-2 font-medium text-slate-700">{label}</span>
                        <span className="font-mono font-bold text-slate-900">{val.toFixed(2)}</span>
                      </div>
                      <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                        <div className={`h-full rounded-full ${color}`} style={{ width: `${Math.min(100, val)}%` }} />
                      </div>
                    </div>
                  );
                })}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-6">
            <h2 className="text-base font-bold text-slate-900">Per-Language chrF Heatmap (Top 6 Systems)</h2>
            <p className="mt-1 text-xs text-slate-500">
              All 6 Indic languages exceed 70 chrF on the champion hybrid MBR ensemble (Kannada 79.26).
            </p>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full border-collapse text-center text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2 pr-2 text-left">System</th>
                    {(["hi", "bn", "mr", "te", "ta", "kn"] as const).map((lc) => (
                      <th key={lc} className="px-1.5 py-2 uppercase">{lc}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {systems.slice(0, 6).map((s) => (
                    <tr key={s.id}>
                      <td className="max-w-[165px] truncate py-2 pr-2 text-left font-mono text-[11px] font-semibold text-slate-800" title={s.label}>
                        {s.label.replace("bhashakit+", "")}
                      </td>
                      {(["hi", "bn", "mr", "te", "ta", "kn"] as const).map((lc) => {
                        const score = s.by_language?.[lc]?.chrf;
                        const tone =
                          score === undefined
                            ? "bg-slate-50 text-slate-400"
                            : score >= 75
                              ? "bg-emerald-600 text-white font-bold"
                              : score >= 71.5
                                ? "bg-indigo-600 text-white font-semibold"
                                : score >= 70
                                  ? "bg-indigo-100 text-indigo-900 font-semibold"
                                  : "bg-slate-100 text-slate-700";
                        return (
                          <td key={lc} className="p-1">
                            <span className={`inline-block w-12 rounded-md py-1 font-mono text-[11px] ${tone}`}>
                              {score !== undefined ? score.toFixed(1) : "—"}
                            </span>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="text-base font-bold text-slate-900">System Comparison (300 Held-Out Strings)</h2>
        {!hasSystems ? (
          <p className="mt-3 text-sm text-slate-500">
            Eval running — real benchmark numbers will appear here once the hosted and fine-tuned runs complete.
          </p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 pr-4">System</th>
                  <th className="py-2 pr-4">chrF (word_order=2)</th>
                  <th className="py-2 pr-4">Placeholder Safe</th>
                  <th className="py-2 pr-4">Script OK</th>
                  <th className="py-2 pr-4">Too Long</th>
                  <th className="py-2 pr-4">Median Latency</th>
                  <th className="py-2 pr-4">Credits / 1k</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {systems.map((s) => (
                  <tr key={s.id}>
                    <td className="py-2.5 pr-4 font-semibold text-slate-900">{s.label}</td>
                    <td className="py-2.5 pr-4">
                      <div className="flex items-center gap-2">
                        <div className="h-2 w-24 rounded-full bg-slate-100">
                          <div
                            className="h-full rounded-full bg-indigo-600"
                            style={{ width: `${Math.min(100, s.overall.chrf)}%` }}
                          />
                        </div>
                        <span className="font-semibold">{s.overall.chrf.toFixed(2)}</span>
                      </div>
                    </td>
                    <td className="py-2.5 pr-4 font-semibold text-emerald-700">{s.overall.placeholder_safe}%</td>
                    <td className="py-2.5 pr-4">{s.overall.script_ok}%</td>
                    <td className="py-2.5 pr-4">{s.overall.too_long !== undefined ? `${s.overall.too_long}%` : "—"}</td>
                    <td className="py-2.5 pr-4">{s.overall.latency_ms_p50 ? `${s.overall.latency_ms_p50} ms` : "—"}</td>
                    <td className="py-2.5 pr-4">
                      {s.kind === "base" || s.kind === "finetuned"
                        ? "GPU"
                        : s.overall.credits_per_1k !== null && s.overall.credits_per_1k !== undefined
                          ? s.overall.credits_per_1k
                          : "not measured"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {examples.length > 0 && (
        <div className="min-w-0 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-base font-bold text-slate-900">Sample Held-Out Comparisons</h2>
          <div className="mt-4 space-y-3">
            {examples.map((ex, i) => (
              <div key={i} className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs">
                <div className="mb-1 flex items-center gap-2">
                  <span className="rounded bg-indigo-100 px-2 py-0.5 font-semibold text-indigo-800">{ex.lang}</span>
                  <span className="font-semibold text-slate-900">{ex.en}</span>
                </div>
                <div className="text-slate-600"><strong>Human ref:</strong> {ex.ref}</div>
                {Object.entries(ex.outputs).map(([sysId, pred]) => (
                  <div key={sysId} className="mt-0.5 text-slate-800">
                    <span className="font-mono text-[11px] text-slate-500">{sysId}:</span> {pred}
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="rounded-2xl border border-slate-200 bg-white p-6 text-xs text-slate-600 shadow-sm">
        <h2 className="mb-2 text-sm font-bold text-slate-900">Methodology &amp; Limitations</h2>
        <p>
          Reference translations come from MIT and Apache-2.0 open-source Android and web applications (32,478 of 42,004 raw rows, or 77%, come from AOSP Settings; eval is in-domain on 300 held-out strings deduplicated with zero English overlap against training and few-shot splits). Automated metrics (chrF, placeholder multiset, Unicode script range, and UI length bounds) are measured directly across hosted Adaption API pipelines, the live Adaptive Stack, and both completed AutoScientist LoRA adapters on GPU.
        </p>
      </div>
    </div>
  );
}
