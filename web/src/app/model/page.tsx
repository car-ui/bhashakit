import evalData from "@/data/eval.json";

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

      <div className="grid gap-4 sm:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="text-xs font-medium text-slate-500">Live Engine</div>
          <div className="mt-1 text-lg font-extrabold text-indigo-700">Hosted + Few-Shot</div>
          <div className="mt-1 text-[11px] text-slate-500">Adaption API + BM25 retrieval</div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="text-xs font-medium text-slate-500">Placeholder Safety</div>
          <div className="mt-1 text-2xl font-extrabold text-emerald-700">
            {hasSystems ? `${Math.max(...systems.map((s) => s.overall.placeholder_safe))}%` : "Eval running"}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="text-xs font-medium text-slate-500">Best chrF Score</div>
          <div className="mt-1 text-2xl font-extrabold text-indigo-700">
            {bestChrf !== null ? bestChrf.toFixed(2) : "Eval running"}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="text-xs font-medium text-slate-500">SFT Dataset Rows</div>
          <div className="mt-1 text-2xl font-extrabold text-slate-900">
            {evalData.dataset.rows_sft > 0 ? evalData.dataset.rows_sft.toLocaleString() : "Collecting"}
          </div>
        </div>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-base font-bold text-slate-900">Adaption AutoScientist Run (Offline Fine-Tune)</h2>
          <p className="mt-1 text-xs text-slate-500">
            LoRA fine-tune on our 15,000-row SFT set, evaluated offline on GPU in zero-shot and few-shot modes. The live app serves Adaption&apos;s hosted API + BM25 few-shot retrieval across 30,149 UI pairs.
          </p>
          <dl className="mt-3 space-y-2 text-sm">
            <div className="flex justify-between">
              <dt className="text-slate-500">Status</dt>
              <dd className="font-semibold text-slate-900">{evalData.adaption.status || "pending"}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-500">Base model</dt>
              <dd className="font-mono text-xs text-slate-800">{evalData.adaption.base_model || "Qwen/Qwen3.5-4B"}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-500">Run ID</dt>
              <dd className="font-mono text-xs text-slate-800">{evalData.adaption.run_id || "Pending run"}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-500">Iterations Completed</dt>
              <dd className="font-semibold text-slate-900">{evalData.adaption.iterations_completed ?? 0}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-500">Best Win Rate vs Base</dt>
              <dd className="font-semibold text-indigo-700">
                {evalData.adaption.best_win_rate !== null
                  ? `${(Number(evalData.adaption.best_win_rate) * 100).toFixed(2)}%`
                  : "Pending"}
              </dd>
            </div>
            {evalData.adaption.adaptive_data_eval?.quality && (
              <div className="flex justify-between">
                <dt className="text-slate-500">Adaptive Data Quality</dt>
                <dd className="font-semibold text-emerald-700">
                  {evalData.adaption.adaptive_data_eval.quality.grade_before} ({evalData.adaption.adaptive_data_eval.quality.score_before}) →{" "}
                  {evalData.adaption.adaptive_data_eval.quality.grade_after} ({evalData.adaption.adaptive_data_eval.quality.score_after},{" "}
                  +{evalData.adaption.adaptive_data_eval.quality.improvement_percent}%)
                </dd>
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

        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-base font-bold text-slate-900">Open-Source Dataset &amp; Cleaning</h2>
          <p className="mt-2 text-xs text-slate-600">
            Collected exclusively from MIT and Apache-2.0 open-source repositories. Raw rows: <strong>{evalData.dataset.cleaning.raw.toLocaleString()}</strong> · Kept after checks: <strong>{evalData.dataset.cleaning.kept.toLocaleString()}</strong>.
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
                    <td className="py-2.5 pr-4">{s.overall.credits_per_1k !== undefined ? s.overall.credits_per_1k : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {examples.length > 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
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
          Reference translations come from MIT and Apache-2.0 open-source Android and web applications, deduplicated and leakage-filtered against the training split. Automated metrics (chrF, placeholder multiset, Unicode script range, and UI length bounds) are measured directly across both hosted Adaption API pipelines and the completed AutoScientist LoRA adapter on GPU.
        </p>
      </div>
    </div>
  );
}
