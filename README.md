# BhashaKit — Make Any App Speak Bharat

> **Live App:** [https://bhashakit.vercel.app](https://bhashakit.vercel.app) · **Demo Video (2:51 HD):** [https://youtu.be/Lxkr5vAKtUE](https://youtu.be/Lxkr5vAKtUE) · **Live API:** [https://bhashakit-api.onrender.com/api/health](https://bhashakit-api.onrender.com/api/health) · **Live PR Repo:** [car-ui/bhashakit-demo-shop](https://github.com/car-ui/bhashakit-demo-shop)

Make any web, Flutter, or Android app speak 6 Indian languages (`hi`, `bn`, `mr`, `te`, `ta`, `kn`) in one click — with zero broken placeholders, automated script/glossary/ICU verification, human-in-the-loop fuzzy Translation Memory, an AI-agent MCP server, and Adaption multi-model `chrF` Minimum Bayes Risk (MBR) consensus reaching **73.26 chrF** (**100.0%** placeholder & script safe, all 6 languages > 70 chrF).

![BhashaKit Landing Page — Interactive 6-Language Localization Diff Preview](docs/screenshots/home.png)

---

## Product Showcase

### 1. Live Interactive Sample App Demo & One-Click GitHub PR (`/demo`)
Localize all 82 UI strings across Cartly's 5 screens, toggle any Indic script or `+35%` **Pseudo-L10n** overflow stress test, inspect inline placeholder pills, and open a real Pull Request directly on [`car-ui/bhashakit-demo-shop`](https://github.com/car-ui/bhashakit-demo-shop). Dynamic `Step 1 / 2 / 3` guidance strips and the floating **`Guide (0/4)`** walkthrough drawer guide first-time visitors through every workflow automatically.

![Cartly Sample App Localized in Tamil with Live Phone Preview and Open PR](docs/screenshots/demo-localized.png)

### 2. Localization Workbench (`/translate`)
Paste any public GitHub repo URL, upload or paste `i18next`/`next-intl` JSON, **Flutter `.arb`** (preserving `@key.description` as LLM context), **Android `strings.xml`**, or **XLIFF 1.2**, or scan hardcoded React/Next.js **JSX/TSX** components. Includes Pre-flight i18n Audit, `5-Model chrF MBR Consensus` toggle, dark-editor file diff preview, and `.zip` + CI workflow export.

![Translate Repo Workbench — 4 i18n Formats and JSX/TSX Scanner](docs/screenshots/translate.png)

### 3. Glass-Box `"Try to Break the Guard"` Sandbox (`/model#guard-sandbox`)
Test BhashaKit's real Python deterministic guardrail engine (`POST /api/check`) live against broken-LLM failure modes (*dropped `{{amount}}` placeholder*, *translated locked `UPI` glossary*, *Hinglish/Latin script leak*, *corrupted ICU plural syntax*, *3× button overflow*) — then click **Auto-Fix with Adaption AI** to watch BhashaKit repair the broken string and flip every check to `PASS` live.

![Try to Break the Guard — Deterministic i18n Safety Trace](docs/screenshots/guard-sandbox.png)

### 4. Transparent 21-System Benchmarks & Per-Language Heatmap (`/model`)
Includes a live **Single Model vs Multi-Model MBR Playground**, **Accuracy Progression** chart (`+29.52 chrF` lift from untuned 4B base), **Per-Language `chrF` Heatmap** (all 6 languages > 70 chrF, Kannada `79.26`), full 21-system leaderboard, and interactive collapsible held-out comparisons.

![Accuracy Progression and Per-Language chrF Heatmap](docs/screenshots/benchmarks.png)

---

## Key Capabilities
- **Multi-format i18n extraction & rebuild:** `i18next` / `next-intl` ICU JSON, **Flutter `.arb`** (preserving `@key.description` as LLM context), Android `res/values/strings.xml`, and XLIFF 1.2 (`.xlf` / `.xliff`).
- **Placeholder, ICU & glossary protection:** Masks `{{var}}`, `%1$s`, `<xliff:g>`, HTML/Trans tags, URLs, emails, and newlines (`mask.py`), enforces protected terms (`UPI`, `OTP`, brand names), and validates ICU plural/select syntax.
- **Pre-flight i18n audit & JSX scanner:** Detects concatenation/unmasked variable risks, auto-suggests glossary terms (`audit.py`), and scans raw React/Next.js JSX/TSX components for hardcoded English strings (`scan_jsx.py` + `/api/scan-code`).
- **30k Hybrid BM25 few-shot retrieval:** Word + bigram + stem-prefix + placeholder-aware BM25 retrieval (`fewshot.py`) across 30,149 cleaned open-source Indic UI pairs.
- **Multi-Model `chrF` MBR Consensus:** Runs parallel inference across Adaption models (`deepseek-v4-flash`, `glm-5.2`, `glm-5.3-flash`, `deepseek-v4.1-flash-1017`, `qwen-SEA-LION-v5-397b-a17b-plus` in fast 5-model live mode at **72.68 chrF**, full 8-model pure Adaption MBR incl. `stack/bhashakit-indic-ui` at **72.96 chrF**, and 8-model hybrid Adaption + Sarvam-4B UI LoRA MBR at **73.26 chrF**).
- **Automated verification & batched auto-fix:** Checks placeholder multisets, target Unicode script (`>= 60%` ignoring uppercase acronyms), non-English output, glossary terms, ICU plural categories, and UI length bounds, with per-string confidence scoring, batched retry, and safe English fallback.
- **Human-in-the-Loop Fuzzy TM, CLI & MCP Server:** SQLite/Postgres exact + fuzzy Translation Memory (`tm.py` + `POST /api/tm/feedback`), diff-aware CLI sync (`.bhashakit-lock.json`), `+35%` Pseudo-L10n (`pseudoloc`), stdio **MCP Server** (`python -m bhashakit.mcp_server`), and one-click GitHub PR creation.
- **Guided First-Time Experience:** Floating **`Guide (0/4)`** walkthrough checklist, dynamic `Step 1 / 2 / 3` workspace coaching bars, and the zero-latency **`Try to Break the Guard`** adversarial sandbox.

---

## Architecture

```text
GitHub Repo / File Upload / Paste / Raw JSX-TSX
  │
  ▼
Extractors (JSON / Flutter .arb / Android XML / XLIFF 1.2 / JSX Scanner) + Pre-flight Audit
  │
  ▼
Mask Placeholders + 30k Hybrid BM25 Few-Shot Retrieval + Exact & Fuzzy TM Lookup
  │
  ▼
Adaption Inference (Single Model / Multi-Model chrF MBR Consensus / Adaptive Stack)
  │
  ▼
Deterministic Guardrails (Placeholder, Script, Glossary, ICU, Length) + Batched Auto-Fix
  │
  ▼
Live Preview (+ Pseudo-L10n +35%) / .zip + REPORT.md / GitHub PR / CLI CI Gate / MCP Server
```

---

## How Adaption Is Used (5 Platform Surfaces)

- **Hosted Inference & 5-Model MBR Consensus (`client.chat.completions`):**
  - `deepseek-v4-flash` (**71.40 chrF**), `glm-5.2` (**71.40 chrF**), `glm-5.3-flash` (**71.37 chrF**), `deepseek-v4.1-flash-1017` (**71.15 chrF**, **198.3 ms** p50), and `qwen-SEA-LION-v5-397b-a17b-plus` (**70.77 chrF**).
  - Combined via **5-model `chrF` MBR consensus** (`translate_batch_consensus`), reaching **72.68 chrF** with **100.0%** placeholder safety and **100.0%** script accuracy.
- **Adaptive Stack (`client.responses`):**
  - Active Stack `stack/bhashakit-indic-ui` (`86c5a842…`) with `agentic_memory=True`, `self_improvement=True`, and opt-in `ADAPTION_STACK_FILE_SEARCH=1` hybrid `file_search` over `c5ace86b…` (**68.94 chrF** overall, **71.99** on Bengali).
- **AutoScientist LoRA Fine-Tuning:**
  - `v1` run `45b65f2e…` (`Qwen/Qwen3.5-4B`, `15,000` rows, `dataset_id: 05b615f8…`) succeeded at **64.06%** win rate (`56.41` zero-shot / **62.93** w/ BM25).
  - `v2` run `75aba836…` (`Qwen/Qwen3.5-9B`, `29,265` rows, `dataset_id: c5ace86b…`, Retrieval Index `status: succeeded`) succeeded (`2/2` iters, `56.54` in 4-bit).
  - `v3` run `31111113…` (`Qwen/Qwen3.6-35B-A3B`, `29,265` rows, `recommend_hyperparams` LoRA) succeeded (`2/2` iters, `46.26%` win rate).
- **Adaptive Data & Custom Evals (`client.datasets` + `client.datasets.custom_evals`):**
  - Audited 1k sample (`3ef11f8a…`, summary `C 5.0 -> B 8.1` vs raw percentile `B 8.2 -> B 8.1`); BhashaKit caught `104/1,000` placeholder mismatches in unvalidated enhanced output and applied its technical-term Visualize insight to `prompts.py`.
  - Registered domain-specific Adaption Custom Eval `bhashakit-indic-ui-placeholder-script-eval` (`22928f1f…`), which scored `9.58 -> 8.86` (`-7.5%`, 100 rows) — independently confirming why deterministic placeholder validation is mandatory before training on synthetic enhancements.

---

## Evaluation (300 Held-Out Human Strings)

50 held-out strings per language (`hi`, `bn`, `mr`, `te`, `ta`, `kn`) with zero English overlap against training and few-shot splits:

| System | chrF (word_order=2) | Placeholder Safe | Script OK | Too Long | Median Latency | Credits / 1k |
|---|---:|---:|---:|---:|---:|---:|
| `bhashakit+mbr:8model-hybrid-consensus` (Adaption MBR + Stack + Sarvam-4B LoRA) | **73.26** | **100.0%** | **100.0%** | 5.7% | 23.7s | — |
| `bhashakit+mbr:8model-adaption-consensus` (8-model pure Adaption MBR incl. Stack) | 72.96 | **100.0%** | **100.0%** | 5.7% | 23.7s | — |
| `bhashakit+mbr:5model-consensus` (5-model fast live MBR) | 72.68 | **100.0%** | **100.0%** | 5.7% | 5.8s | — |
| `bhashakit+fewshot_t65:glm-5.2` | 71.42 | **100.0%** | **100.0%** | 5.7% | 2.4s | 0.0037 |
| `bhashakit+fewshot:deepseek-v4-flash` | 71.40 | **100.0%** | **100.0%** | 4.3% | 609 ms | 0.0118 |
| `bhashakit+fewshot:glm-5.2` | 71.40 | **100.0%** | **100.0%** | 5.7% | 2.1s | 0.0020 |
| `bhashakit+fewshot:glm-5.3-flash` | 71.37 | **100.0%** | **100.0%** | 4.3% | 5.8s | 0.0118 |
| `bhashakit+fewshot:deepseek-v4.1-flash-1017` | 71.15 | **100.0%** | **100.0%** | 4.3% | **198 ms** | — |
| `bhashakit+fewshot:qwen-SEA-LION-v5-397b-a17b-plus` | 70.77 | **100.0%** | **100.0%** | 5.7% | 226 ms | 0.0005 |
| `bhashakit+fewshot:stack_bhashakit-indic-ui` (Adaptive Stack) | 68.94 | 99.7% | **100.0%** | 5.7% | 23.7s | 0.0082 |
| `bhashakit+fewshot:gemma-4-31b-it` | 68.62 | **100.0%** | **100.0%** | 4.3% | 387 ms | 0.0007 |
| `bhashakit+fewshot:gemma-4-26b-a4b-it` | 68.60 | **100.0%** | **100.0%** | 4.3% | 331 ms | 0.0270 |
| `bhashakit+fewshot:qwen3.5-397b` | 64.71 | **100.0%** | **100.0%** | 4.3% | 518 ms | 0.1616 |
| `finetuned:sarvam-translate-4b` (BF16 UI LoRA, 18k pairs, zero few-shots) | 63.23 | **100.0%** | **100.0%** | 4.3% | 108 ms | GPU |
| `finetuned+fewshot:qwen3.5-4b` (AutoScientist 4B bf16 + BM25) | 62.93 | 99.7% | **100.0%** | 10.0% | 1.1s | GPU |
| `finetuned+fewshot:qwen3.5-9b` (AutoScientist 9B 4-bit + BM25) | 56.54 | 99.7% | 99.3% | 4.3% | 1.0s | GPU |
| `finetuned:qwen3.5-4b` (AutoScientist 4B zero-shot) | 56.41 | 99.7% | **100.0%** | **2.9%** | 993 ms | GPU |
| `naive:qwen3.5-397b` | 56.20 | 99.3% | **100.0%** | 7.1% | 3.8s | 0.1027 |
| `bhashakit+gpu:nllb-200-1.3b` (Meta NLLB-200 1.3B NMT) | 55.72 | 99.3% | **100.0%** | 4.3% | **54 ms** | GPU |
| `bhashakit+gpu:sarvam-translate` (Sarvam-Translate 4B zero-shot) | 55.18 | 98.0% | **100.0%** | 4.3% | 104 ms | GPU |
| `base:qwen3.5-4b` (untuned 4B) | 43.74 | 90.3% | **100.0%** | 8.6% | 708 ms | GPU |

**Per-language `chrF` for `bhashakit+mbr:8model-hybrid-consensus` (all 6 languages > 70 chrF):** Hindi `70.08` · Bengali `74.86` · Marathi `71.89` · Telugu `71.15` · Tamil `71.55` · Kannada `79.26`.

---

## Developer CLI

Run from `api/` via `python -m bhashakit` (auto-loads `.env` via `python-dotenv`):

```bash
cd api

# 1. Pre-flight i18n audit (--strict exits non-zero on warnings)
python -m bhashakit audit ../web/public/sample/en.json --strict

# 2. Translate into Indic languages (--consensus enables 5-model chrF MBR)
python -m bhashakit translate ../web/public/sample/en.json --lang hi,ta --out ./out
python -m bhashakit translate ../web/public/sample/en.json --lang hi,kn --out ./out --consensus

# 3. Verify translated locale against source (placeholder, script, glossary, length)
python -m bhashakit check ../web/public/sample/en.json ./out/hi.json --lang hi

# 4. Initialize bhashakit.config.json (+ optional GitHub Action) and run diff-aware incremental sync (.bhashakit-lock.json)
python -m bhashakit init ../web/public/sample/en.json --lang hi,ta,kn --out ./out --consensus --ci
python -m bhashakit sync --config bhashakit.config.json

# 5. Scan React/Next.js JSX/TSX code for hardcoded English UI strings (multi-line & {var}-aware)
python -m bhashakit scan-code ../web/src/components --out suggested_en.json

# 6. Generate +35% expanded pseudo-localized file to catch UI overflow before translating
python -m bhashakit pseudoloc ../web/public/sample/en.json --out ./out/pseudo.json

# 7. Check environment, Adaption SDK, 30k BM25 index, and TM cache health
python -m bhashakit doctor

# 8. Run BhashaKit MCP Server (stdio JSON-RPC 2.0 for OxCode / Cursor / Claude Code / Antigravity)
python -m bhashakit.mcp_server
```

### MCP Client Config (OxCode / Cursor / Claude Code / Antigravity)
```json
{
  "mcpServers": {
    "bhashakit": {
      "command": "python",
      "args": ["-m", "bhashakit.mcp_server"],
      "cwd": "./api",
      "env": { "ADAPTION_API_KEY": "${ADAPTION_API_KEY}" }
    }
  }
}
```

---

## API Endpoints

| Method | Endpoint | Purpose |
|---|---|---|
| `GET` | `/api/health` | Service status, DB backend, and fake/live mode |
| `GET` | `/api/metrics` | Live uptime, request/consensus counters, TM stats, and daily budget snapshot |
| `GET` | `/api/languages` | Supported Indic language metadata |
| `GET` | `/api/tm/stats` | Translation Memory entry count and per-language breakdown |
| `POST` | `/api/tm/feedback` | Save verified human-in-the-loop edits into Translation Memory |
| `POST` | `/api/scan-code` | Scan React/Next.js JSX/TSX source for hardcoded UI strings |
| `POST` | `/api/check` | Run deterministic placeholder, Indic script, glossary, ICU, and length checks over HTTP |
| `GET` | `/api/sample` | Bundled Cartly sample `en.json` units |
| `POST` | `/api/extract` | Parse JSON / Flutter `.arb` / Android XML / XLIFF + run pre-flight audit |
| `POST` | `/api/repo/scan` | Scan a public GitHub repo for locale files |
| `POST` | `/api/repo/extract` | Fetch and extract a locale file from a public GitHub repo |
| `POST` | `/api/translate` | Translate units (single model or `consensus: true` 5-model MBR) with TM cache & auto-fix |
| `POST` | `/api/build` | Rebuild translated JSON / Flutter `.arb` / Android XML / XLIFF files |
| `POST` | `/api/pr` | Open a localization Pull Request on [`car-ui/bhashakit-demo-shop`](https://github.com/car-ui/bhashakit-demo-shop) |

---

## Tech Stack & Project Layout

- **Frontend (`web/`):** Next.js 16 (App Router, TypeScript, Tailwind CSS), `Plus Jakarta Sans` + `JetBrains Mono` + Noto Indic typography, `i18next` / `react-i18next`, `jszip`, Playwright E2E
- **Backend (`api/`):** FastAPI, SQLAlchemy 2, `lxml`, `rank-bm25`, `PyGithub`, `httpx`
- **ML & Eval (`ml/`):** Adaption SDK (`adaption==0.21.0`), AutoScientist LoRA configs, `eval_hosted.py`, `score.py`, `export_eval.py`

```text
bhashakit/
├── api/
│   ├── app/              # FastAPI routes, schemas, thread-safe rate limiter, /api/metrics
│   ├── bhashakit/        # Extractors/builders (JSON/ARB/XML/XLIFF), mask, checks, fewshot, consensus, tm, scan_jsx, pseudoloc, mcp_server, cli
│   └── tests/            # Pytest unit & integration suite (49 tests)
├── web/
│   ├── src/app/          # Landing (interactive split diff), /demo (+ Pseudo-L10n & Open PR), /translate (+ Scan JSX), /model (+ Live Playground & Guard Sandbox)
│   ├── src/components/   # JudgeGuide, GuardSandbox, LivePlayground, SampleComparisons, PhoneFrame, DiffPreview, ReviewTable
│   ├── src/data/         # Exported eval.json (21 systems)
│   └── e2e/              # Playwright E2E suite (5 tests, desktop 1280px & mobile 390px)
├── ml/
│   ├── data/             # Cleaned datasets, eval.jsonl, runs.json, SOURCES.md
│   └── out/              # Per-system 300-row prediction files (.jsonl)
├── docs/screenshots/     # 2× retina screenshots embedded in README
├── demo-repo-template/   # Seed template pushed to car-ui/bhashakit-demo-shop for live PRs
└── docker-compose.yml    # One-command full-stack container setup
```

---

## Run Locally & Verify

### Option A: One-Command Docker Compose
```bash
ADAPTION_API_KEY=your_key docker compose up --build
# Or offline deterministic mode:
FAKE_LLM=1 docker compose up --build
```

### Option B: Manual (API + Web)
#### 1. API
```bash
cd api
python -m venv ../.venv
# Windows: ..\.venv\Scripts\activate
# Linux/macOS: source ../.venv/bin/activate
pip install -r requirements.txt -r requirements-dev.txt
cp .env.example .env
# Set FAKE_LLM=1 in .env for offline/deterministic mode, or set ADAPTION_API_KEY (+ optional GITHUB_TOKEN & DEMO_REPO)
uvicorn app.main:app --port 8000
```

#### 2. Web
```bash
cd web
pnpm install
pnpm dev
```

#### 3. Tests & Build
```bash
# API tests (49 tests)
cd api
FAKE_LLM=1 pytest -v

# Web lint, production build & Playwright E2E (with API on :8000 and web on :3000)
cd ../web
pnpm lint
pnpm build
BASE_URL=http://127.0.0.1:3000 pnpm exec playwright test --reporter=list
```

---

## Who It's For & Known Limits
- **Audience:** Indian app developers, startups, and open-source maintainers reaching Bharat's 870M+ Indic-language internet users (98% of 886M users, IAMAI-Kantar 2024) without breaking UI placeholders.
- **Repo limits:** Real-repo mode supports **public GitHub repositories only**, up to the **first 500 strings** (with a truncation warning) and **3 languages** per run.
- **Rate & budget guards:** `60 req/min` and `600 req/hour` per IP on `/api/translate`, `20,000` strings/day global budget guard (`503` when reached while cached demo remains available), plus `10 PRs/hour` global on `/api/pr` (in-memory).
- **Supported formats:** `i18next` / `next-intl` JSON, Flutter `.arb`, Android `res/values/strings.xml`, XLIFF 1.2 (`.xlf` / `.xliff`), plus JSX/TSX hardcoded-string scanning (`scan-code` & `/api/scan-code`).
- **Dataset & eval transparency:** `32,478` of `42,004` raw rows (`77%`) come from AOSP Settings; the 300-string eval is in-domain with zero English overlap against training and few-shot splits.

## Dataset Sources & Team
All training, few-shot, and evaluation rows are derived strictly from MIT and Apache-2.0 open-source repositories. See [NOTICE.md](NOTICE.md) and [ml/data/SOURCES.md](ml/data/SOURCES.md).

- `car-ui`
- `sricharanreddycheruku`
- `TheOrangeCarXX`
