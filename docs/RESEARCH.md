# BhashaKit: Research Notes, Ablations & Evaluation Methodology

This document records the research design, published methods, controlled evaluations, and honest negative/ablation findings behind **BhashaKit**.

All reported figures come directly from saved artifacts in `ml/` and `web/src/data/` and are reproducible via:
- `python ml/eval_meaning_sealed.py --report` (300-pair unseen semantic meaning evaluation)
- `cd api && FAKE_LLM=1 pytest -v` (automated guard, PR/pair audit, and pipeline verification)

---

## 1. Research Problem

Existing localization checks for Indian-language apps focus exclusively on **syntax** (JSON validity, placeholder matching, Unicode script ratios). Those checks have a blind spot that hurts real users:

> **English source:** `Payment failed. Do not pay again.`  
> **Broken Hindi:** `भुगतान सफल रहा। कृपया दोबारा भुगतान करें।` (*"Payment successful. Please pay again."*)

Every placeholder, glossary term, and Devanagari script check passes at `100%`, yet the meaning is completely inverted. We found a real shipped example in **Signal-Android** (`AGPL-3.0`): `%1$s denied a request to join the group from %2$s.` shipped in Telugu as `%2$s నుండి సమూహంలో చేరమని%1$sమంది అభ్యర్థించారు.` (*"%1$s people requested to join the group from %2$s"* — confirmed by a native Telugu speaker on our team).

**Core research question:** Can a pull-request localization gate catch semantic reversals, swapped amounts/Indic digits, and time-unit mismatches across 6 Indian languages (`hi`, `bn`, `mr`, `te`, `ta`, `kn`) with **high recall and low false-alarm rate (< 5%)** while showing engineers in plain English what their users will actually read?

---

## 2. Published Methods Used

| Method | How BhashaKit Uses It | Code Location | Reference |
|---|---|---|---|
| **Minimum Bayes Risk (MBR) Decoding** | Ranks candidate translations across 5 hosted Adaption models (or 8 hybrid models) by pairwise `chrF` consensus after hard guard filtering | `api/bhashakit/consensus.py`, `ml/eval_hosted.py` | Kumar & Byrne, 2004 [1] |
| **chrF / chrF++** | Character + word n-gram F-score used for MBR consensus and held-out translation benchmarking (`word_order=2`) | `ml/score.py`, `api/bhashakit/consensus.py` | Popovic, 2015 [2]; 2017 [3] |
| **sacreBLEU** | Standardized reproducible `chrF` computation | `ml/score.py` | Post, 2018 [4] |
| **BM25 Lexical Retrieval** | Retrieves top-K in-domain MIT/Apache-2.0 UI few-shot examples from a 30,149-pair hybrid index per language | `api/bhashakit/fewshot.py` | Robertson & Zaragoza, 2009 [5] |
| **Low-Rank Adaptation (LoRA)** | Domain-specific fine-tuning on Adaption AutoScientist (`v1–v6`) and GPU `Sarvam-Translate-4B` BF16 LoRA | `ml/adaption_train.py`, `ml/adaption_meaning_v6_12k.py` | Hu et al., 2022 [6] |
| **Cross-Family Back-Translation Verification** | Uses a model from a different family (`glm-5.2` / `stack/bhashakit-meaning-guard`) than the translator (`deepseek-v4.1-flash-1017`) to literally back-read translations into English with untrusted-data prompt-injection framing | `api/bhashakit/meaning.py` | — |
| **Deterministic Script & Numeral Normalization** | Normalizes Indic digits across 6 Unicode blocks (`०–९`, `০–৯`, `౦–౯`, `௦–௯`, `೦–೯`), Indian lakh commas (`1,00,000`), currency symbols, 6-language time units, placeholders, HTML entities, emails, and chat preambles | `api/bhashakit/meaning.py`, `api/bhashakit/mask.py`, `api/bhashakit/checks.py` | — |

---

