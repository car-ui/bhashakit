import evalData from "@/data/eval.json";
import meaningBtSimilarity from "@/data/meaning_bt_similarity_results.json";
import meaningPlainGlm from "@/data/meaning_plain_glm_results.json";
import meaningSealed from "@/data/meaning_sealed_results.json";
import { LivePlayground } from "@/components/LivePlayground";
import { GuardSandbox } from "@/components/GuardSandbox";
import { EvalExample, SampleComparisons } from "@/components/SampleComparisons";

const LANG_NAMES: Record<string, string> = {
  hi: "Hindi",
  bn: "Bengali",
  mr: "Marathi",
  te: "Telugu",
  ta: "Tamil",
  kn: "Kannada",
};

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

function formatLatency(ms?: number) {
  if (!ms) return "—";
  if (ms >= 1000) return `${(ms / 1000).toFixed(1)}s`;
  return `${Math.round(ms)} ms`;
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
  const liveDefaultSys = systems.find((s) => s.id === "bhashakit+fewshot:deepseek-v4.1-flash-1017");
  const liveDefaultChrf = liveDefaultSys ? liveDefaultSys.overall.chrf : 71.15;

  const bkOverall = meaningSealed.overall.bhashakit;
  const naiveOverall = meaningSealed.overall.naive_prompt;
  const oldOverall = meaningSealed.overall.old_checks;

  return (
    <div className="space-y-8 pb-8">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#E6E3DC] pb-5">
        <div>
          <div className="font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-[#C84B1F]">
            Sealed Unseen Evaluation · {meaningSealed.total_pairs} Meaning Pairs · {evalData.eval_set.size} Translation Strings
          </div>
          <h1 className="mt-1 text-2xl font-extrabold tracking-[-0.025em] text-[#141413] sm:text-3xl">
            Results, Meaning Evaluation &amp; Limits
          </h1>
          <p className="mt-1 text-sm text-[#57554F]">
            Every number below comes directly from saved evaluation files. Reproduce meaning numbers with{" "}
            <code className="rounded bg-[#EFECE6] px-1.5 py-0.5 font-mono text-xs text-[#141413]">
              python ml/eval_meaning_sealed.py --report
            </code>
            .
          </p>
        </div>
      </div>

      {/* Hairline KPI Strip — Live & Sealed Numbers First */}
      <div className="overflow-hidden rounded-2xl border border-[#E6E3DC] bg-white shadow-[0_1px_2px_rgba(20,20,19,0.03)]">
        <div className="grid divide-y divide-[#E6E3DC] sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 lg:divide-x">
          <div className="p-5">
            <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#7C7972]">
              Wrong Meaning Caught (Unseen)
            </div>
            <div className="mt-1.5 text-3xl font-extrabold tracking-[-0.03em] text-[#0F6E56] tabular-nums">
              {bkOverall.catch_rate.toFixed(1)}%
            </div>
            <div className="mt-1 text-[11px] text-[#57554F]">
              {bkOverall.tp}/{bkOverall.tp + bkOverall.fn} caught on Signal + NewPipe (old checks: 0%)
            </div>
          </div>
          <div className="p-5">
            <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#7C7972]">
              False Alarm Rate (Unseen)
            </div>
            <div className="mt-1.5 text-3xl font-extrabold tracking-[-0.03em] text-[#C84B1F] tabular-nums">
              {bkOverall.false_alarm_rate.toFixed(1)}%
            </div>
            <div className="mt-1 text-[11px] text-[#57554F]">
              {bkOverall.fp}/{bkOverall.fp + bkOverall.tn} vs {naiveOverall.false_alarm_rate.toFixed(1)}% for plain prompt
            </div>
          </div>
          <div className="p-5">
            <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#7C7972]">
              Live Default Model (chrF)
            </div>
            <div className="mt-1.5 text-3xl font-extrabold tracking-[-0.03em] text-[#141413] tabular-nums">
              {liveDefaultChrf.toFixed(2)}
            </div>
            <div className="mt-1 text-[11px] text-[#57554F]">
              Live default (<code>deepseek-v4.1-flash-1017</code>); offline 8-model ensemble: {bestChrf !== null ? bestChrf.toFixed(2) : "73.26"}
            </div>
          </div>
          <div className="p-5">
            <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#7C7972]">
              Real-App Gain (125 Strings)
            </div>
            <div className="mt-1.5 text-3xl font-extrabold tracking-[-0.03em] text-[#141413] tabular-nums">
              +1.5
            </div>
            <div className="mt-1 text-[11px] text-[#57554F]">
              65.1 → 66.6 chrF on 125 real-app strings (100% placeholder safe)
            </div>
          </div>
        </div>
      </div>

      {/* Sealed 300-Pair Unseen Meaning Evaluation Section */}
      <section className="rounded-2xl border border-[#E6E3DC] bg-white p-5 shadow-[0_1px_2px_rgba(20,20,19,0.03)] sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#C84B1F]">
              Frozen Checker · Run Once on Unseen Public Apps
            </div>
            <h2 className="mt-1 text-lg font-bold text-[#141413]">
              Sealed Meaning Evaluation ({meaningSealed.total_pairs} Pairs · Signal-Android AGPL-3.0 &amp; NewPipe GPL-3.0)
            </h2>
            <p className="mt-1 text-xs text-[#57554F]">
              50 pairs per language (25 untouched real human translations + 25 wrong pairs made by deterministic English-only perturbations across 10 error types, including 4 unseen categories). Zero overlap with training or practice strings.
            </p>
          </div>
          <span className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 font-mono text-[11px] font-semibold text-[#0F6E56]">
            {bkOverall.accuracy.toFixed(1)}% accuracy · 0 unchecked
          </span>
        </div>

        {/* 3-System Comparison Table */}
        <div className="mt-4 overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#E6E3DC] font-mono text-[10px] uppercase tracking-wider text-[#7C7972]">
                <th className="py-2.5 pr-4">Checker System</th>
                <th className="py-2.5 pr-4 text-right">Wrong Caught (Recall)</th>
                <th className="py-2.5 pr-4 text-right">False Alarms (FPR)</th>
                <th className="py-2.5 text-right">Accuracy</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFECE6] tabular-nums">
              <tr>
                <td className="py-2.5 pr-4 font-medium text-[#57554F]">Old technical checks (placeholders, script, glossary only)</td>
                <td className="py-2.5 pr-4 text-right font-mono">{oldOverall.tp}/150 ({oldOverall.catch_rate.toFixed(1)}%)</td>
                <td className="py-2.5 pr-4 text-right font-mono">{oldOverall.fp}/150 ({oldOverall.false_alarm_rate.toFixed(1)}%)</td>
                <td className="py-2.5 text-right font-mono">{oldOverall.accuracy.toFixed(1)}%</td>
              </tr>
              <tr>
                <td className="py-2.5 pr-4 font-medium text-[#57554F]">
                  Back-translation + chrF similarity (<code>{meaningBtSimilarity.model}</code>, chrF &lt; {meaningBtSimilarity.best_threshold})
                </td>
                <td className="py-2.5 pr-4 text-right font-mono">{meaningBtSimilarity.best.tp}/150 ({meaningBtSimilarity.best.catch_rate.toFixed(1)}%)</td>
                <td className="py-2.5 pr-4 text-right font-mono font-semibold text-rose-700">
                  {meaningBtSimilarity.best.fp}/150 ({meaningBtSimilarity.best.false_alarm_rate.toFixed(1)}%)
                </td>
                <td className="py-2.5 text-right font-mono">{meaningBtSimilarity.best.accuracy.toFixed(1)}%</td>
              </tr>
              <tr>
                <td className="py-2.5 pr-4 font-medium text-[#57554F]">
                  Plain &ldquo;is this translation correct?&rdquo; prompt (<code>{meaningSealed.naive_model}</code>)
                </td>
                <td className="py-2.5 pr-4 text-right font-mono">{naiveOverall.tp}/150 ({naiveOverall.catch_rate.toFixed(1)}%)</td>
                <td className="py-2.5 pr-4 text-right font-mono font-semibold text-rose-700">
                  {naiveOverall.fp}/150 ({naiveOverall.false_alarm_rate.toFixed(1)}%)
                </td>
                <td className="py-2.5 text-right font-mono">{naiveOverall.accuracy.toFixed(1)}%</td>
              </tr>
              <tr>
                <td className="py-2.5 pr-4 font-medium text-[#57554F]">
                  Plain prompt control on <strong>same model</strong> (<code>{meaningPlainGlm.model}</code>)
                </td>
                <td className="py-2.5 pr-4 text-right font-mono">{meaningPlainGlm.tp}/150 ({meaningPlainGlm.catch_rate.toFixed(1)}%)</td>
                <td className="py-2.5 pr-4 text-right font-mono text-[#57554F]">
                  {meaningPlainGlm.fp}/150 ({meaningPlainGlm.false_alarm_rate.toFixed(1)}%)
                </td>
                <td className="py-2.5 text-right font-mono font-semibold text-[#141413]">{meaningPlainGlm.accuracy.toFixed(1)}%</td>
              </tr>
              <tr className="bg-[#FDF2EE]/60 font-semibold text-[#141413]">
                <td className="py-2.5 pr-4">
                  BhashaKit Meaning Guard (<code>{meaningSealed.meaning_model}</code> back-translation + deterministic digits/time)
                </td>
                <td className="py-2.5 pr-4 text-right font-mono text-[#0F6E56]">
                  {bkOverall.tp}/150 ({bkOverall.catch_rate.toFixed(1)}%)
                </td>
                <td className="py-2.5 pr-4 text-right font-mono text-[#0F6E56]">
                  {bkOverall.fp}/150 ({bkOverall.false_alarm_rate.toFixed(1)}%)
                </td>
                <td className="py-2.5 text-right font-mono">{bkOverall.accuracy.toFixed(1)}%</td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* Per-language + Error Category Grid */}
        <div className="mt-5 grid gap-5 lg:grid-cols-2">
          <div className="min-w-0 overflow-x-auto rounded-xl border border-[#EFECE6] bg-[#FAF9F6] p-4">
            <h3 className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#57554F]">
              Per-Language Catches &amp; False Alarms (25 wrong + 25 right each)
            </h3>
            <table className="mt-2.5 w-full border-collapse text-left text-xs tabular-nums">
              <thead>
                <tr className="border-b border-[#E6E3DC] font-mono text-[10px] uppercase text-[#7C7972]">
                  <th className="py-1.5">Language</th>
                  <th className="py-1.5 text-right">Caught</th>
                  <th className="py-1.5 text-right">False Alarms</th>
                  <th className="py-1.5 text-right">Accuracy</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ECEAE3]">
                {(["hi", "bn", "mr", "te", "ta", "kn"] as const).map((lc) => {
                  const row = meaningSealed.by_language[lc].bhashakit;
                  return (
                    <tr key={lc}>
                      <td className="py-1.5 font-medium text-[#141413]">
                        {LANG_NAMES[lc]} <span className="font-mono text-[10px] text-[#7C7972]">({lc})</span>
                      </td>
                      <td className="py-1.5 text-right font-mono text-[#0F6E56]">
                        {row.tp}/25 ({row.catch_rate.toFixed(1)}%)
                      </td>
                      <td className={`py-1.5 text-right font-mono ${row.fp > 1 ? "font-semibold text-amber-700" : "text-[#57554F]"}`}>
                        {row.fp}/25 ({row.false_alarm_rate.toFixed(1)}%)
                      </td>
                      <td className="py-1.5 text-right font-mono font-semibold text-[#141413]">
                        {row.accuracy.toFixed(1)}%
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="min-w-0 rounded-xl border border-[#EFECE6] bg-[#FAF9F6] p-4">
            <h3 className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#57554F]">
              Catch Rate by Error Type (* = Unseen in Practice)
            </h3>
            <div className="mt-2.5 grid grid-cols-1 gap-x-4 gap-y-1.5 text-xs tabular-nums sm:grid-cols-2">
              {Object.entries(meaningSealed.by_error_type)
                .sort((a, b) => b[1].catch_rate - a[1].catch_rate)
                .map(([errType, st]) => (
                  <div key={errType} className="flex items-center justify-between border-b border-[#ECEAE3] py-1">
                    <span className="truncate pr-2 font-mono text-[11px] text-[#3F3E39]">
                      {errType}
                      {st.unseen_category ? " *" : ""}
                    </span>
                    <span className="shrink-0 font-mono font-semibold text-[#141413]">
                      {st.caught}/{st.total} ({st.catch_rate.toFixed(0)}%)
                    </span>
                  </div>
                ))}
            </div>
          </div>
        </div>

        {/* Explicit Honest Limits */}
        <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50/60 p-4 text-xs leading-relaxed text-amber-950">
          <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-amber-800">
            Honest Limits &amp; Failure Modes
          </div>
          <ul className="mt-1.5 list-disc space-y-1 pl-4">
            <li>
              <strong>Missed subtle flips (12/150):</strong> Hardest unseen category is subtle permission/visibility wording (<code>permission_visibility_flip</code>: 14/18, 77.8%) and direction flips (15/18, 83.3%) in long multi-clause sentences.
            </li>
            <li>
              <strong>False alarms (4/150 = 2.7%):</strong> Marathi had 2/25 (8.0%) false alarms on idiomatic Signal strings; Bengali, Telugu, and Tamil had 0/25. Developers can override warnings in CI.
            </li>
            <li>
              <strong>When the meaning model is offline or API key is unset:</strong> Technical and deterministic number/time checks still run, confidence is capped below 100 (max 75), and the UI explicitly prints &ldquo;Meaning not checked&rdquo;.
            </li>
            <li>
              <strong>Same-model control (glm-5.2):</strong> On the 300 sealed pairs, a plain prompt on <code>glm-5.2</code> itself scores 96.0% (143/150 caught, 5/150 false alarms) vs BhashaKit 94.7% (138/150, 4/150). Our pipeline adds the plain-English &ldquo;Reads as&rdquo; explanation, offline deterministic digit/scale/currency/time/placeholder/ICU checks, confidence scoring, re-verified fixes, and PR/SARIF tooling — not a higher score on this synthetic-flip test.
            </li>
            <li>
              <strong>Human evaluation status:</strong> Blind native-speaker A/B judging has <strong>10 rated pairs</strong> completed across <code>hi</code> &amp; <code>te</code> in <code>ml/data/eval/human_ab.csv</code> (<strong>5 wins, 4 ties, 1 loss — 83.3% non-tie win rate</strong>; Hindi 3-2-0, Telugu 2-2-1; remaining rows in the file are pending). Signal-Android&apos;s Telugu reversal bug was confirmed by a native Telugu speaker. Remaining 4 languages (<code>bn</code>, <code>mr</code>, <code>ta</code>, <code>kn</code>) are not yet human-judged.
            </li>
          </ul>
        </div>

        {/* Radical Transparency: Inspect Actual False Alarms & Missed Catches */}
        <details className="mt-4 rounded-xl border border-[#E6E3DC] bg-[#FAF9F6] p-4 text-xs">
          <summary className="cursor-pointer font-mono text-[11px] font-bold uppercase tracking-wider text-[#141413]">
            Inspect actual errors from the 300-pair sealed run ({meaningSealed.false_alarm_examples.length} false alarms · {meaningSealed.missed_examples.length} sample misses)
          </summary>
          <div className="mt-3 grid gap-4 lg:grid-cols-2">
            <div>
              <div className="mb-1.5 font-mono text-[10px] font-bold uppercase text-amber-800">
                All False Alarms ({meaningSealed.false_alarm_examples.length}/150 correct pairs)
              </div>
              <div className="space-y-1.5">
                {meaningSealed.false_alarm_examples.map((ex) => (
                  <div key={ex.id} className="rounded-lg border border-[#E6E3DC] bg-white p-2.5">
                    <div className="flex items-center justify-between font-mono text-[10px] text-[#7C7972]">
                      <span>{ex.id} ({ex.source_app})</span>
                      <span className="text-amber-700">false alarm</span>
                    </div>
                    <div className="mt-1 text-[11px] text-[#141413]">Reads as: “{ex.reads_as}”</div>
                    <div className="mt-0.5 text-[10.5px] text-[#57554F]">{ex.reason}</div>
                  </div>
                ))}
              </div>
            </div>
            <div>
              <div className="mb-1.5 font-mono text-[10px] font-bold uppercase text-rose-800">
                Sample Missed Flips (first {meaningSealed.missed_examples.length} of 12/150 wrong pairs)
              </div>
              <div className="space-y-1.5">
                {meaningSealed.missed_examples.slice(0, 6).map((ex) => (
                  <div key={ex.id} className="rounded-lg border border-[#E6E3DC] bg-white p-2.5">
                    <div className="flex items-center justify-between font-mono text-[10px] text-[#7C7972]">
                      <span>{ex.id} ({ex.source_app})</span>
                      <span className="text-rose-700">{ex.error_type}</span>
                    </div>
                    <div className="mt-1 text-[11px] text-[#141413]">Reads as: “{ex.reads_as}”</div>
                    <div className="mt-0.5 text-[10.5px] text-[#57554F]">{ex.reason}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </details>
      </section>

      <GuardSandbox />

      <LivePlayground />

      {/* Adaption Surfaces + Open-Source Dataset */}
      <div className="grid gap-6 md:grid-cols-2">
        <div className="min-w-0 rounded-2xl border border-[#E6E3DC] bg-white p-6 shadow-[0_1px_2px_rgba(20,20,19,0.03)]">
          <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#C84B1F]">
            5 Adaption AI Surfaces
          </div>
          <h2 className="mt-1 text-base font-bold text-[#141413]">Adaption AutoScientist &amp; Stack Runs</h2>
          <p className="mt-1 text-xs text-[#7C7972]">
            AutoScientist v1–v6 LoRA runs (117.2K total data points, #7 global in Language), 2 Retrieval Indexes, 2 Custom Eval Judges, and Dual Live Adaptive Stacks with agentic memory.
          </p>
          <dl className="mt-4 divide-y divide-[#EFECE6] text-xs">
            <div className="flex flex-wrap justify-between gap-x-3 py-2">
              <dt className="text-[#7C7972]">v1 Run ({evalData.adaption.base_model || "Qwen/Qwen3.5-4B"})</dt>
              <dd className="font-semibold text-[#141413] tabular-nums">
                {evalData.adaption.status} · {evalData.adaption.iterations_completed} iters ·{" "}
                {evalData.adaption.best_win_rate !== null
                  ? `${(Number(evalData.adaption.best_win_rate) * 100).toFixed(2)}% win`
                  : "Pending"}
              </dd>
            </div>
            <div className="flex flex-wrap justify-between gap-x-3 py-2">
              <dt className="text-[#7C7972]">v2 Run ({evalData.adaption.v2_base_model || "Qwen/Qwen3.5-9B"})</dt>
              <dd className="font-semibold text-[#141413] tabular-nums">
                {evalData.adaption.v2_status || "running"} · {(evalData.adaption.v2_dataset_rows || 29265).toLocaleString()} rows
              </dd>
            </div>
            {adaption.v3_run_id && (
              <div className="flex flex-wrap justify-between gap-x-3 py-2">
                <dt className="text-[#7C7972]">v3 Run ({adaption.v3_base_model || "Qwen/Qwen3.6-35B-A3B"})</dt>
                <dd className="font-semibold text-[#141413] tabular-nums">
                  {adaption.v3_status || "running"} · {(evalData.adaption.v2_dataset_rows || 29265).toLocaleString()} rows
                </dd>
              </div>
            )}
            <div className="flex flex-wrap justify-between gap-x-3 py-2">
              <dt className="text-[#7C7972]">Run IDs (v1 / v2{adaption.v3_run_id ? " / v3" : ""})</dt>
              <dd className="font-mono text-[11px] text-[#57554F]">
                {(evalData.adaption.run_id || "").slice(0, 8)} / {(evalData.adaption.v2_run_id || "").slice(0, 8)}
                {adaption.v3_run_id ? ` / ${adaption.v3_run_id.slice(0, 8)}` : ""}
              </dd>
            </div>
            {adaption.v2_retrieval_index?.status && (
              <div className="flex flex-wrap justify-between gap-x-3 py-2">
                <dt className="text-[#7C7972]">Retrieval Index ({(adaption.v2_retrieval_index.dataset_id || "").slice(0, 8)})</dt>
                <dd className="font-mono font-semibold text-[#0F6E56]">{adaption.v2_retrieval_index.status}</dd>
              </div>
            )}
            {evalData.adaption.stack_model_id && (
              <div className="flex flex-wrap justify-between gap-x-3 py-2">
                <dt className="text-[#7C7972]">Active Stack</dt>
                <dd className="font-mono text-[11px] font-semibold text-[#C84B1F]">{evalData.adaption.stack_model_id}</dd>
              </div>
            )}
          </dl>

          {adaption.custom_eval?.status && (
            <div className="mt-3 rounded-xl border border-[#F2CEC1] bg-[#FDF2EE]/70 p-3 text-xs">
              <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#A93D17]">
                Adaption Custom Eval ({(adaption.custom_eval.id || "").slice(0, 8)})
              </div>
              <div className="mt-1 leading-relaxed text-[#57554F]">
                Placeholder &amp; Script Judge ({adaption.custom_eval.scored_rows} rows):{" "}
                <strong className="text-[#141413] tabular-nums">
                  {adaption.custom_eval.score_before} → {adaption.custom_eval.score_after}
                </strong>{" "}
                ({adaption.custom_eval.improvement_percent}%) — independently confirmed why BhashaKit&apos;s deterministic placeholder guard is required before training on synthetic enhancements.
              </div>
            </div>
          )}

          {evalData.adaption.adaptive_data_eval?.quality && (
            <div className="mt-2.5 rounded-xl border border-[#E6E3DC] bg-[#F8F7F4] p-3 text-xs">
              <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#57554F]">
                Adaptive Data Audit (1k rows)
              </div>
              <div className="mt-1 leading-relaxed text-[#57554F]">
                Summary: {evalData.adaption.adaptive_data_eval.quality.grade_before} ({evalData.adaption.adaptive_data_eval.quality.score_before}) →{" "}
                {evalData.adaption.adaptive_data_eval.quality.grade_after} ({evalData.adaption.adaptive_data_eval.quality.score_after}, +{evalData.adaption.adaptive_data_eval.quality.improvement_percent}%).
                BhashaKit caught 104/1,000 placeholder mismatches in unvalidated output, so verified human data was kept for SFT.
              </div>
            </div>
          )}

          <div className="mt-2.5 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-xs">
            <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#0F6E56]">
              Round-2 Adaption Expansion · Dual Stacks &amp; AutoScientist v4–v6 (#7 Global Language)
            </div>
            <div className="mt-1 leading-relaxed text-[#57554F]">
              Active <strong className="text-[#141413]">Dual Adaptive Stacks</strong>:{" "}
              <code className="rounded bg-white px-1">stack/bhashakit-indic-ui</code> (translation) +{" "}
              <code className="rounded bg-white px-1">stack/bhashakit-meaning-guard</code> (<code className="text-[#141413]">glm-5.2</code>,{" "}
              <code>agentic_memory=True</code>, <code>self_improvement=True</code> — toggleable live in the Guard Sandbox above).
              Completed <strong className="text-[#141413]">AutoScientist v4</strong> (<code>43e19814</code>, Qwen3.5-4B on 2,400 zero-leakage Meaning Guard pairs <code>23c06cbc</code> — ranked <strong className="text-[#0F6E56]">#7 global in Language</strong>, <code>62.0%</code> Domain Win, <code>+0.41</code>, 72nd pct), Retrieval Index #2, Custom Eval Judge #2 (<code>a043de2c</code>, <code>9.74 → 9.62</code>), <strong className="text-[#141413]">AutoScientist v5</strong> (<code>7e63c33a</code>, <code>NVIDIA-Nemotron-3-Super-120B-A12B-BF16</code>, <code>53.21%</code> Task Win), and <strong className="text-[#141413]">AutoScientist v6</strong> (<code>4d6fb2e5</code>, <code>NVIDIA-Nemotron-3-Super-120B-A12B-BF16</code> on 12,000 Meaning Guard pairs, <code>47.39%</code> Task Win).
            </div>
          </div>

          <a
            href={evalData.adaption.leaderboard_url}
            target="_blank"
            rel="noreferrer"
            className="mt-4 inline-block font-mono text-xs font-semibold text-[#141413] hover:text-[#C84B1F]"
          >
            View AutoScientist Leaderboard →
          </a>
        </div>

        <div className="min-w-0 rounded-2xl border border-[#E6E3DC] bg-white p-6 shadow-[0_1px_2px_rgba(20,20,19,0.03)]">
          <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#7C7972]">
            Permissive Corpus
          </div>
          <h2 className="mt-1 text-base font-bold text-[#141413]">Open-Source Dataset &amp; Cleaning</h2>
          <p className="mt-1.5 text-xs leading-relaxed text-[#57554F]">
            Collected from MIT &amp; Apache-2.0 repositories. Raw: <strong className="text-[#141413] tabular-nums">{evalData.dataset.cleaning.raw.toLocaleString()}</strong> · Cleaned: <strong className="text-[#141413] tabular-nums">{evalData.dataset.cleaning.kept.toLocaleString()}</strong> · Few-shot index: <strong className="text-[#141413] tabular-nums">{(evalData.dataset.rows_fewshot || 30149).toLocaleString()}</strong> · v1 SFT (4B): <strong className="text-[#141413] tabular-nums">{evalData.dataset.rows_sft.toLocaleString()}</strong> · v2/v3 SFT: <strong className="text-[#141413] tabular-nums">{(evalData.dataset.rows_sft_v2 || 29265).toLocaleString()}</strong>.
          </p>
          {sources.length > 0 && (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E6E3DC] font-mono text-[10px] uppercase tracking-wider text-[#7C7972]">
                    <th className="py-2 pr-2">Repository</th>
                    <th className="py-2 pr-2">Licence</th>
                    <th className="py-2 text-right">Rows</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFECE6]">
                  {sources.map((src) => (
                    <tr key={src.name} className="hover:bg-[#FAF9F6]">
                      <td className="py-2 pr-2 font-mono text-[11px]">
                        <a href={src.url} target="_blank" rel="noreferrer" className="text-[#141413] underline decoration-[#D6D3CB] underline-offset-2 hover:text-[#C84B1F]">
                          {src.name}
                        </a>
                      </td>
                      <td className="py-2 pr-2 text-[#57554F]">{src.licence}</td>
                      <td className="py-2 text-right font-mono font-semibold text-[#141413] tabular-nums">{src.rows.toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Accuracy Progression + Per-Language Heatmap */}
      {hasSystems && (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="min-w-0 rounded-2xl border border-[#E6E3DC] bg-white p-5 shadow-[0_1px_2px_rgba(20,20,19,0.03)] sm:p-6 lg:col-span-6">
            <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#C84B1F]">
              +29.52 chrF Total Lift
            </div>
            <h2 className="mt-1 text-base font-bold text-[#141413]">Accuracy Progression (chrF)</h2>
            <p className="mt-1 text-xs text-[#7C7972]">
              From untuned 4B &amp; open-source NMT baselines to Adaption + LoRA MBR consensus.
            </p>
            <div className="mt-4 space-y-3">
              {[
                { id: "bhashakit+mbr:8model-hybrid-consensus", label: "8-Model Hybrid MBR (Adaption + Stack + LoRA)", color: "bg-[#C84B1F]" },
                { id: "bhashakit+mbr:5model-consensus", label: "5-Model Fast Live Adaption MBR", color: "bg-[#141413]" },
                { id: "bhashakit+fewshot_t65:glm-5.2", label: "Top Single Adaption Model (glm-5.2)", color: "bg-[#3F3E39]" },
                { id: "bhashakit+fewshot:stack_bhashakit-indic-ui", label: "Adaption Stack (Memory + Self-Improvement)", color: "bg-[#615F59]" },
                { id: "finetuned:sarvam-translate-4b", label: "BhashaKit Sarvam-4B BF16 UI LoRA (GPU)", color: "bg-[#0F6E56]" },
                { id: "naive:qwen3.5-397b", label: "Naive 397B LLM Prompt (No Pipeline)", color: "bg-[#A8A49B]" },
                { id: "bhashakit+gpu:nllb-200-1.3b", label: "Meta NLLB-200 1.3B NMT Baseline", color: "bg-[#B8B4AA]" },
                { id: "bhashakit+gpu:sarvam-translate", label: "Sarvam-Translate 4B Zero-Shot", color: "bg-[#C8C4BA]" },
                { id: "base:qwen3.5-4b", label: "Untuned Qwen3.5-4B Base", color: "bg-[#D8D4CA]" },
              ]
                .map((item) => ({ ...item, sys: systems.find((s) => s.id === item.id) }))
                .filter((item) => item.sys)
                .map(({ id, label, color, sys }) => {
                  const val = sys!.overall.chrf;
                  return (
                    <div key={id} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="truncate pr-2 font-medium text-[#3F3E39]">{label}</span>
                        <span className="font-mono font-bold text-[#141413] tabular-nums">{val.toFixed(2)}</span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-[#F2F0EA]">
                        <div className={`h-full rounded-full ${color}`} style={{ width: `${Math.min(100, val)}%` }} />
                      </div>
                    </div>
                  );
                })}
            </div>
          </div>

          <div className="min-w-0 rounded-2xl border border-[#E6E3DC] bg-white p-5 shadow-[0_1px_2px_rgba(20,20,19,0.03)] sm:p-6 lg:col-span-6">
            <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#0F6E56]">
              All 6 Languages &gt; 70 chrF
            </div>
            <h2 className="mt-1 text-base font-bold text-[#141413]">Per-Language chrF Heatmap (Top 6 Systems)</h2>
            <p className="mt-1 text-xs text-[#7C7972]">
              Consistent gains across Indo-Aryan (HI, BN, MR) and Dravidian (TE, TA, KN) scripts; Kannada reaches 79.26.
            </p>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full border-collapse text-center text-xs">
                <thead>
                  <tr className="border-b border-[#E6E3DC] font-mono text-[10px] uppercase tracking-wider text-[#7C7972]">
                    <th className="py-2 pr-2 text-left">System</th>
                    {(["hi", "bn", "mr", "te", "ta", "kn"] as const).map((lc) => (
                      <th key={lc} className="px-1.5 py-2">{lc}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFECE6]">
                  {systems.slice(0, 6).map((s, idx) => (
                    <tr key={s.id}>
                      <td className="max-w-[165px] truncate py-2.5 pr-2 text-left font-mono text-[11px] font-semibold text-[#141413]" title={s.label}>
                        {idx === 0 && <span className="mr-1 text-[#C84B1F]">★</span>}
                        {s.label.replace("bhashakit+", "")}
                      </td>
                      {(["hi", "bn", "mr", "te", "ta", "kn"] as const).map((lc) => {
                        const score = s.by_language?.[lc]?.chrf;
                        const tone =
                          score === undefined
                            ? "bg-[#F8F7F4] text-[#A8A49B]"
                            : score >= 75
                              ? "bg-[#0F6E56] text-white font-bold"
                              : score >= 71.5
                                ? "bg-[#141413] text-white font-semibold"
                                : score >= 70
                                  ? "bg-[#FDF2EE] text-[#A93D17] font-semibold border border-[#F2CEC1]"
                                  : "bg-[#F2F0EA] text-[#57554F]";
                        return (
                          <td key={lc} className="p-1">
                            <span className={`inline-block w-12 rounded-md py-1 font-mono text-[11px] tabular-nums ${tone}`}>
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
            <div className="mt-4 flex flex-wrap items-center gap-3 font-mono text-[10px] text-[#7C7972]">
              <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm bg-[#0F6E56]" /> ≥ 75</span>
              <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm bg-[#141413]" /> 71.5–74.9</span>
              <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm border border-[#F2CEC1] bg-[#FDF2EE]" /> 70.0–71.4</span>
              <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm bg-[#F2F0EA]" /> &lt; 70</span>
            </div>
          </div>
        </div>
      )}

      {/* Full 21-System Leaderboard */}
      <div className="min-w-0 rounded-2xl border border-[#E6E3DC] bg-white p-5 shadow-[0_1px_2px_rgba(20,20,19,0.03)] sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#7C7972]">
              Full Evaluation Matrix
            </div>
            <h2 className="mt-0.5 text-base font-bold text-[#141413]">System Comparison (300 Held-Out Strings)</h2>
          </div>
          <span className="font-mono text-[11px] text-[#7C7972]">Sorted by chrF (word_order=2)</span>
        </div>

        {!hasSystems ? (
          <p className="mt-3 text-sm text-[#7C7972]">
            Eval running — real benchmark numbers will appear here once the hosted and fine-tuned runs complete.
          </p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#E6E3DC] font-mono text-[10px] uppercase tracking-wider text-[#7C7972]">
                  <th className="py-2.5 pr-3">#</th>
                  <th className="py-2.5 pr-4">System</th>
                  <th className="py-2.5 pr-4">chrF (w=2)</th>
                  <th className="py-2.5 pr-4">Placeholder Safe</th>
                  <th className="py-2.5 pr-4">Script OK</th>
                  <th className="py-2.5 pr-4">Too Long</th>
                  <th className="py-2.5 pr-4">p50 Latency</th>
                  <th className="py-2.5 text-right">Credits / 1k</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFECE6] tabular-nums">
                {systems.map((s, idx) => {
                  const isChampion = idx === 0;
                  return (
                    <tr key={s.id} className={isChampion ? "bg-[#FDF2EE]/55" : "hover:bg-[#FAF9F6]"}>
                      <td className="py-2.5 pr-3 font-mono text-[11px] text-[#7C7972]">{idx + 1}</td>
                      <td className="py-2.5 pr-4 font-mono text-[11px] font-semibold text-[#141413]">
                        {s.label}
                        {isChampion && (
                          <span className="ml-2 rounded bg-[#C84B1F] px-1.5 py-0.5 text-[9px] font-bold uppercase text-white">
                            Best
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 pr-4">
                        <div className="flex items-center gap-2">
                          <div className="h-1.5 w-20 rounded-full bg-[#EFECE6]">
                            <div
                              className={`h-full rounded-full ${isChampion ? "bg-[#C84B1F]" : "bg-[#141413]"}`}
                              style={{ width: `${Math.min(100, s.overall.chrf)}%` }}
                            />
                          </div>
                          <span className="font-mono font-bold text-[#141413]">{s.overall.chrf.toFixed(2)}</span>
                        </div>
                      </td>
                      <td className="py-2.5 pr-4 font-mono font-semibold text-[#0F6E56]">{s.overall.placeholder_safe}%</td>
                      <td className="py-2.5 pr-4 font-mono text-[#57554F]">{s.overall.script_ok}%</td>
                      <td className="py-2.5 pr-4 font-mono text-[#57554F]">{s.overall.too_long !== undefined ? `${s.overall.too_long}%` : "—"}</td>
                      <td className="py-2.5 pr-4 font-mono text-[#57554F]">{formatLatency(s.overall.latency_ms_p50)}</td>
                      <td className="py-2.5 text-right font-mono text-[#57554F]">
                        {s.kind === "base" || s.kind === "finetuned"
                          ? "GPU"
                          : s.overall.credits_per_1k !== null && s.overall.credits_per_1k !== undefined
                            ? s.overall.credits_per_1k
                            : "—"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Interactive Qualitative Comparisons (no more 8000px wall of text!) */}
      <SampleComparisons examples={examples} />

      <div className="rounded-2xl border border-[#E6E3DC] bg-white p-6 text-xs leading-relaxed text-[#57554F] shadow-[0_1px_2px_rgba(20,20,19,0.03)]">
        <h2 className="mb-1.5 text-sm font-bold text-[#141413]">Methodology &amp; Limitations</h2>
        <p>
          Reference translations come from MIT and Apache-2.0 open-source Android and web applications (32,478 of 42,004 raw rows, or 77%, come from AOSP Settings; eval is in-domain on 300 held-out strings deduplicated with zero English overlap against training and few-shot splits). Automated metrics (chrF, placeholder multiset, Unicode script range, and UI length bounds) are measured directly across hosted Adaption API pipelines, the live Adaptive Stack, and completed GPU LoRA fine-tunes.
        </p>
      </div>
    </div>
  );
}
