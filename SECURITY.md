# Security Policy

## Built-In Safety Controls

BhashaKit is designed to run safely against public repositories and untrusted localization files:

- **Strict PR File Path Allowlist:** `POST /api/pr` only permits writing `locales/*.json` inside the configured demo repository (`DEMO_REPO`) using a repository-scoped GitHub Fine-Grained Personal Access Token (`Contents` + `Pull requests` only).
- **XML Hardening:** Android `strings.xml` and XLIFF 1.2 parsers use `lxml` with external entity resolution disabled (`resolve_entities=False`, `no_network=True`).
- **Deterministic Placeholder & Script Guards:** Every translation is verified by `api/bhashakit/checks.py` before export; failed strings fall back safely to English rather than breaking runtime formatting.
- **Rate Limiting & Budget Guard:** Thread-safe per-IP rate limiting (`60 req/min`, `600 req/hr`), global daily string budget cap (`20,000 strings/day`), and `10 PRs/hr` PR cap prevent API credit abuse.
- **Secret Hygiene:** `ADAPTION_API_KEY` and `GITHUB_TOKEN` are loaded strictly from gitignored `.env` files or deployment environment variables and are never logged or returned to clients.

## Reporting a Vulnerability

Please open a private security advisory on GitHub or email `yashwanththeboss05@gmail.com`.