## 3. Sealed Unseen Meaning Evaluation (300 Pairs)

### Experimental Protocol (Zero Leakage)
- **Sources:** Unseen public open-source Android apps — **Signal-Android** (`AGPL-3.0`) and **NewPipe** (`GPL-3.0`), verified to have **0.0% English overlap** with all 30,149 training/few-shot rows, all 300 translation eval rows, and all 60 practice pairs.
- **Design:** `300` pairs (`50` per language: `25` untouched human translations + `25` English-perturbed wrong pairs across 10 error categories, including **4 unseen error categories** never used during practice: `permission_visibility_flip`, `direction_role_flip`, `temporal_condition_flip`, `scope_quantifier_flip`).
- **Why English-only perturbation:** Keeping the authentic human Indic translation completely untouched guarantees zero synthetic Indic artifacts and avoids artificially easy detection.
- **Single-shot freeze:** The checker (`api/bhashakit/meaning.py`) was frozen after passing the 60-pair practice gate (`30/30` caught, `0/30` false alarms) and evaluated **once** on `ml/data/eval/meaning_sealed.jsonl`. We never tuned prompts against the sealed set.

### Results (`ml/data/eval/meaning_sealed_results.json`, `meaning_bt_similarity_results.json`, & `meaning_plain_glm_results.json`)

| System | Wrong Caught (Recall) | False Alarms (FPR) | Accuracy | Unchecked |
|---|---:|---:|---:|---:|
| Old technical checks (`run_checks` only) | 0/150 (0.0%) | 0/150 (0.0%) | 50.0% | 0 |
| Back-translation + `chrF` similarity (`glm-5.2`, `<70`, `ml/eval_backtranslation_similarity.py`) | 92/150 (61.3%) | 54/150 (36.0%) | 62.7% | 0 |
| Plain `"is this translation correct?"` prompt (`deepseek-v4.1-flash-1017`) | 138/150 (92.0%) | 18/150 (12.0%) | 90.0% | 0 |
| Plain prompt control on same model (`glm-5.2`, `ml/eval_plain_prompt_same_model.py`) | **143/150 (95.3%)** | 5/150 (3.3%) | **96.0%** | 0 |
| **BhashaKit Meaning Guard (`glm-5.2` + deterministic digits/time)** | 138/150 (92.0%) | **4/150 (2.7%)** | 94.7% | 0 |

**Per-language breakdown (25 wrong / 25 right each):**
- Hindi: `22/25` caught (`1` FA) · Bengali: `24/25` (`0` FA) · Marathi: `24/25` (`2` FA) · Telugu: `22/25` (`0` FA) · Tamil: `23/25` (`0` FA) · Kannada: `23/25` (`1` FA).

**Deterministic guard verification (`ml/data/eval/meaning_sealed.jsonl`):** Running the updated deterministic number, 0–10 Indic word, Indian scale (`hazaar`/`lakh`/`crore`), currency, and time-unit guards (`check_numbers_and_time_detailed`) across all **150** real untouched Signal/NewPipe `"same"` pairs yields **`0/150` false alarms (`0.0%`)**, while catching **`23/24`** numeric/time-unit wrong rows deterministically without an LLM call.

**Same-model interpretation:** On `glm-5.2`, a bare plain prompt matches BhashaKit's accuracy (`96.0%` vs `94.7%`), so the earlier improvement over DeepSeek came from the stronger model rather than prompting alone. BhashaKit's engineering value is the plain-English *Reads as* read-back, deterministic offline checks (digits, Indic number words, lakh/crore scales, currency, time units, placeholders, ICU), re-verified replacement fixes, and PR line annotations / SARIF 2.1.0 integration.

