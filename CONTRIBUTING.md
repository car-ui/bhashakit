# Contributing to BhashaKit

Thank you for your interest in improving Indian-language localization tooling!

## Local Development

```bash
# 1. Backend (FastAPI)
cd api
python -m venv ../.venv
# Windows: ..\.venv\Scripts\activate | macOS/Linux: source ../.venv/bin/activate
pip install -r requirements.txt -r requirements-dev.txt
cp .env.example .env
FAKE_LLM=1 uvicorn app.main:app --port 8000

# 2. Frontend (Next.js 16)
cd ../web
pnpm install
pnpm dev
```

## Running Tests & Checks

Before opening a pull request, make sure all local checks pass:

```bash
# Backend unit & integration tests (49 tests)
cd api
FAKE_LLM=1 pytest -v

# Frontend lint, production build & Playwright E2E (5 tests)
cd ../web
pnpm lint
pnpm build
BASE_URL=http://127.0.0.1:3000 pnpm exec playwright test --reporter=list
```

## Adding a New Indian Language

1. Add the language metadata (`code`, `name`, `native`, `script`, Unicode range `range_start`/`range_end`, and CLDR `plural_cats`) in `api/bhashakit/languages.py`.
2. Add the matching language entry to `INDIC_LANGUAGES` in `web/src/lib/api.ts` and load the matching `Noto_Sans_*` script font in `web/src/app/layout.tsx`.
3. Add MIT / Apache-2.0 few-shot pairs under `api/bhashakit/data/fewshot/<code>.jsonl` and run `pytest` to verify script & placeholder guards.
