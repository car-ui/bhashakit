# BhashaKit

Make any web or Android app speak 6 Indian languages (`hi`, `bn`, `mr`, `te`, `ta`, `kn`) in one click.

## What it does
- Extracts UI strings from `i18next` / `next-intl` ICU JSON, Android `res/values/strings.xml`, and XLIFF 1.2 (`.xlf` / `.xliff`).
- Protects placeholders (`{{var}}`, `%1$s`, `<xliff:g>`, HTML/Trans tags, URLs, newlines) and glossary terms (`UPI`, `OTP`, brand names).
- Translates using Adaption AI with BM25 few-shot retrieval from real open-source Indian app locales.
- Verifies every translation automatically (placeholder multiset, target Unicode script >= 60% ignoring uppercase tech acronyms, non-English, glossary, ICU plural categories, and UI length) with per-string confidence scoring, auto-fix retry, and fallback model loop.
- Previews the live Cartly demo app in any language, exports a `.zip` language pack with `REPORT.md`, or opens a GitHub Pull Request on the demo repo.

## Architecture
`GitHub Repo / Upload -> Extractors (JSON/Android) -> Mask + BM25 Few-Shot -> Adaption API (with fallback) -> Automated Checks + Auto-Fix -> Live Preview / Zip / GitHub PR`

## Who it's for
Indian app developers, startups, and open-source maintainers who want to reach Bharat's 870M+ Indic-language internet users (98% of 886M users, IAMAI-Kantar 2024) without breaking UI placeholders.

## Evaluation (300 Held-Out Human Strings)
| System | chrF (word_order=2) | Placeholder Safe | Script OK | Too Long | Median Latency | Credits / 1k |
|---|---:|---:|---:|---:|---:|---:|
| `bhashakit+fewshot:deepseek-v4.1-flash-1017` | **70.78** | **100.0%** | **100.0%** | 4.3% | 434.7 ms | — |
| `bhashakit+fewshot:deepseek-v4-flash` | 69.89 | **100.0%** | **100.0%** | **2.9%** | 415.4 ms | **0.0089** |
| `bhashakit+fewshot:qwen-SEA-LION-v5-397b-a17b-plus` | 69.65 | **100.0%** | **100.0%** | 5.7% | **149.2 ms** | 0.0001 |
| `bhashakit+fewshot:stack_bhashakit-indic-ui` (Adaptive Stack) | 68.94 | 99.7% | **100.0%** | 5.7% | 23696.4 ms | 0.0082 |
| `bhashakit+fewshot:gemma-4-31b-it` | 67.01 | **100.0%** | **100.0%** | **2.9%** | 320.2 ms | — |
| `bhashakit+fewshot:qwen3.5-397b` | 64.71 | **100.0%** | **100.0%** | 4.3% | 518.3 ms | 0.1616 |
| `finetuned+fewshot:qwen3.5-4b` (AutoScientist 4B bf16 + BM25) | 62.93 | 99.7% | **100.0%** | 10.0% | 1061.3 ms | — (GPU) |
| `finetuned+fewshot:qwen3.5-9b` (AutoScientist 9B 4-bit + BM25) | 56.54 | 99.7% | 99.3% | 4.3% | 1004.7 ms | — (GPU) |
| `finetuned:qwen3.5-4b` (AutoScientist 4B zero-shot) | 56.41 | 99.7% | **100.0%** | **2.9%** | 993.0 ms | — (GPU) |
| `naive:qwen3.5-397b` | 56.20 | 99.3% | **100.0%** | 7.1% | 3834.7 ms | 0.1027 |
| `base:qwen3.5-4b` (untuned 4B) | 43.74 | 90.3% | **100.0%** | 8.6% | 708.2 ms | — (GPU) |

## Tech stack
- **Frontend:** Next.js (App Router, TypeScript, Tailwind CSS), `i18next` / `react-i18next`, `jszip`
- **Backend:** FastAPI (Python 3.12), SQLAlchemy 2, `lxml`, `rank-bm25`, `PyGithub`, `httpx`
- **AI & Training:** Adaption SDK (`adaption==0.21.0`: Hosted Chat Completions, Adaptive Stacks `responses.create` w/ Agentic Memory + Self-Improvement, Adaptive Data `Grade C -> B`, AutoScientist LoRA fine-tuning `Qwen/Qwen3.5-4B` & `Qwen/Qwen3.5-9B`), hybrid BM25 few-shot retrieval

## Run locally

### 1. API
```bash
cd api
python -m venv ../.venv
# Windows: ..\.venv\Scripts\activate
# Linux/macOS: source ../.venv/bin/activate
pip install -r requirements.txt -r requirements-dev.txt
cp .env.example .env
# Set FAKE_LLM=1 in .env for offline/deterministic mode, or set ADAPTION_API_KEY
uvicorn app.main:app --port 8000
```

### 2. Web
```bash
cd web
pnpm install
pnpm dev
```

## Tests
```bash
cd api
FAKE_LLM=1 pytest
```

## Known limits
- Real-repo mode supports **public GitHub repositories only** and caps extraction at **500 strings** and **3 languages** per run.
- API rate limits: `60 req/min` and `600 req/hour` per IP on `/api/translate`, plus `10 PRs/hour` global on `/api/pr` (in-memory; resets on server restart).
- Only `i18next` / `next-intl` JSON, Android `res/values/strings.xml`, and XLIFF 1.2 (`.xlf` / `.xliff`) are supported (raw hard-coded JSX string extraction is planned for next phase).
- Live inference uses Adaption's hosted API + BM25 few-shot retrieval while the AutoScientist `Qwen/Qwen3.5-4B` fine-tune finishes.

## Dataset sources & licences
All training, few-shot, and evaluation rows are derived strictly from MIT and Apache-2.0 open-source repositories. See `NOTICE.md` and `ml/data/SOURCES.md`.

## Team
- `car-ui`
- `sricharanreddycheruku`
- `TheOrangeCarXX`