### Honest Error Analysis
- **Hardest unseen category:** Subtle `permission_visibility_flip` (`14/18`, `77.8%`) and `direction_role_flip` (`15/18`, `83.3%`) in long multi-clause UI dialogs.
- **False alarms (`4/150 = 2.7%`):** Marathi accounted for `2/4` false alarms on idiomatic Signal phrasing; Bengali, Telugu, and Tamil had `0/25` false alarms. All 4 false-alarm examples and sample misses are inspectable directly in `/model`.

---

## 4. Translation Quality & Native-Speaker Validation

### Held-Out Translation Benchmark (300 MIT/Apache-2.0 Strings)
- **Zero overlap** between `ml/data/clean/train.jsonl` and `ml/data/eval/eval.jsonl` (`50` strings × 6 languages).
- **Progression:**
  - Untuned `Qwen3.5-4B` base: `43.74 chrF` (`90.3%` placeholder safe)
  - Meta `NLLB-200 1.3B` baseline: `55.72 chrF` (`99.3%` safe)
  - Naive `Qwen3.5-397B` (no BhashaKit pipeline): `56.20 chrF` (`99.3%` safe)
  - `Sarvam-Translate-4B` BF16 UI LoRA (GPU, zero few-shot): `63.23 chrF` (`100.0%` safe, `+8.05` over zero-shot Sarvam)
  - Live default (`deepseek-v4.1-flash-1017` + 30k BM25 + guards): **`71.15 chrF`** (`100.0%` safe, `198 ms` p50)
  - Live 5-model Adaption MBR consensus: **`72.68 chrF`** (`100.0%` safe)
  - Offline 8-model hybrid MBR (Adaption + Stack + Sarvam-4B LoRA): **`73.26 chrF`** (`100.0%` safe, `+29.52` over 4B base)
- **Real-app subset (125 real-app strings):** `+1.5 chrF` gain (`65.1 → 66.6`, `100%` placeholder safe).

### Blind Native-Speaker A/B Evaluation (`ml/data/eval/human_ab.csv`)
- Conducted blind A/B preference judging (system identities hidden during rating) on **Hindi (`hi`)** and **Telugu (`te`)**:
  - **Hindi (`5` pairs):** `3` BhashaKit wins, `2` ties, `0` losses (`100%` non-tie win rate)
  - **Telugu (`5` pairs):** `2` BhashaKit wins, `2` ties, `1` loss (`66.7%` non-tie win rate)
  - **Combined (`10` rated pairs out of `ml/data/eval/human_ab.csv`):** **`5` wins, `4` ties, `1` loss (`83.3%` non-tie win rate)**
- **Honest scope:** Only 10 rows (`hi` + `te`) have been rated so far; remaining rows (`bn`, `mr`, `ta`, `kn`) in `human_ab.csv` are unrated / pending.

---

## 5. Adaption Platform Experiments & Honest Ablations (`v1–v6`)

We intentionally keep and report **negative/ablation outcomes** alongside wins:

| Experiment | Adaption Surface | Outcome | Engineering Takeaway |
|---|---|---|---|
| **Adaptive Data Audit (`3ef11f8a`, 1k rows)** | `client.datasets.adapt` | Summary grade `C (5.0) → B (8.1)`, **but** BhashaKit caught `104/1,000` unvalidated placeholder breaks | Confirmed deterministic placeholder masking must gate synthetic rewrites before SFT; we kept verified human SFT data. |
| **Custom Eval #1 (`22928f1f`, 100 rows)** | `datasets.custom_evals` | Placeholder/script judge scored `9.58 → 8.86` (`-7.5%`) | Independently corroborated our deterministic placeholder finding. |
| **Custom Eval #2 (`a043de2c`, 100 rows)** | `datasets.custom_evals` | Semantic faithfulness judge scored `9.74 → 9.62` (`-1.2%`) | Independently showed unvalidated LLM rewrites introduce subtle semantic drift, motivating our Meaning Guard. |
| **AutoScientist `v1` (`45b65f2e`, `Qwen3.5-4B`)** | `client.autoscientist` | `64.06%` Task Win · `+12.7 chrF` over untuned 4B (`43.74 → 56.41`, `62.93` w/ BM25) | Strong compact translation gain via LoRA on clean 15k MIT/Apache-2.0 UI pairs. |
| **AutoScientist `v2` & `v3` (`75aba836` 9B, `31111113` 35B-A3B)** | `client.autoscientist` | `50.0%` & `46.26%` Task Win on 29.3k corpus (`c5ace86b`) | Larger base models already start stronger, narrowing single-epoch LoRA win-rate margin. |
| **AutoScientist `v4` (`43e19814`, `Qwen3.5-4B` Meaning Guard)** | `client.autoscientist` | `40.74%` Task Win, **`62.0%` Domain Win (`+0.41`, `#7` global in Language, 72nd pct)** on 2,400 zero-leakage Meaning Guard pairs (`23c06cbc`) | **Honest ablation:** Ranked `#7` globally in Language, yet a 4B model is still too small to match `glm-5.2` (`94.7%` sealed accuracy) for subtle 6-language polarity detection — so production keeps `glm-5.2` / `stack/bhashakit-meaning-guard`. |
| **AutoScientist `v5` (`7e63c33a`, `NVIDIA-Nemotron-3-Super-120B-A12B`)** | `client.autoscientist` | `53.21%` Task Win on 29.3k UI corpus (`download_available=True`) | Beat both `v2` (9B) and `v3` (35B-A3B) on the 29.3k corpus. |
| **AutoScientist `v6` (`4d6fb2e5`, `NVIDIA-Nemotron-3-Super-120B-A12B`)** | `client.autoscientist` | **`47.39%` Task Win** (`+6.65%` over `v4` 4B) on 12,000 zero-leakage Meaning Guard v2 pairs (`d67bc69b`, `download_available=True`) | Scaling the Meaning Guard task from 4B (`2.4K`) to 120B-A12B (`12K`) lifted Task Win by `+6.65%`; `v1–v6` totals **6 runs, 117.2K data points, #7 global in Language (73rd pct)**. |
| **Dual Adaptive Stacks (`86c5a842` & `81a9f63a`)** | `client.responses` | `stack/bhashakit-indic-ui` (`68.94 chrF`) + `stack/bhashakit-meaning-guard` (`glm-5.2`, `agentic_memory=True`, `self_improvement=True`) | Live toggleable in `/model#guard-sandbox` and tracked in `/api/metrics`. |

---

## 6. Known Limits

1. **Offline / Keyless Mode:** Without `ADAPTION_API_KEY`, semantic meaning checks cannot run; technical + deterministic Indic digit/currency/time checks still execute and confidence is capped at `<= 75` (`Meaning not checked`).
2. **Domain Scope:** Benchmarked on short mobile/web UI copy (Android Settings, Signal, NewPipe, Cartly, Excalidraw, Uptime Kuma, Zulip, Thunderbird). Long-form legal/medical prose is out of scope without human review.
3. **Human Evaluation Coverage:** Blind native-speaker A/B judging covers Hindi and Telugu (`10` pairs); Bengali, Marathi, Tamil, and Kannada remain automated-eval only.

---

## 7. References

1. Shankar Kumar & William Byrne (2004). *Minimum Bayes-Risk Decoding for Statistical Machine Translation.* HLT-NAACL 2004.
2. Maja Popovic (2015). *chrF: character n-gram F-score for automatic MT evaluation.* WMT 2015.
3. Maja Popovic (2017). *chrF++: words helping character n-grams.* WMT 2017.
4. Matt Post (2018). *A Call for Clarity in Reporting BLEU Scores.* WMT 2018.
5. Stephen Robertson & Hugo Zaragoza (2009). *The Probabilistic Relevance Framework: BM25 and Beyond.* Foundations and Trends in Information Retrieval.
6. Edward J. Hu et al. (2022). *LoRA: Low-Rank Adaptation of Large Language Models.* ICLR 2022.
